import React, { useState } from 'react';
import {
  Fan,
  Lightbulb,
  Loader2,
  Minus,
  Plug,
  Plus,
  Power,
  Snowflake,
  Trash2,
  WifiOff,
} from 'lucide-react';
import type { Device } from '../types';
import { ApiError, apiRequest } from '../services/api';

interface DeviceCardProps {
  device: Device;
  onUpdated: (device: Device) => void;
  onDeleted?: (deviceId: string) => void;
  compact?: boolean;
}

const COLOR_PRESETS = ['#F59E0B', '#FFE8C2', '#60A5FA', '#6366F1', '#8B5CF6', '#EC4899'];

export function DeviceCard({ device, onUpdated, onDeleted, compact = false }: DeviceCardProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  const sendCommand = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ status: string; device: Device }>(
        `/api/devices/${device.id}/command`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      onUpdated(res.device);
      setFeedback({ text: 'Confirmed', isError: false });
      window.setTimeout(() => setFeedback(null), 1800);
    } catch (err) {
      setFeedback({
        text: err instanceof ApiError ? err.message : 'Command failed',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!onDeleted) return;
    setBusy(true);
    try {
      await apiRequest(`/api/devices/${device.id}`, { method: 'DELETE' });
      onDeleted(device.id);
    } catch (err) {
      setFeedback({
        text: err instanceof ApiError ? err.message : 'Could not remove device',
        isError: true,
      });
      setBusy(false);
    }
  };

  const Icon =
    device.deviceType === 'light'
      ? Lightbulb
      : device.deviceType === 'fan'
      ? Fan
      : device.deviceType === 'ac'
      ? Snowflake
      : Plug;

  return (
    <div
      className={`glass-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between transition-all duration-200 ${
        device.isOn ? 'ring-1 ring-indigo-500/35' : ''
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                device.isOn
                  ? 'accent-gradient text-white'
                  : 'bg-slate-200/80 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
              }`}
              style={
                device.isOn && device.deviceType === 'light' && device.state.color
                  ? { background: device.state.color, color: '#0F172A' }
                  : undefined
              }
            >
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-semibold text-sm leading-snug truncate">
                {device.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                {device.roomName && <span>{device.roomName}</span>}
                {device.roomName && <span aria-hidden="true">·</span>}
                <span className="font-mono-num tabular-nums">{device.powerWatts} W</span>
                <span aria-hidden="true">·</span>
                <span>{device.isSimulated ? 'Simulated' : 'ESP32'}</span>
                {!device.isOnline && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                      <WifiOff className="w-3 h-3" /> Offline
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onDeleted && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy}
                aria-label={`Remove ${device.name}`}
                className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => sendCommand({ isOn: !device.isOn })}
              disabled={busy}
              aria-pressed={device.isOn}
              aria-label={`${device.isOn ? 'Turn off' : 'Turn on'} ${device.name}`}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 ${
                device.isOn
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-200/80 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Light controls */}
        {!compact && device.deviceType === 'light' && (
          <div className="mt-4 pt-3.5 border-t border-slate-200/70 dark:border-white/[0.07] space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label
                  htmlFor={`bright-${device.id}`}
                  className="text-slate-500 dark:text-slate-400"
                >
                  Brightness
                </label>
                <span className="font-mono-num tabular-nums font-medium">
                  {device.state.brightness ?? 80}%
                </span>
              </div>
              <input
                id={`bright-${device.id}`}
                type="range"
                min={5}
                max={100}
                step={5}
                value={device.state.brightness ?? 80}
                onChange={(e) =>
                  sendCommand({ brightness: Number(e.target.value), isOn: true })
                }
                className="w-full smart-slider"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">Color</span>
              <div className="flex items-center gap-1.5">
                {COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set ${device.name} color to ${hex}`}
                    onClick={() => sendCommand({ color: hex, isOn: true })}
                    className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                      device.state.color?.toUpperCase() === hex
                        ? 'scale-110 ring-2 ring-offset-2 ring-indigo-500 ring-offset-white dark:ring-offset-[#0E1526]'
                        : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="color"
                  aria-label={`Pick custom RGB color for ${device.name}`}
                  value={device.state.color ?? '#8B5CF6'}
                  onChange={(e) => sendCommand({ color: e.target.value, isOn: true })}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                />
              </div>
            </div>
          </div>
        )}

        {/* Fan controls */}
        {!compact && device.deviceType === 'fan' && (
          <div className="mt-4 pt-3.5 border-t border-slate-200/70 dark:border-white/[0.07]">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-500 dark:text-slate-400">Fan Speed</span>
              <span className="font-mono-num tabular-nums font-medium">
                {device.state.speed ?? 3} / 5
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((lvl) => {
                const selected = device.isOn && (device.state.speed ?? 3) === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    aria-label={`Set ${device.name} speed to ${lvl}`}
                    onClick={() => sendCommand({ speed: lvl, isOn: true })}
                    className={`py-2 rounded-lg text-xs font-mono-num tabular-nums font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'accent-gradient text-white'
                        : 'bg-slate-200/70 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-300/70 dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* AC controls */}
        {!compact && device.deviceType === 'ac' && (
          <div className="mt-4 pt-3.5 border-t border-slate-200/70 dark:border-white/[0.07] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">Target Temperature</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Decrease ${device.name} temperature`}
                  onClick={() =>
                    sendCommand({
                      temperature: Math.max(16, (device.state.temperature ?? 24) - 1),
                      isOn: true,
                    })
                  }
                  className="w-8 h-8 rounded-lg bg-slate-200/80 dark:bg-white/[0.06] hover:bg-slate-300/70 dark:hover:bg-white/[0.12] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-num tabular-nums text-sm font-semibold w-11 text-center">
                  {device.state.temperature ?? 24}°C
                </span>
                <button
                  type="button"
                  aria-label={`Increase ${device.name} temperature`}
                  onClick={() =>
                    sendCommand({
                      temperature: Math.min(32, (device.state.temperature ?? 24) + 1),
                      isOn: true,
                    })
                  }
                  className="w-8 h-8 rounded-lg bg-slate-200/80 dark:bg-white/[0.06] hover:bg-slate-300/70 dark:hover:bg-white/[0.12] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label={`${device.name} cooling mode`}
                value={device.state.mode ?? 'cool'}
                onChange={(e) => sendCommand({ mode: e.target.value, isOn: true })}
                className="rounded-lg bg-slate-100 dark:bg-[#131C33] border border-slate-200 dark:border-white/10 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="cool">Cool Mode</option>
                <option value="eco">Eco Mode</option>
                <option value="dry">Dry Mode</option>
                <option value="fan">Fan Only</option>
                <option value="auto">Auto Mode</option>
              </select>
              <select
                aria-label={`${device.name} fan speed`}
                value={device.state.fanSpeed ?? 'auto'}
                onChange={(e) => sendCommand({ fanSpeed: e.target.value, isOn: true })}
                className="rounded-lg bg-slate-100 dark:bg-[#131C33] border border-slate-200 dark:border-white/10 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="auto">Fan: Auto</option>
                <option value="low">Fan: Low</option>
                <option value="medium">Fan: Medium</option>
                <option value="high">Fan: High</option>
              </select>
            </div>
          </div>
        )}

        {/* Smart plug info */}
        {!compact && device.deviceType === 'smart_plug' && (
          <div className="mt-4 pt-3.5 border-t border-slate-200/70 dark:border-white/[0.07] flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {device.state.voltage ?? 230}V · Live Load
            </span>
            <span className="font-mono-num tabular-nums font-semibold">
              {device.powerWatts} W
            </span>
          </div>
        )}
      </div>

      {feedback && (
        <p
          role={feedback.isError ? 'alert' : 'status'}
          className={`mt-3 text-xs font-medium ${
            feedback.isError
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
