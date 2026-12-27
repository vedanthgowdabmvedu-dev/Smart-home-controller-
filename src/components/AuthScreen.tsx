import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Home,
  Lock,
  Mail,
  User,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';
import { firebaseConfigSummary, type AuthDiagnosticError } from '../firebase';

const HERO_IMAGE = '/src/assets/images/room_living_modern_1798226593514.jpg';

function GoogleLogo() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthScreen() {
  const {
    login,
    register,
    loginWithGoogle,
    enterDemoMode,
    firebaseAuthReady,
    firebaseConfigured,
    firebaseProjectId,
    firebaseAuthDomain,
    serverFirebaseReady,
    lastAuthDebug,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [error, setError] = useState('');
  const [googleDiagError, setGoogleDiagError] = useState<AuthDiagnosticError | null>(null);
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setGoogleDiagError(null);
    setNotice('');

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(fullName.trim(), email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete sign-in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setGoogleDiagError(null);
    setNotice('');
    setSubmitting(true);
    try {
      await enterDemoMode();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not enter simulation home.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = () => {
    setError('');
    setGoogleDiagError(null);
    setNotice(
      'Password recovery emails apply only to Firebase Email/Password accounts. Currently Google Sign-In is enabled via Firebase Authentication; you can sign in with Google or create a local email account.'
    );
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleDiagError(null);
    setNotice('');
    setGoogleLoading(true);
    try {
      const diagError = await loginWithGoogle();
      if (diagError) {
        setGoogleDiagError(diagError);
        setShowDebug(true);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isBusy = submitting || googleLoading;

  return (
    <div className="min-h-screen w-full grid lg:grid-cols-12 bg-[#F4F6FA] dark:bg-[#060A14] text-slate-900 dark:text-slate-100">
      {/* Left architectural showcase panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 overflow-hidden bg-[#060A14]">
        <img
          src={HERO_IMAGE}
          alt="Modern smart home living room at twilight"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060A14] via-[#060A14]/45 to-[#060A14]/30" />
        <div className="relative z-10 flex flex-col justify-between p-12 xl:p-16 w-full">
          <div className="flex items-center gap-3 text-white">
            <div className="w-10 h-10 rounded-xl accent-gradient flex items-center justify-center">
              <Home className="w-5 h-5" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight">
              Smart Home Controller AI
            </span>
          </div>

          <div className="max-w-xl">
            <p className="text-xs font-medium tracking-wide text-blue-300 mb-4">
              Your Home · Your Intelligence · Your Control
            </p>
            <h1 className="font-display text-4xl xl:text-5xl font-semibold text-white leading-[1.1] tracking-tight [text-wrap:balance]">
              Orchestrate every room, climate zone, and watt with quiet precision.
            </h1>
            <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-lg">
              Monitor live environmental sensors, automate daily schedules, track electricity usage,
              and control appliances through a server-validated AI assistant.
            </p>
            <div className="mt-8 flex items-center gap-6 text-sm text-slate-300">
              <span className="tabular-nums">5 pre-configured zones</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="tabular-nums">12 simulated devices</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Live telemetry stream</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="w-full max-w-md"
        >
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl accent-gradient flex items-center justify-center text-white">
              <Home className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display font-semibold text-base leading-tight">
                Smart Home Controller AI
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your Home. Your Intelligence. Your Control.
              </p>
            </div>
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {mode === 'login'
              ? 'Sign in to access your home dashboard, automations, and energy telemetry.'
              : 'Set up your personal workspace with simulated smart rooms ready out of the box.'}
          </p>

          <button
            type="button"
            onClick={handleDemo}
            disabled={isBusy}
            className="mt-6 w-full py-3 px-4 rounded-xl accent-gradient text-white text-sm font-semibold flex items-center justify-center gap-2 accent-glow hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
          >
            <span>Enter Simulation Home</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isBusy || !firebaseAuthReady}
            className="mt-3 w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.04] text-sm font-medium flex items-center justify-center gap-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-60"
          >
            <GoogleLogo />
            <span>
              {googleLoading
                ? 'Signing in with Google...'
                : !firebaseAuthReady
                ? 'Initializing Google Sign-In...'
                : 'Continue with Google'}
            </span>
          </button>

          {googleDiagError && (
            <div
              role="alert"
              className="mt-3 px-3.5 py-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 space-y-1.5"
            >
              <p className="font-semibold">
                {googleDiagError.message}{' '}
                <span className="font-mono text-[11px] opacity-80">({googleDiagError.code})</span>
              </p>
              <p className="opacity-90 leading-relaxed">{googleDiagError.hint}</p>
            </div>
          )}

          {/* Collapsible Google Auth Debug Panel */}
          <div className="mt-2.5">
            <button
              type="button"
              onClick={() => setShowDebug((open) => !open)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <Bug className="w-3.5 h-3.5" />
              <span>Google Auth Debug</span>
              {showDebug ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showDebug && (
              <div className="mt-2 p-3.5 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Client SDK ready</span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    {firebaseAuthReady && firebaseConfigured ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-500" />
                    )}
                    {firebaseAuthReady && firebaseConfigured ? 'Yes' : 'Pending / Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Server token verifier</span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    {serverFirebaseReady ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-500" />
                    )}
                    {serverFirebaseReady ? 'Connected' : 'Unavailable'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">OAuth client ID</span>
                  <span className="font-medium">
                    {firebaseConfigSummary.hasOAuthClientId ? 'Configured' : 'Missing'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Project ID</span>
                  <span className="font-mono text-[11px] text-right break-all max-w-[260px]">
                    {firebaseProjectId || 'not set'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Auth domain</span>
                  <span className="font-mono text-[11px] text-right break-all max-w-[260px]">
                    {firebaseAuthDomain || 'not set'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Current host</span>
                  <span className="font-mono text-[11px] text-right break-all max-w-[260px]">
                    {currentHost || 'unknown'}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-white/10">
                  <p className="text-slate-500 dark:text-slate-400">
                    Last attempt:{' '}
                    <span className="text-slate-800 dark:text-slate-200 font-medium">
                      {lastAuthDebug.status === 'idle'
                        ? 'None yet'
                        : `${lastAuthDebug.code} (${lastAuthDebug.timestamp})`}
                    </span>
                  </p>
                  {lastAuthDebug.firestoreWarning && (
                    <p className="mt-1 text-amber-600 dark:text-amber-300 leading-relaxed">
                      Firestore sync notice: {lastAuthDebug.firestoreWarning}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
            <span>or continue with email</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
          </div>

          <div
            className="flex gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5 mb-5"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError('');
                setGoogleDiagError(null);
                setNotice('');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#131C33] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError('');
                setGoogleDiagError(null);
                setNotice('');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#131C33] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-700 dark:text-blue-200 leading-relaxed">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-fullname"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Rivera"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#0E1526] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-indigo-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 text-xs text-center text-slate-500 dark:text-slate-400">
            Firebase Google Sign-In enabled · Server-verified ID tokens
          </p>
        </motion.div>
      </div>
    </div>
  );
}
