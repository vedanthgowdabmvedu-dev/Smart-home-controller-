import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ApiError, apiRequest } from '../services/api';
import type { HomeInfo, HomeMember, UserProfile } from '../types';

export function SettingsPage() {
  const { user, home, members, setUserState, setHomeState, setMembersState, logout } = useAuth();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [language, setLanguage] = useState<UserProfile['language']>(user?.language ?? 'en');
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    user?.notificationsEnabled ?? true
  );

  const [homeName, setHomeName] = useState(home?.name ?? '');
  const [address, setAddress] = useState(home?.address ?? '');
  const [rate, setRate] = useState(String(home?.electricityRatePerKwh ?? 0.16));

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'admin' | 'member' | 'guest'>('member');

  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, language, theme, notificationsEnabled }),
      });
      setUserState(res.user);
      setStatusMsg('Profile and preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to save profile.');
    }
  };

  const handleSaveHome = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await apiRequest<{ home: HomeInfo }>('/api/auth/home', {
        method: 'PUT',
        body: JSON.stringify({
          name: homeName,
          address,
          electricityRatePerKwh: Number(rate),
        }),
      });
      setHomeState(res.home);
      setStatusMsg('Home settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update home settings.');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await apiRequest<{ members: HomeMember[] }>('/api/auth/home/members', {
        method: 'POST',
        body: JSON.stringify({
          fullName: memberName.trim(),
          email: memberEmail.trim(),
          role: memberRole,
        }),
      });
      setMembersState(res.members);
      setMemberName('');
      setMemberEmail('');
      setStatusMsg('Family member access updated.');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not update family member.');
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Profile & Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your appearance, notifications, residence details, and family access roles.
        </p>
      </div>

      {statusMsg && (
        <div role="status" className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="glass-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">Profile & Appearance</h2>

          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-theme" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Theme
              </label>
              <select
                id="prof-theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
              >
                <option value="dark">Dark (Default)</option>
                <option value="light">Light</option>
              </select>
            </div>
            <div>
              <label htmlFor="prof-lang" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Language
              </label>
              <select
                id="prof-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as UserProfile['language'])}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
              >
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="es">Spanish</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="rounded accent-indigo-600"
            />
            <span>Enable device and sensor alerts</span>
          </label>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl accent-gradient text-white text-sm font-semibold cursor-pointer"
          >
            Save Profile
          </button>
        </form>

        <form onSubmit={handleSaveHome} className="glass-surface rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">
            Home Management · <span className="capitalize font-normal text-slate-500">{home?.role}</span>
          </h2>

          <div>
            <label htmlFor="home-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Home Name
            </label>
            <input
              id="home-name"
              type="text"
              required
              value={homeName}
              onChange={(e) => setHomeName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
            />
          </div>

          <div>
            <label htmlFor="home-address" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Location Label
            </label>
            <input
              id="home-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
            />
          </div>

          <div>
            <label htmlFor="home-rate" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Electricity Rate ({home?.currency}/kWh)
            </label>
            <input
              id="home-rate"
              type="number"
              step="0.01"
              min="0.01"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm font-mono-num"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl accent-gradient text-white text-sm font-semibold cursor-pointer"
          >
            Save Home Settings
          </button>
        </form>
      </div>

      {/* Family Members & RBAC */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold">Family Members & Access Roles</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Assign admin, member, or guest permissions for your residence.
          </p>
        </div>

        <form onSubmit={handleAddMember} className="grid sm:grid-cols-4 gap-3">
          <input
            type="text"
            required
            aria-label="Member full name"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="Full name"
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
          />
          <input
            type="email"
            required
            aria-label="Member email"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="email@example.com"
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
          />
          <select
            aria-label="Member role"
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as 'admin' | 'member' | 'guest')}
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm"
          >
            <option value="admin">Admin</option>
            <option value="member">Member</option>
            <option value="guest">Guest</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
          >
            Add Member
          </button>
        </form>

        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.07]">
          {members.map((m) => (
            <div key={m.id} className="py-3 flex items-center justify-between gap-3 text-sm">
              <div>
                <p className="font-medium">{m.fullName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{m.email}</p>
              </div>
              <span className="text-xs font-medium capitalize text-slate-600 dark:text-slate-300">
                {m.role}
              </span>
            </div>
          ))}
        </div>
      </section>

      <div>
        <button
          type="button"
          onClick={logout}
          className="px-4 py-2.5 rounded-xl bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25 text-sm font-semibold hover:bg-rose-500/20 cursor-pointer"
        >
          Sign Out of Session
        </button>
      </div>
    </div>
  );
}
