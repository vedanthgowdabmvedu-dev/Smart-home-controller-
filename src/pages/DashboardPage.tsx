import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Bot } from 'lucide-react';
import type { AppPage, DashboardData, Device } from '../types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';
import { DeviceCard } from '../components/DeviceCard';

interface DashboardPageProps {
  onNavigate: (page: AppPage) => void;
  onUnreadChange: (count: number) => void;
}

export function DashboardPage({ onNavigate, onUnreadChange }: DashboardPageProps) {
  const { liveRevision } = useAuth();
  const { theme } = useTheme();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
      onUnreadChange(res.stats.unreadNotifications);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    }
  }, [onUnreadChange]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, liveRevision]);

  const handleDeviceUpdated = (updated: Device) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        quickDevices: prev.quickDevices.map((d) => (d.id === updated.id ? updated : d)),
      };
    });
    loadDashboard();
  };

  if (!data) {
    return (
      <div className="space-y-6">
        {error ? (
          <div className="glass-surface rounded-2xl p-6 text-sm text-rose-500">{error}</div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="glass-surface rounded-2xl h-28 animate-pulse" />
            ))}
          </div>
        )}
      </div>
    );
  }

  const firstName = data.user.fullName.split(' ')[0] || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-8">
      {/* Greeting row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {data.home.name} · {data.simulationMode ? 'Simulation data' : 'Live hardware'}
            {data.stats.offlineDevices > 0 ? ` · ${data.stats.offlineDevices} offline` : ''}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {greeting}, {firstName}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="self-start sm:self-auto px-4 py-2.5 rounded-xl accent-gradient text-white text-sm font-semibold flex items-center gap-2 accent-glow hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Bot className="w-4 h-4" />
          <span>Ask AI Assistant</span>
        </button>
      </div>

      {/* Primary KPI row */}
      <section aria-label="Home telemetry summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Devices</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">
            {data.stats.activeDevices}
            <span className="text-base font-normal text-slate-400 ml-1">
              / {data.stats.connectedDevices}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Connected across {data.rooms.length} rooms
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Average Climate</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">
            {data.stats.avgTemperature}°C
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {data.stats.avgHumidity}% relative humidity
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Live Power Draw</p>
          <p className="mt-2 font-display text-3xl font-semibold font-mono-num tabular-nums">
            {Math.round(data.stats.liveWatts)}
            <span className="text-base font-normal text-slate-400 ml-1">W</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Est. {data.stats.estimatedDailyKwh} kWh today
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Rules</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">
            {data.activeAutomations.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {data.home.awayMode ? 'Away savings armed' : 'Home schedules active'}
          </p>
        </div>
      </section>

      {/* Energy chart & AI Recommendations */}
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 glass-surface rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold">Electricity Consumption</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live wattage trend · Simulated metering
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('energy')}
              className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Full analytics</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 min-h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.energySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="powerAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} minTickGap={28} />
                <YAxis stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} unit="W" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#0E1526' : '#FFFFFF',
                    border: theme === 'dark' ? '1px solid rgba(255,255,255,0.1)' : '1px solid #E2E8F0',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="watts"
                  name="Power (W)"
                  stroke="#6366F1"
                  strokeWidth={2.5}
                  fill="url(#powerAreaGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 glass-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="font-display text-base font-semibold">AI Recommendations</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
              Automated efficiency checks
            </p>
            <ul className="divide-y divide-slate-200/70 dark:divide-white/[0.07]">
              {data.aiRecommendations.map((tip, idx) => (
                <li key={idx} className="py-3 first:pt-0 last:pb-0 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {tip}
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-4 border-t border-slate-200/70 dark:border-white/[0.07]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Active Automation Rules
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('automations')}
                className="text-xs text-indigo-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            <div className="space-y-2">
              {data.activeAutomations.slice(0, 3).map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="truncate text-slate-700 dark:text-slate-300">{rule.name}</span>
                  <span className="text-slate-500 dark:text-slate-400 capitalize whitespace-nowrap shrink-0">
                    {rule.triggerType.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Rooms preview strip */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-semibold">Rooms</h2>
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>All rooms</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {data.rooms.slice(0, 5).map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => onNavigate('rooms')}
              className="group relative h-36 rounded-2xl overflow-hidden text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {room.imageUrl ? (
                <img
                  src={room.imageUrl}
                  alt={`${room.name} interior`}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-slate-800 to-indigo-950" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
              <div className="relative z-10 h-full p-4 flex flex-col justify-end text-white">
                <h3 className="font-display font-semibold text-sm leading-tight">{room.name}</h3>
                <p className="mt-1 text-xs text-slate-200/90 tabular-nums">
                  {room.temperature}°C · {room.activeDevicesCount}/{room.devicesCount} on
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quick Device Controls */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-semibold">Quick Controls</h2>
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>All {data.stats.connectedDevices} devices</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.quickDevices.map((device) => (
            <DeviceCard key={device.id} device={device} onUpdated={handleDeviceUpdated} />
          ))}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-semibold">Recent Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            View full log
          </button>
        </div>
        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.07]">
          {data.recentActivities.map((item) => (
            <div
              key={item.id}
              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
            >
              <div className="min-w-0">
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {item.action}
                </span>
                <span className="text-slate-500 dark:text-slate-400 text-xs ml-2">
                  {item.actor} · {item.details}
                </span>
              </div>
              <span className="text-xs font-mono-num tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {new Date(item.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
