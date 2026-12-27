import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeviceWatts,
  computeEnergyProjection,
  generateEnergyRecommendations,
  shouldTriggerRule,
  validateDeviceCommand,
} from './smartHomeLogic';
import type { AutomationRule, Device, Sensor } from '../types';

test('computeDeviceWatts scales wattage by device state', () => {
  assert.equal(computeDeviceWatts('light', false, 20, { brightness: 100 }), 0);
  assert.equal(computeDeviceWatts('light', true, 20, { brightness: 50 }), 10);
  assert.equal(computeDeviceWatts('fan', true, 60, { speed: 5 }), 60);
  assert.ok(
    computeDeviceWatts('fan', true, 60, { speed: 1 }) <
      computeDeviceWatts('fan', true, 60, { speed: 4 })
  );
  assert.ok(
    computeDeviceWatts('ac', true, 1400, { mode: 'eco', temperature: 25 }) <
      computeDeviceWatts('ac', true, 1400, { mode: 'cool', temperature: 19 })
  );
});

test('validateDeviceCommand enforces strict bounds and device type compatibility', () => {
  const validLight = validateDeviceCommand('light', {
    isOn: true,
    brightness: 75,
    color: '#6366f1',
  });
  assert.equal(validLight.ok, true);
  if (validLight.ok) {
    assert.equal(validLight.command.color, '#6366F1');
  }

  assert.equal(validateDeviceCommand('light', { brightness: 150 }).ok, false);
  assert.equal(validateDeviceCommand('light', { speed: 3 }).ok, false);
  assert.equal(validateDeviceCommand('fan', { speed: 6 }).ok, false);
  assert.equal(validateDeviceCommand('ac', { temperature: 10 }).ok, false);
  assert.equal(validateDeviceCommand('smart_plug', {}).ok, false);
});

test('computeEnergyProjection calculates live load and monthly bill', () => {
  const proj = computeEnergyProjection(
    [
      { isOn: true, powerWatts: 1000, deviceType: 'ac' },
      { isOn: true, powerWatts: 20, deviceType: 'light' },
      { isOn: false, powerWatts: 900, deviceType: 'smart_plug' },
    ],
    0.2
  );
  assert.equal(proj.liveWatts, 1020);
  assert.equal(proj.dailyKwh, 7.62);
  assert.equal(proj.weeklyKwh, 53.3);
  assert.equal(proj.monthlyKwh, 228.6);
  assert.equal(proj.estimatedBill, 45.72);
});

test('shouldTriggerRule handles schedule, sensor, and away mode rules', () => {
  const baseRule: AutomationRule = {
    id: 'r1',
    homeId: 'h1',
    name: 'Test',
    description: '',
    enabled: true,
    triggerType: 'schedule',
    triggerConfig: { time: '06:00' },
    actionConfig: { deviceId: 'd1', command: { isOn: true } },
    createdAt: new Date().toISOString(),
  };

  const motionSensor: Sensor = {
    id: 's1',
    homeId: 'h1',
    roomId: 'rm1',
    roomName: 'Hallway',
    name: 'Motion',
    sensorType: 'motion',
    value: 1,
    unit: 'state',
    statusText: 'Motion Detected',
    isOnline: true,
    isSimulated: true,
    history: [],
    updatedAt: new Date().toISOString(),
  };

  assert.equal(shouldTriggerRule(baseRule, { hhmm: '06:00', awayMode: false, sensors: [] }), true);
  assert.equal(shouldTriggerRule(baseRule, { hhmm: '06:01', awayMode: false, sensors: [] }), false);
  assert.equal(
    shouldTriggerRule(
      { ...baseRule, enabled: false },
      { hhmm: '06:00', awayMode: false, sensors: [] }
    ),
    false
  );
  assert.equal(
    shouldTriggerRule(
      {
        ...baseRule,
        triggerType: 'sensor',
        triggerConfig: { sensorType: 'motion', operator: '==', value: 1 },
      },
      { hhmm: '12:00', awayMode: false, sensors: [motionSensor] }
    ),
    true
  );
  assert.equal(
    shouldTriggerRule(
      { ...baseRule, triggerType: 'away_mode', triggerConfig: { away: true } },
      { hhmm: '12:00', awayMode: true, sensors: [] }
    ),
    true
  );
});

test('generateEnergyRecommendations flags away mode active loads', () => {
  const ac: Device = {
    id: 'd1',
    homeId: 'h1',
    roomId: 'r1',
    name: 'Living Room AC',
    deviceType: 'ac',
    isOn: true,
    isOnline: true,
    isSimulated: true,
    mqttTopic: '',
    powerWatts: 950,
    ratedWatts: 1450,
    state: { mode: 'cool', temperature: 21 },
    lastSeen: new Date().toISOString(),
  };
  const tips = generateEnergyRecommendations([ac], true);
  assert.ok(tips.length > 0);
  assert.match(tips[0], /Away Mode/);
});
