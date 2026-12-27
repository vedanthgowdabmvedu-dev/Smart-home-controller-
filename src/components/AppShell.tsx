import React, { useState } from 'react';
import {
  Bell,
  Bot,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Settings,
  SlidersHorizontal,
  Sun,
  Thermometer,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import type { AppPage } from '../types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';

interface AppShellProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  unreadCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppPage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'rooms', label: 'Rooms', icon: LayoutGrid },
  { id: 'devices', label: 'Devices', icon: SlidersHorizontal },
  { id: 'ai', label: 'AI Assistant', icon: Bot },
  { id: 'automations', label: 'Automations', icon: Workflow },
  { id: 'energy', label: 'Energy', icon: Zap },
  { id: 'sensors', label: 'Sensors', icon: Thermometer },
  { id: 'notifications', label: 'Alerts & Logs', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({ activePage, onNavigate, unreadCount, children }: AppShellProps) {
  const { user, home, setHomeState, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [togglingAway, setTogglingAway] = useState(false);

  const pageLabel = NAV_ITEMS.find((i) => i.id === activePage)?.label ?? 'Dashboard';

  const handleAwayToggle = async () => {
    if (!home || togglingAway) return;
    setTogglingAway(true);
    try {
      const res = await apiRequest<{ home: typeof home }>('/api/auth/home', {
        method: 'PUT',
        body: JSON.stringify({ awayMode: !home.awayMode }),
      });
      setHomeState(res.home);
    } catch {
      // leave previous state untouched
    } finally {
      setTogglingAway(false);
    }
  };

  const renderNavList = (closeOnClick = false) => (
    <nav aria-label="Main navigation" className="space-y-1">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
        const isActive = activePage === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              onNavigate(id);
              if (closeOnClick) setDrawerOpen(false);
            }}
            aria-current={isActive ? 'page' : undefined}
            className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isActive
                ? 'accent-gradient text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </span>
            {id === 'notifications' && unreadCount > 0 && (
              <span
                className={`text-xs font-mono-num tabular-nums ${
                  isActive ? 'text-white/90' : 'text-indigo-600 dark:text-indigo-400'
                }`}
              >
                {unreadCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const initials = (user?.fullName || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] dark:bg-[#060A14] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 border-r border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#080D1B]/90 backdrop-blur-xl px-4 py-5 sticky top-0 h-screen">
        <div className="flex items-center gap-3 px-2 mb-7">
          <div className="w-9 h-9 rounded-xl accent-gradient text-white flex items-center justify-center shrink-0">
            <Home className="w-4.5 h-4.5" />
          </div>
          <span className="font-display font-semibold text-base tracking-tight whitespace-nowrap truncate">
            Smart Home AI
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">{renderNavList(false)}</div>

        <div className="pt-4 mt-4 border-t border-slate-200/80 dark:border-white/[0.08] space-y-2">
          <p className="px-3 text-xs text-slate-500 dark:text-slate-400">
            Simulation mode active
          </p>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] bg-white dark:bg-[#080D1B] border-r border-slate-200 dark:border-white/10 p-4 flex flex-col">
            <div className="flex items-center justify-between mb-6 px-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg accent-gradient text-white flex items-center justify-center">
                  <Home className="w-4 h-4" />
                </div>
                <span className="font-display font-semibold text-sm">Smart Home AI</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderNavList(true)}</div>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                logout();
              }}
              className="mt-4 flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
          <button
            type="button"
            aria-label="Dismiss navigation backdrop"
            className="flex-1 bg-black/50 backdrop-blur-xs cursor-default"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200/80 dark:border-white/[0.08] bg-[#F4F6FA]/85 dark:bg-[#060A14]/85 backdrop-blur-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                {home?.name || 'Residence'}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-400 dark:text-slate-600">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 dark:text-white whitespace-nowrap truncate">
                {pageLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={handleAwayToggle}
              disabled={togglingAway}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                home?.awayMode
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
              }`}
            >
              {home?.awayMode ? 'Away Mode' : 'At Home'}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              aria-label={`Open alerts and logs${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer relative"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="sr-only">{unreadCount} unread alerts</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('settings')}
              aria-label="Open profile and settings"
              className="w-8 h-8 rounded-full accent-gradient text-white text-xs font-semibold flex items-center justify-center shrink-0 cursor-pointer"
            >
              {initials}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1380px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
