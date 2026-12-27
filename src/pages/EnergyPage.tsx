import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EnergyAnalyticsData } from '../types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';

export function EnergyPage() {
  const { liveRevision } = useAuth();
  const { theme } = useTheme();
  const [energy, setEnergy] = useState<EnergyAnalyticsData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<EnergyAnalyticsData>('/api/energy')
      .then((res) => {
        setEnergy(res);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load energy data.'));
  }, [liveRevision]);

  if (error) {
    return <div className="glass-surface rounded-2xl p-6 text-sm text-rose-500">{error}</div>;
  }

  if (!energy) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="glass-surface rounded-2xl h-28 animate-pulse" />
        ))}
      </div>
    );
  }

  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0E1526' : '#FFFFFF',
    border: theme === 'dark' ? '1px solid rgba(255,255,255,0.1)' : '1px solid #E2E8F0',
    borderRadius: 12,
    fontSize: 12,
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Energy Monitoring
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {energy.isSimulated ? 'Simulated power metering' : 'Hardware power metering'} · Tariff{' '}
          {energy.currency}
          {energy.ratePerKwh.toFixed(2)}/kWh
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Live Power', value: `${Math.round(energy.liveWatts)} W` },
          { label: 'Daily Usage', value: `${energy.dailyKwh} kWh` },
          { label: 'Weekly Usage', value: `${energy.weeklyKwh} kWh` },
          { label: 'Monthly Usage', value: `${energy.monthlyKwh} kWh` },
          { label: 'Estimated Bill', value: `${energy.currency}${energy.estimatedBill.toFixed(2)}` },
        ].map((card) => (
          <div key={card.label} className="glass-surface rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className="mt-2 font-display text-2xl font-semibold font-mono-num tabular-nums">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-surface rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold">Live Wattage Timeline</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
            Total active load sampled across all circuits
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={energy.timeline} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} minTickGap={28} />
                <YAxis stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} unit="W" />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="watts"
                  name="Watts"
                  stroke="#3B82F6"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-surface rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold">Weekly Consumption (kWh)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-5">
            Projected 7-day rolling usage profile
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={energy.weeklyBreakdown} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="kwh" name="kWh" fill="#6366F1" radius={[8, 8, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Appliance Table & Recommendations */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 glass-surface rounded-2xl p-5 sm:p-6 overflow-x-auto">
          <h2 className="font-display text-base font-semibold mb-4">Appliance-wise Consumption</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/70 dark:border-white/[0.08]">
                <th className="pb-3 font-medium">Appliance</th>
                <th className="pb-3 font-medium">Room</th>
                <th className="pb-3 font-medium">State</th>
                <th className="pb-3 font-medium text-right">Live Watts</th>
                <th className="pb-3 font-medium text-right">Est. Daily kWh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
              {energy.applianceUsage.map((item) => (
                <tr key={item.id} className="hover:bg-slate-200/35 dark:hover:bg-white/[0.03]">
                  <td className="py-3 font-medium">{item.name}</td>
                  <td className="py-3 text-slate-500 dark:text-slate-400">{item.roomName}</td>
                  <td className="py-3 text-xs">
                    {item.isOn ? 'ON' : 'OFF'} · {item.isSimulated ? 'Simulated' : 'ESP32'}
                  </td>
                  <td className="py-3 text-right font-mono-num tabular-nums">{item.liveWatts} W</td>
                  <td className="py-3 text-right font-mono-num tabular-nums">{item.dailyKwh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 glass-surface rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold mb-4">Energy-Saving Tips</h2>
          <ul className="divide-y divide-slate-200/70 dark:divide-white/[0.07]">
            {energy.recommendations.map((tip, idx) => (
              <li key={idx} className="py-3 first:pt-0 last:pb-0 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {tip}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
