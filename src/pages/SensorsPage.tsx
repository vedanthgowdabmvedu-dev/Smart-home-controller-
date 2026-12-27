import React, { useEffect, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, DoorOpen, Droplets, Thermometer, Wind } from 'lucide-react';
import type { Sensor } from '../types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';

export function SensorsPage() {
  const { liveRevision } = useAuth();
  const { theme } = useTheme();
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<Sensor[]>('/api/sensors')
      .then((res) => {
        setSensors(res);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load sensors.'));
  }, [liveRevision]);

  const iconFor = (type: Sensor['sensorType']) => {
    if (type === 'temperature') return Thermometer;
    if (type === 'humidity') return Droplets;
    if (type === 'air_quality') return Wind;
    if (type === 'door_window') return DoorOpen;
    return Activity;
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Sensor Monitoring
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Live temperature, humidity, motion, air-quality, and entry contact readings.
        </p>
      </div>

      {error && (
        <div className="glass-surface rounded-2xl p-6 text-sm text-rose-500">{error}</div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {sensors.map((sensor) => {
          const Icon = iconFor(sensor.sensorType);
          const displayValue =
            sensor.sensorType === 'motion' || sensor.sensorType === 'door_window'
              ? sensor.statusText
              : `${sensor.value} ${sensor.unit}`;

          return (
            <div key={sensor.id} className="glass-surface rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display font-semibold text-sm leading-tight">
                      {sensor.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {sensor.roomName} · {sensor.isOnline ? 'Online' : 'Offline'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-baseline justify-between">
                <p className="font-display text-2xl font-semibold font-mono-num tabular-nums">
                  {displayValue}
                </p>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {sensor.statusText}
                </span>
              </div>

              {sensor.history.length > 1 &&
                sensor.sensorType !== 'motion' &&
                sensor.sensorType !== 'door_window' && (
                  <div className="h-20 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={sensor.history}>
                        <XAxis dataKey="timestamp" hide />
                        <YAxis hide domain={['auto', 'auto']} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: theme === 'dark' ? '#0E1526' : '#FFFFFF',
                            border:
                              theme === 'dark'
                                ? '1px solid rgba(255,255,255,0.1)'
                                : '1px solid #E2E8F0',
                            borderRadius: 10,
                            fontSize: 11,
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="value"
                          stroke="#6366F1"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/[0.07] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{sensor.isSimulated ? 'Simulated sensor' : 'Hardware node'}</span>
                <span className="font-mono-num tabular-nums">
                  {new Date(sensor.updatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
