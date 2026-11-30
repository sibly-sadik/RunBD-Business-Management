import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Moon, Sun } from 'lucide-react';
import { GATEKEEPER_USERNAME, validateGatekeeperCredentials } from '../utils/gatekeeperLogic';
import { AppFooter } from './AppFooter';
import { RunBDLogo } from './RunBDLogo';

interface GatekeeperScreenProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onUnlock: () => void;
  isSplashVisible?: boolean;
}

const RUNBD_EMBLEM_SRC = '/assets/aistudio/WhatsApp_Image_2026-10-29_at_11.52.03_ee88581e.jpeg';

export function GatekeeperScreen({
  theme,
  onToggleTheme,
  onUnlock,
  isSplashVisible = false,
}: GatekeeperScreenProps) {
  const [loginInput, setLoginInput] = useState(GATEKEEPER_USERNAME);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [emblemFailed, setEmblemFailed] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isSplashVisible) {
      passwordInputRef.current?.focus({ preventScroll: true });
    }
  }, [isSplashVisible]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const result = validateGatekeeperCredentials(loginInput, passwordInput);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    onUnlock();
  };

  return (
    <div
      data-testid="gatekeeper-screen"
      className="min-h-screen flex flex-col bg-gradient-to-br from-purple-100 via-violet-100/80 to-slate-100 dark:from-slate-950 dark:via-[#16102b] dark:to-slate-950 text-slate-900 dark:text-slate-100 overflow-x-hidden"
    >
      {/* Top minimal bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4">
        <RunBDLogo variant="login" testId="gatekeeper-brand-logo" />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-purple-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      {/* Main Centered Monitor Frame + Elevated Gatekeeper Card */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className="w-full max-w-[540px]">
          {/* Monitor Display Bezel & Screen Frame */}
          <div className="relative rounded-2xl sm:rounded-3xl p-2.5 sm:p-3.5 bg-slate-900 dark:bg-slate-950 border-2 border-slate-800 dark:border-slate-700/90 shadow-2xl">
            {/* Monitor Inner Screen Surface */}
            <div className="rounded-xl sm:rounded-2xl bg-gradient-to-b from-violet-600 via-purple-600 to-indigo-700 dark:from-violet-950 dark:via-purple-950/95 dark:to-indigo-950 pt-4 sm:pt-6 pb-7 sm:pb-9 px-3 sm:px-8">
              {/* Elevated White/Slate Gatekeeper Form Card */}
              <div className="relative mx-auto w-full max-w-[360px] -mt-8 sm:-mt-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_24px_48px_-12px_rgba(59,7,100,0.45)] px-5 py-6 sm:px-7 sm:py-7">
                {/* Circular RunBD Emblem */}
                <div className="w-20 h-20 sm:w-24 sm:h-24 mx-auto rounded-full p-1 bg-gradient-to-b from-sky-300 via-sky-500 to-cyan-700 ring-[3px] ring-slate-900 dark:ring-emerald-400/75 shadow-lg overflow-hidden flex items-center justify-center">
                  {!emblemFailed ? (
                    <img
                      src={RUNBD_EMBLEM_SRC}
                      alt="RunBD Emblem"
                      referrerPolicy="no-referrer"
                      onError={() => setEmblemFailed(true)}
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold tracking-tight text-white">RB</span>
                  )}
                </div>

                <div className="mt-3.5 text-center">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                    RunBD Global Limited
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Verify access to open RunBD workspace login
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="gatekeeper-login"
                      className="block text-sm font-bold text-purple-700 dark:text-purple-300 mb-1.5"
                    >
                      Login
                    </label>
                    <input
                      id="gatekeeper-login"
                      type="text"
                      autoComplete="username"
                      value={loginInput}
                      onChange={(e) => {
                        setLoginInput(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="admin@runbd"
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-amber-500 dark:border-amber-400 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/35 focus:border-amber-600 dark:focus:border-amber-300 transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="gatekeeper-password"
                      className="block text-sm font-bold text-purple-700 dark:text-purple-300 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        ref={passwordInputRef}
                        id="gatekeeper-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        autoFocus
                        value={passwordInput}
                        onChange={(e) => {
                          setPasswordInput(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="Enter Gatekeeper password"
                        className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border-2 border-amber-500 dark:border-amber-400 bg-white dark:bg-slate-950 text-sm font-semibold tracking-wide text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-amber-400/35 focus:border-amber-600 dark:focus:border-amber-300 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      data-testid="gatekeeper-error"
                      className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-xs font-medium text-rose-700 dark:text-rose-300"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="pt-1">
                    <button
                      type="submit"
                      data-testid="gatekeeper-submit-btn"
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-b from-violet-600 to-purple-700 hover:from-violet-500 hover:to-purple-600 active:translate-y-px text-white text-sm font-bold tracking-wide shadow-[0_5px_0_0_rgba(88,28,135,0.65)] hover:shadow-[0_4px_0_0_rgba(88,28,135,0.75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 transition-all cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Unlock Access</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Monitor Bottom Bezel Chin + Subtle Control Slots */}
            <div
              aria-hidden="true"
              className="mt-2 sm:mt-2.5 px-3 py-1.5 rounded-lg bg-slate-100/95 dark:bg-slate-800/95 flex items-center justify-between"
            >
              <span className="text-[10px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                RunBD Gatekeeper
              </span>
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-1.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
                <span className="w-4 h-1.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
                <span className="w-4 h-1.5 rounded-xs bg-slate-300 dark:bg-slate-600" />
                <span className="w-4 h-1.5 rounded-xs bg-emerald-500/70 dark:bg-emerald-400/70" />
              </div>
            </div>
          </div>

          {/* Monitor Stand Neck & Base */}
          <div aria-hidden="true" className="hidden sm:flex flex-col items-center">
            <div className="w-20 h-3 bg-gradient-to-b from-purple-700 to-indigo-800 dark:from-purple-800 dark:to-slate-800 shadow-md" />
            <div className="w-40 h-2.5 rounded-full bg-slate-300/90 dark:bg-slate-800 border border-slate-400/30 dark:border-slate-700 shadow-sm" />
          </div>
        </div>
      </main>

      <AppFooter />
    </div>
  );
}
