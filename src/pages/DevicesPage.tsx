import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Device, DeviceType, Room } from '../types';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../services/api';
import { DeviceCard } from '../components/DeviceCard';

const FILTER_TABS: { id: 'all' | DeviceType; label: string }[] = [
  { id: 'all', label: 'All Devices' },
  { id: 'light', label: 'Lights' },
  { id: 'fan', label: 'Fans' },
  { id: 'ac', label: 'Air Conditioners' },
  { id: 'smart_plug', label: 'Smart Plugs' },
];

export function DevicesPage() {
  const { liveRevision } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [filter, setFilter] = useState<'all' | DeviceType>('all');
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [deviceType, setDeviceType] = useState<DeviceType>('light');
  const [mode, setMode] = useState<'simulated' | 'hardware'>('simulated');
  const [mqttTopic, setMqttTopic] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [devRes, roomRes] = await Promise.all([
        apiRequest<Device[]>('/api/devices'),
        apiRequest<Room[]>('/api/rooms'),
      ]);
      setDevices(devRes);
      setRooms(roomRes);
      setRoomId((prev) => (prev && roomRes.some((r) => r.id === prev) ? prev : roomRes[0]?.id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load devices.');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, liveRevision]);

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !roomId) {
      setError('Enter a device name and select a room.');
      return;
    }
    setError('');
    try {
      await apiRequest<Device>('/api/devices', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          roomId,
          deviceType,
          isSimulated: mode === 'simulated',
          mqttTopic: mode === 'hardware' ? mqttTopic.trim() : '',
        }),
      });
      setName('');
      setMqttTopic('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add device.');
    }
  };

  const filtered = filter === 'all' ? devices : devices.filter((d) => d.deviceType === filter);

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            Smart Devices
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Control lights, fans, air conditioners, and smart plugs across every room.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06]">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#131C33] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Device Form */}
      <form onSubmit={handleAddDevice} className="glass-surface rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label htmlFor="dev-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Device Name
          </label>
          <input
            id="dev-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Hallway Pendant"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label htmlFor="dev-room" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Room
          </label>
          <select
            id="dev-room"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="dev-type" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Appliance Type
          </label>
          <select
            id="dev-type"
            value={deviceType}
            onChange={(e) => setDeviceType(e.target.value as DeviceType)}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="light">Light</option>
            <option value="fan">Fan</option>
            <option value="ac">Air Conditioner</option>
            <option value="smart_plug">Smart Plug</option>
          </select>
        </div>

        <div>
          <label htmlFor="dev-mode" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Connection Mode
          </label>
          <select
            id="dev-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as 'simulated' | 'hardware')}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="simulated">Simulated Virtual Device</option>
            <option value="hardware">ESP32 Hardware (MQTT)</option>
          </select>
        </div>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl accent-gradient text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Device</span>
        </button>

        {mode === 'hardware' && (
          <div className="sm:col-span-2 lg:col-span-5">
            <label htmlFor="dev-mqtt" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              MQTT Command Topic (ESP32 remains offline until a broker acknowledges it)
            </label>
            <input
              id="dev-mqtt"
              type="text"
              value={mqttTopic}
              onChange={(e) => setMqttTopic(e.target.value)}
              placeholder="smarthome/home1/devices/relay1/cmd"
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm font-mono-num"
            />
          </div>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="glass-surface rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No devices match this filter yet.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((device) => (
            <DeviceCard
              key={device.id}
              device={device}
              onUpdated={(updated) =>
                setDevices((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
              }
              onDeleted={(id) => setDevices((prev) => prev.filter((x) => x.id !== id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
