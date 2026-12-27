import React, { useCallback, useEffect, useState } from 'react';
import { CheckCheck, Search } from 'lucide-react';
import type { ActivityLogItem, NotificationItem } from '../types';
import { apiRequest } from '../services/api';

interface NotificationsPageProps {
  onUnreadChange: (count: number) => void;
}

export function NotificationsPage({ onUnreadChange }: NotificationsPageProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activities, setActivities] = useState<ActivityLogItem[]>([]);
  const [query, setQuery] = useState('');

  const loadData = useCallback(
    async (search = '') => {
      const [nRes, aRes] = await Promise.all([
        apiRequest<NotificationItem[]>('/api/notifications'),
        apiRequest<ActivityLogItem[]>(`/api/activities?q=${encodeURIComponent(search)}`),
      ]);
      setNotifications(nRes);
      setActivities(aRes);
      onUnreadChange(nRes.filter((n) => !n.isRead).length);
    },
    [onUnreadChange]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const markRead = async (id: string) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      onUnreadChange(next.filter((n) => !n.isRead).length);
      return next;
    });
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onUnreadChange(0);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Alerts & Activity History
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Review device events, automation triggers, sensor alerts, and searchable audit logs.
        </p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <section className="glass-surface rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold">Notifications</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {unreadCount} unread
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              No notifications yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.07] max-h-[540px] overflow-y-auto pr-1">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 ${
                    n.isRead ? 'opacity-65' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {n.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {n.message}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
                      {n.category} · {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      className="text-xs font-medium text-indigo-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-surface rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-base font-semibold">Activity History</h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                aria-label="Search activity history"
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  loadData(next);
                }}
                placeholder="Search actions..."
                className="w-full sm:w-52 pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {activities.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              No matching activity entries.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.07] max-h-[540px] overflow-y-auto pr-1">
              {activities.map((a) => (
                <div key={a.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white">{a.action}</p>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                      {a.actor} · {a.details}
                    </p>
                  </div>
                  <span className="font-mono-num tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {new Date(a.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
