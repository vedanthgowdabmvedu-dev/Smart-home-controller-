import { GoogleGenAI } from '@google/genai';
import type { ChatToolCall, Device, PendingAIAction } from '../src/types.ts';
import {
  computeEnergyProjection,
  generateEnergyRecommendations,
  validateDeviceCommand,
} from '../src/utils/smartHomeLogic.ts';
import {
  type HomeStore,
  type StoredPendingAction,
  enrichRoomsWithCounts,
  uid,
} from './store.ts';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-helium';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to enable the AI Home Assistant.'
    ) as Error & { statusCode: number };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const SMART_HOME_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_device_status',
    description:
      'List smart home devices with their room, type, ON/OFF status, live power watts, and settings.',
    parameters: {
      type: 'object',
      properties: {
        room_name: {
          type: 'string',
          description: 'Optional room filter such as Living Room, Bedroom, Kitchen, Bathroom, or Study Room.',
        },
        only_on: {
          type: 'boolean',
          description: 'Set true to return only appliances currently switched ON.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_room_status',
    description: 'Get room temperature, humidity, and connected/active device counts.',
    parameters: {
      type: 'object',
      properties: {
        room_name: { type: 'string', description: 'Optional room name to inspect.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_energy_usage',
    description:
      'Get current live wattage, daily/weekly/monthly kWh projections, estimated bill, highest consumers, and energy-saving advice.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'control_device',
    description:
      'Propose a validated control command for one or more matching devices (e.g., turn off all bedroom lights, set AC to 24°C). Always requires user confirmation before execution.',
    parameters: {
      type: 'object',
      properties: {
        room_name: { type: 'string', description: 'Optional room name filter.' },
        device_type: {
          type: 'string',
          description: 'Optional type filter: light, fan, ac, or smart_plug.',
        },
        device_name: { type: 'string', description: 'Optional partial device name filter.' },
        is_on: { type: 'boolean', description: 'Turn matching devices ON (true) or OFF (false).' },
        brightness: { type: 'number', description: 'Light brightness from 0 to 100.' },
        color: { type: 'string', description: 'Light RGB hex color like #6366F1.' },
        speed: { type: 'number', description: 'Fan speed integer from 1 to 5.' },
        temperature: { type: 'number', description: 'AC target temperature from 16 to 32 Celsius.' },
        mode: { type: 'string', description: 'AC cooling mode: cool, eco, dry, fan, or auto.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_automation',
    description:
      'Propose creating a scheduled, sensor-based, or Away Mode automation rule. Always requires user confirmation.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short descriptive name for the rule.' },
        trigger_type: {
          type: 'string',
          description: 'Trigger kind: schedule, sensor, or away_mode.',
        },
        time: { type: 'string', description: '24h HH:MM time string when trigger_type is schedule.' },
        device_name: { type: 'string', description: 'Target smart device name.' },
        is_on: { type: 'boolean', description: 'Desired ON/OFF state when rule runs.' },
      },
      required: ['name', 'trigger_type', 'device_name', 'is_on'],
    },
  },
];

function executeReadTool(
  store: HomeStore,
  homeId: string,
  name: string,
  args: Record<string, unknown>
): Record<string, unknown> {
  const home = store.homes.get(homeId);
  const rooms = enrichRoomsWithCounts(store, homeId);
  const devices = store.devices.get(homeId) ?? [];

  if (name === 'get_device_status') {
    const roomFilter = typeof args.room_name === 'string' ? args.room_name.toLowerCase() : '';
    const onlyOn = Boolean(args.only_on);
    const filtered = devices.filter((d) => {
      if (onlyOn && !d.isOn) return false;
      if (roomFilter && !(d.roomName ?? '').toLowerCase().includes(roomFilter)) return false;
      return true;
    });
    return {
      devices: filtered.map((d) => ({
        id: d.id,
        name: d.name,
        room: d.roomName,
        type: d.deviceType,
        isOn: d.isOn,
        isOnline: d.isOnline,
        isSimulated: d.isSimulated,
        powerWatts: d.powerWatts,
        state: d.state,
      })),
    };
  }

  if (name === 'get_room_status') {
    const roomFilter = typeof args.room_name === 'string' ? args.room_name.toLowerCase() : '';
    const filtered = roomFilter
      ? rooms.filter((r) => r.name.toLowerCase().includes(roomFilter))
      : rooms;
    return {
      rooms: filtered.map((r) => ({
        name: r.name,
        temperatureC: r.temperature,
        humidityPct: r.humidity,
        connectedDevices: r.devicesCount,
        activeDevices: r.activeDevicesCount,
      })),
    };
  }

  if (name === 'get_energy_usage') {
    const rate = home?.electricityRatePerKwh ?? 0.16;
    const projection = computeEnergyProjection(devices, rate);
    const topConsumers = [...devices]
      .filter((d) => d.isOn)
      .sort((a, b) => b.powerWatts - a.powerWatts)
      .slice(0, 5)
      .map((d) => ({ name: d.name, room: d.roomName, watts: d.powerWatts }));
    return {
      ...projection,
      currency: home?.currency ?? '$',
      dataSource: devices.some((d) => d.isSimulated) ? 'simulated' : 'hardware',
      topConsumers,
      recommendations: generateEnergyRecommendations(devices, Boolean(home?.awayMode)),
    };
  }

  return { error: `Unknown tool: ${name}` };
}

function stageWriteTool(
  store: HomeStore,
  homeId: string,
  userId: string,
  name: string,
  args: Record<string, unknown>
): { result: Record<string, unknown>; pending?: StoredPendingAction } {
  const devices = store.devices.get(homeId) ?? [];

  if (name === 'control_device') {
    const roomFilter = typeof args.room_name === 'string' ? args.room_name.toLowerCase() : '';
    const typeFilter = typeof args.device_type === 'string' ? args.device_type.toLowerCase() : '';
    const nameFilter = typeof args.device_name === 'string' ? args.device_name.toLowerCase() : '';

    const targets = devices.filter((d) => {
      if (roomFilter && !(d.roomName ?? '').toLowerCase().includes(roomFilter)) return false;
      if (typeFilter && d.deviceType !== typeFilter) return false;
      if (nameFilter && !d.name.toLowerCase().includes(nameFilter)) return false;
      return true;
    });

    if (targets.length === 0) {
      return {
        result: { status: 'not_found', message: 'No matching smart devices found in this home.' },
      };
    }

    const commandRaw: Record<string, unknown> = {};
    if (typeof args.is_on === 'boolean') commandRaw.isOn = args.is_on;
    if (args.brightness !== undefined) commandRaw.brightness = Number(args.brightness);
    if (typeof args.color === 'string') commandRaw.color = args.color;
    if (args.speed !== undefined) commandRaw.speed = Number(args.speed);
    if (args.temperature !== undefined) commandRaw.temperature = Number(args.temperature);
    if (typeof args.mode === 'string') commandRaw.mode = args.mode;

    // Validate against every matching device type before staging
    for (const dev of targets) {
      const check = validateDeviceCommand(dev.deviceType, commandRaw as Parameters<typeof validateDeviceCommand>[1]);
      if (!check.ok) {
        return { result: { status: 'invalid', message: `${dev.name}: ${check.error}` } };
      }
    }

    const actionId = uid('actreq');
    const summaryParts = Object.entries(commandRaw).map(([k, v]) => `${k}=${String(v)}`);
    const targetNames = targets.map((d) => d.name);
    const pending: StoredPendingAction = {
      actionId,
      homeId,
      userId,
      type: 'control_device',
      targets: targetNames,
      deviceIds: targets.map((d) => d.id),
      command: commandRaw,
      summary: `Set ${summaryParts.join(', ')} on ${targetNames.join(', ')}`,
      expiresAt: Date.now() + 5 * 60_000,
    };
    store.pendingActions.set(actionId, pending);

    return {
      result: {
        status: 'confirmation_required',
        actionId,
        summary: pending.summary,
        targets: targetNames,
      },
      pending,
    };
  }

  if (name === 'create_automation') {
    const devFilter = typeof args.device_name === 'string' ? args.device_name.toLowerCase() : '';
    const target: Device | undefined = devices.find((d) =>
      d.name.toLowerCase().includes(devFilter)
    );
    if (!target) {
      return {
        result: {
          status: 'not_found',
          message: `Device matching "${String(args.device_name ?? '')}" was not found.`,
        },
      };
    }

    const triggerType =
      args.trigger_type === 'sensor' || args.trigger_type === 'away_mode'
        ? args.trigger_type
        : 'schedule';
    const time = typeof args.time === 'string' ? args.time : '06:00';
    const ruleName = typeof args.name === 'string' ? args.name.slice(0, 100) : 'New Smart Rule';
    const isOn = Boolean(args.is_on);

    const actionId = uid('actreq');
    const pending: StoredPendingAction = {
      actionId,
      homeId,
      userId,
      type: 'create_automation',
      targets: [target.name],
      summary: `Create rule "${ruleName}" (${triggerType}${triggerType === 'schedule' ? ` at ${time}` : ''}) → ${target.name} ${isOn ? 'ON' : 'OFF'}`,
      rulePayload: {
        name: ruleName,
        description: `Created via AI Assistant: ${triggerType}${triggerType === 'schedule' ? ` at ${time}` : ''} → ${target.name} ${isOn ? 'ON' : 'OFF'}`,
        enabled: true,
        triggerType,
        triggerConfig:
          triggerType === 'schedule'
            ? { time }
            : triggerType === 'sensor'
            ? { sensorType: 'motion', operator: '==', value: 1 }
            : { away: true },
        actionConfig: {
          deviceId: target.id,
          deviceName: target.name,
          command: { isOn },
        },
      },
      expiresAt: Date.now() + 5 * 60_000,
    };
    store.pendingActions.set(actionId, pending);

    return {
      result: {
        status: 'confirmation_required',
        actionId,
        summary: pending.summary,
      },
      pending,
    };
  }

  return { result: { error: `Disallowed tool: ${name}` } };
}

export async function runHomeAIChat(
  store: HomeStore,
  homeId: string,
  userId: string,
  userMessage: string
): Promise<{
  reply: string;
  toolCalls: ChatToolCall[];
  pendingConfirmation: PendingAIAction | null;
}> {
  const ai = getClient();
  const home = store.homes.get(homeId);
  const systemInstruction =
    `You are the Smart Home Controller AI for "${home?.name ?? 'Smart Home'}". ` +
    `Use the declared tools to read real device, room, and energy data—never invent readings. ` +
    `Whenever the user wants to switch appliances, adjust brightness/temperature/speed, or create an automation rule, call control_device or create_automation. ` +
    `When a tool returns status="confirmation_required", clearly tell the user what will happen and ask them to click the Confirm button below.`;

  const toolCalls: ChatToolCall[] = [];
  let pendingConfirmation: PendingAIAction | null = null;

  let interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: userMessage,
    system_instruction: systemInstruction,
    tools: SMART_HOME_TOOLS,
    store: true,
  });

  // Allow up to 3 tool-execution continuation turns
  for (let turn = 0; turn < 3; turn++) {
    const fnCalls = (interaction.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call'
    );
    if (fnCalls.length === 0) break;

    const resultSteps = fnCalls.map((call) => {
      const fnArgs = (call.arguments ?? {}) as Record<string, unknown>;
      let output: Record<string, unknown>;

      if (
        call.name === 'get_device_status' ||
        call.name === 'get_room_status' ||
        call.name === 'get_energy_usage'
      ) {
        output = executeReadTool(store, homeId, call.name, fnArgs);
      } else if (call.name === 'control_device' || call.name === 'create_automation') {
        const staged = stageWriteTool(store, homeId, userId, call.name, fnArgs);
        output = staged.result;
        if (staged.pending) {
          pendingConfirmation = {
            actionId: staged.pending.actionId,
            summary: staged.pending.summary,
            targets: staged.pending.targets,
            type: staged.pending.type,
          };
        }
      } else {
        output = { error: `Disallowed function call: ${call.name}` };
      }

      toolCalls.push({ tool: call.name, args: fnArgs, result: output });

      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(output),
      };
    });

    interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      previous_interaction_id: interaction.id,
      input: resultSteps,
      system_instruction: systemInstruction,
      tools: SMART_HOME_TOOLS,
      store: true,
    });
  }

  const finalPending = pendingConfirmation as PendingAIAction | null;
  const reply =
    interaction.output_text?.trim() ||
    (finalPending
      ? `Please review and confirm: ${finalPending.summary}`
      : 'Request processed.');

  return { reply, toolCalls, pendingConfirmation: finalPending };
}
