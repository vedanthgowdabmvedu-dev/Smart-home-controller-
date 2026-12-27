import React, { useState } from 'react';
import { Home } from 'lucide-react';
import type { AppPage } from './types';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { DashboardPage } from './pages/DashboardPage';
import { RoomsPage } from './pages/RoomsPage';
import { DevicesPage } from './pages/DevicesPage';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { AutomationPage } from './pages/AutomationPage';
import { EnergyPage } from './pages/EnergyPage';
import { SensorsPage } from './pages/SensorsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';

function SmartHomeApp() {
  const { user, loading } = useAuth();
  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [unreadCount, setUnreadCount] = useState(0);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6FA] dark:bg-[#060A14] text-slate-700 dark:text-slate-300 gap-3">
        <div className="w-11 h-11 rounded-2xl accent-gradient text-white flex items-center justify-center animate-pulse">
          <Home className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium">Loading Smart Home Controller AI...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setActivePage}
      unreadCount={unreadCount}
    >
      {activePage === 'dashboard' && (
        <DashboardPage onNavigate={setActivePage} onUnreadChange={setUnreadCount} />
      )}
      {activePage === 'rooms' && <RoomsPage />}
      {activePage === 'devices' && <DevicesPage />}
      {activePage === 'ai' && <AIAssistantPage />}
      {activePage === 'automations' && <AutomationPage />}
      {activePage === 'energy' && <EnergyPage />}
      {activePage === 'sensors' && <SensorsPage />}
      {activePage === 'notifications' && (
        <NotificationsPage onUnreadChange={setUnreadCount} />
      )}
      {activePage === 'settings' && <SettingsPage />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <SmartHomeApp />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
