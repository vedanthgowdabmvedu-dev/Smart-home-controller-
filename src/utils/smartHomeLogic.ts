import type { AutomationRule, Device, DeviceState, DeviceType, Sensor } from '../types.ts';

export interface DeviceCommandInput {
  isOn?: boolean;
  brightness?: number;
  color?: string;
  speed?: number;
  temperature?: number;
  mode?: 'cool' | 'eco' | 'dry' | 'fan' | 'auto';
  fanSpeed?: 'low' | 'medium' | 'high' | 'auto';
}

export function computeDeviceWatts(
  deviceType: DeviceType,
  isOn: boolean,
  ratedWatts: number,
  state: DeviceState
): number {
  if (!isOn || ratedWatts <= 0) return 0;

  if (deviceType === 'light') {
    const brightness = Math.max(5, Math.min(100, state.brightness ?? 100));
    return round2(ratedWatts * (brightness / 100));
  }

  if (deviceType === 'fan') {
    const speed = Math.max(1, Math.min(5, state.speed ?? 3));
    return round2(ratedWatts * (0.28 + (speed / 5) * 0.72));
  }

  if (deviceType === 'ac') {
    const mode = state.mode ?? 'cool';
    const temp = Math.max(16, Math.min(32, state.temperature ?? 24));
    const modeFactor =
      mode === 'eco' ? 0.52 : mode === 'dry' ? 0.45 : mode === 'fan' ? 0.16 : mode === 'auto' ? 0.68 : 0.85;
    // Lower target temp demands slightly more compressor work
    const tempAdjust = 1 + (24 - temp) * 0.035;
    return round2(Math.max(45, ratedWatts * modeFactor * Math.max(0.7, Math.min(1.18, tempAdjust))));
  }

  // smart_plug
  return round2(ratedWatts * 0.62);
}

export function validateDeviceCommand(
  deviceType: DeviceType,
  raw: DeviceCommandInput
): { ok: true; command: DeviceCommandInput } | { ok: false; error: string } {
  const clean: DeviceCommandInput = {};

  if (raw.isOn !== undefined) {
    if (typeof raw.isOn !== 'boolean') {
      return { ok: false, error: 'isOn must be a boolean.' };
    }
    clean.isOn = raw.isOn;
  }

  if (raw.brightness !== undefined) {
    if (deviceType !== 'light') {
      return { ok: false, error: 'Brightness is only supported for lights.' };
    }
    const b = Number(raw.brightness);
    if (!Number.isFinite(b) || b < 0 || b > 100) {
      return { ok: false, error: 'Brightness must be between 0 and 100.' };
    }
    clean.brightness = Math.round(b);
  }

  if (raw.color !== undefined) {
    if (deviceType !== 'light') {
      return { ok: false, error: 'RGB color is only supported for lights.' };
    }
    if (typeof raw.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.color)) {
      return { ok: false, error: 'Color must be a 6-digit hex code like #6366F1.' };
    }
    clean.color = raw.color.toUpperCase();
  }

  if (raw.speed !== undefined) {
    if (deviceType !== 'fan') {
      return { ok: false, error: 'Speed (1-5) is only supported for fans.' };
    }
    const s = Number(raw.speed);
    if (!Number.isInteger(s) || s < 1 || s > 5) {
      return { ok: false, error: 'Fan speed must be an integer between 1 and 5.' };
    }
    clean.speed = s;
  }

  if (raw.temperature !== undefined) {
    if (deviceType !== 'ac') {
      return { ok: false, error: 'Temperature is only supported for air conditioners.' };
    }
    const t = Number(raw.temperature);
    if (!Number.isFinite(t) || t < 16 || t > 32) {
      return { ok: false, error: 'AC temperature must be between 16°C and 32°C.' };
    }
    clean.temperature = Math.round(t);
  }

  if (raw.mode !== undefined) {
    if (deviceType !== 'ac') {
      return { ok: false, error: 'Cooling mode is only supported for air conditioners.' };
    }
    if (!['cool', 'eco', 'dry', 'fan', 'auto'].includes(raw.mode)) {
      return { ok: false, error: 'Unsupported AC mode.' };
    }
    clean.mode = raw.mode;
  }

  if (raw.fanSpeed !== undefined) {
    if (deviceType !== 'ac') {
      return { ok: false, error: 'AC fan speed is only supported for air conditioners.' };
    }
    if (!['low', 'medium', 'high', 'auto'].includes(raw.fanSpeed)) {
      return { ok: false, error: 'Unsupported AC fan speed.' };
    }
    clean.fanSpeed = raw.fanSpeed;
  }

  if (Object.keys(clean).length === 0) {
    return { ok: false, error: 'No valid device command parameters were provided.' };
  }

  return { ok: true, command: clean };
}

export function computeEnergyProjection(
  devices: Pick<Device, 'isOn' | 'powerWatts' | 'deviceType'>[],
  ratePerKwh: number
): {
  liveWatts: number;
  dailyKwh: number;
  weeklyKwh: number;
  monthlyKwh: number;
  estimatedBill: number;
} {
  const liveWatts = round1(
    devices.reduce((sum, d) => sum + (d.isOn ? d.powerWatts : 0), 0)
  );
  // Duty-cycle estimate for typical residential usage
  const dailyKwh = round2(
    devices.reduce((sum, d) => {
      if (!d.isOn) return sum;
      const hours = d.deviceType === 'ac' ? 7.5 : d.deviceType === 'fan' ? 9 : 6;
      return sum + (d.powerWatts * hours) / 1000;
    }, 0)
  );
  const weeklyKwh = round1(dailyKwh * 7);
  const monthlyKwh = round1(dailyKwh * 30);
  const estimatedBill = round2(monthlyKwh * Math.max(0, ratePerKwh));

  return { liveWatts, dailyKwh, weeklyKwh, monthlyKwh, estimatedBill };
}

export function generateEnergyRecommendations(
  devices: Device[],
  awayMode: boolean
): string[] {
  const tips: string[] = [];

  for (const d of devices) {
    if (awayMode && d.isOn) {
      tips.push(
        `${d.name} is running while Away Mode is enabled. Turning it off saves about ${Math.round(d.powerWatts)} W immediately.`
      );
    } else if (d.isOn && d.deviceType === 'ac' && d.state.mode !== 'eco' && (d.state.temperature ?? 24) <= 22) {
      tips.push(
        `${d.name} is set to ${d.state.temperature}°C in ${d.state.mode} mode. Shifting to Eco at 24–25°C can cut cooling draw by ~25%.`
      );
    } else if (d.isOn && d.deviceType === 'light' && (d.state.brightness ?? 100) >= 90) {
      tips.push(
        `${d.name} is near full brightness (${d.state.brightness}%). Dimming to 70% lowers lighting energy while staying comfortable.`
      );
    }
  }

  if (tips.length === 0) {
    tips.push(
      'Active appliances are operating within efficient ranges. Keep Away Mode automation enabled to avoid standby plug load.'
    );
  }

  return tips.slice(0, 4);
}

export function shouldTriggerRule(
  rule: AutomationRule,
  context: {
    hhmm: string;
    awayMode: boolean;
    sensors: Sensor[];
  }
): boolean {
  if (!rule.enabled) return false;

  if (rule.triggerType === 'schedule') {
    return rule.triggerConfig.time === context.hhmm;
  }

  if (rule.triggerType === 'away_mode') {
    const desiredAway = rule.triggerConfig.away ?? true;
    return context.awayMode === desiredAway;
  }

  if (rule.triggerType === 'sensor') {
    const sensorType = rule.triggerConfig.sensorType;
    const op = rule.triggerConfig.operator ?? '>=';
    const threshold = rule.triggerConfig.value ?? 1;
    const matching = context.sensors.filter((s) => s.sensorType === sensorType && s.isOnline);
    return matching.some((s) => {
      if (op === '==') return s.value === threshold;
      if (op === '>=') return s.value >= threshold;
      if (op === '<=') return s.value <= threshold;
      return false;
    });
  }

  return false;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
