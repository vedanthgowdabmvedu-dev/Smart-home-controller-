import React, { useCallback, useEffect, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { AutomationRule, AutomationTriggerType, Device, SensorType } from '../types';
import { ApiError, apiRequest } from '../services/api';

export function AutomationPage() {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('schedule');
  const [time, setTime] = useState('06:00');
  const [sensorType, setSensorType] = useState<SensorType>('motion');
  const [deviceId, setDeviceId] = useState('');
  const [desiredOn, setDesiredOn] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [ruleRes, devRes] = await Promise.all([
        apiRequest<AutomationRule[]>('/api/automation'),
        apiRequest<Device[]>('/api/devices'),
      ]);
      setRules(ruleRes);
      setDevices(devRes);
      setDeviceId((prev) => (prev && devRes.some((d) => d.id === prev) ? prev : devRes[0]?.id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load automations.');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !deviceId) {
      setError('Enter a rule name and target device.');
      return;
    }
    setError('');
    setMessage('');

    const target = devices.find((d) => d.id === deviceId);
    const triggerConfig =
      triggerType === 'schedule'
        ? { time }
        : triggerType === 'sensor'
        ? { sensorType, operator: '==' as const, value: sensorType === 'motion' ? 1 : 27 }
        : { away: true };

    const description =
      triggerType === 'schedule'
        ? `If time is ${time}, turn ${desiredOn ? 'on' : 'off'} ${target?.name ?? 'device'}.`
        : triggerType === 'sensor'
        ? `If ${sensorType.replace('_', ' ')} triggers, turn ${desiredOn ? 'on' : 'off'} ${target?.name ?? 'device'}.`
        : `If nobody is home, turn ${desiredOn ? 'on' : 'off'} ${target?.name ?? 'device'}.`;

    try {
      await apiRequest('/api/automation', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description,
          enabled: true,
          triggerType,
          triggerConfig,
          actionConfig: {
            deviceId,
            command: { isOn: desiredOn },
          },
        }),
      });
      setName('');
      setMessage('Automation rule saved.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create rule.');
    }
  };

  const handleToggle = async (rule: AutomationRule) => {
    setError('');
    try {
      await apiRequest(`/api/automation/${rule.id}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update rule.');
    }
  };

  const handleRunNow = async (rule: AutomationRule) => {
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/automation/${rule.id}/run`, { method: 'POST' });
      setMessage(`Executed "${rule.name}" successfully.`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not execute rule.');
    }
  };

  const handleDelete = async (ruleId: string) => {
    setError('');
    try {
      await apiRequest(`/api/automation/${ruleId}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete rule.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Automation Builder
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Create time schedules, sensor triggers, and Away Mode energy-saving rules.
        </p>
      </div>

      {/* Create Rule Form */}
      <form onSubmit={handleCreate} className="glass-surface rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label htmlFor="rule-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Rule Name
          </label>
          <input
            id="rule-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Morning Light"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label htmlFor="rule-trigger" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Trigger Type
          </label>
          <select
            id="rule-trigger"
            value={triggerType}
            onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
          >
            <option value="schedule">Time Schedule</option>
            <option value="sensor">Sensor Event</option>
            <option value="away_mode">Nobody Home (Away)</option>
          </select>
        </div>

        <div>
          <label htmlFor="rule-cond" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Condition
          </label>
          {triggerType === 'schedule' ? (
            <input
              id="rule-cond"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm font-mono-num"
            />
          ) : triggerType === 'sensor' ? (
            <select
              id="rule-cond"
              value={sensorType}
              onChange={(e) => setSensorType(e.target.value as SensorType)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
            >
              <option value="motion">Motion Detected</option>
              <option value="temperature">Temperature Sensor</option>
              <option value="air_quality">Air Quality Sensor</option>
            </select>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-sm text-slate-500 dark:text-slate-400">
              Away Mode enabled
            </div>
          )}
        </div>

        <div>
          <label htmlFor="rule-device" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Device Action
          </label>
          <div className="flex gap-1.5">
            <select
              id="rule-device"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-xs"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Target device state"
              value={desiredOn ? 'on' : 'off'}
              onChange={(e) => setDesiredOn(e.target.value === 'on')}
              className="px-2 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-xs"
            >
              <option value="on">ON</option>
              <option value="off">OFF</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl accent-gradient text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Save Rule</span>
        </button>
      </form>

      {error && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300">
          {message}
        </div>
      )}

      {/* Rules List */}
      <div className="grid md:grid-cols-2 gap-4">
        {rules.map((rule) => (
          <div key={rule.id} className="glass-surface rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display font-semibold text-base">{rule.name}</h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {rule.triggerType.replace('_', ' ')} ·{' '}
                    {rule.enabled ? 'Enabled' : 'Disabled'}
                    {rule.lastTriggeredAt
                      ? ` · Last run ${new Date(rule.lastTriggeredAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggle(rule)}
                  aria-pressed={rule.enabled}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    rule.enabled
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {rule.enabled ? 'Enabled' : 'Paused'}
                </button>
              </div>
              <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">{rule.description}</p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/70 dark:border-white/[0.07]">
              <button
                type="button"
                onClick={() => handleRunNow(rule)}
                className="px-3 py-1.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] hover:bg-indigo-500/15 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Run Now</span>
              </button>
              <button
                type="button"
                aria-label={`Delete ${rule.name}`}
                onClick={() => handleDelete(rule.id)}
                className="px-3 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
