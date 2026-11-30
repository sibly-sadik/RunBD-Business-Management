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
      className="min-h-screen flex flex-col relative overflow-x-hidden bg-[linear-gradient(155deg,#D5B5FB_0%,#C6A7F5_48%,#B48BE9_100%)] dark:bg-[linear-gradient(155deg,#110A22_0%,#1B1034_52%,#0D071B_100%)] text-slate-900 dark:text-slate-100"
    >
      {/* Ambient soft studio radial highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.28)_0%,rgba(255,255,255,0)_58%)] dark:bg-[radial-gradient(circle_at_50%_42%,rgba(147,51,234,0.2)_0%,rgba(15,10,30,0)_60%)]"
      />

      {/* Top minimal bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
        <div className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm border border-white/60 dark:border-purple-500/20 shadow-sm">
          <RunBDLogo variant="login" testId="gatekeeper-brand-logo" />
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-white/70 dark:border-purple-500/25 bg-white/85 dark:bg-slate-900/85 text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </header>

      {/* Main Centered 3D Clay Monitor + Elevated Tapered Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-3 sm:px-6 pt-16 sm:pt-24 pb-8 sm:pb-12">
        <div className="w-full max-w-[600px]">
          {/* Outer Dark-Navy 3D Clay Monitor Bezel */}
          <div className="relative rounded-t-[22px] sm:rounded-t-[28px] rounded-b-[18px] sm:rounded-b-[24px] bg-[linear-gradient(180deg,#251742_0%,#150C29_100%)] p-[2px] shadow-[0_28px_56px_-14px_rgba(64,17,114,0.48)] dark:shadow-[0_28px_60px_-14px_rgba(0,0,0,0.85)]">
            <div className="rounded-t-[20px] sm:rounded-t-[26px] rounded-b-[16px] sm:rounded-b-[22px] overflow-visible bg-[#140B26] pt-2.5 sm:pt-3.5 px-2.5 sm:px-3.5 pb-0">
              {/* Vibrant Purple Inner Monitor Screen */}
              <div className="relative rounded-t-[13px] sm:rounded-t-[17px] bg-[linear-gradient(162deg,#9B37DB_0%,#8628C4_48%,#6F19A8_100%)] dark:bg-[linear-gradient(162deg,#5E1B8E_0%,#481373_52%,#340C59_100%)] pt-3 sm:pt-5 pb-6 sm:pb-9 px-4 sm:px-14 shadow-[inset_0_2px_12px_rgba(255,255,255,0.16),inset_0_-6px_18px_rgba(45,6,74,0.45)]">
                {/* Elevated Tapered White Clay Form Card rising above Monitor Top Bezel */}
                <div className="relative mx-auto w-full max-w-[348px] sm:max-w-[366px] -mt-16 sm:-mt-24">
                  {/* Soft 3D cast shadow on screen + Tapered Trapezoid Clay Plate */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 drop-shadow-[0_20px_24px_rgba(53,8,92,0.46)] dark:drop-shadow-[0_22px_28px_rgba(0,0,0,0.65)]"
                  >
                    <div
                      className="w-full h-full rounded-t-[12px] rounded-b-[14px] bg-[linear-gradient(180deg,#FFFFFF_0%,#FAF8FE_68%,#F1EBFA_100%)] dark:bg-[linear-gradient(180deg,#1A1130_0%,#140D26_70%,#0F091D_100%)] border border-white/90 dark:border-purple-400/20"
                      style={{
                        clipPath: 'polygon(0% 0%, 100% 0%, 96.4% 100%, 3.6% 100%)',
                      }}
                    />
                  </div>

                  {/* Crisp Foreground Form Layer (unskewed for sharp typography & inputs) */}
                  <div className="relative z-10 px-6 sm:px-8 pt-6 sm:pt-7 pb-7 sm:pb-8">
                    {/* Circular RunBD Car Emblem at Top */}
                    <div className="w-[88px] h-[88px] sm:w-[100px] sm:h-[100px] mx-auto rounded-full p-[3px] bg-[radial-gradient(circle_at_35%_30%,#BAE6FD_0%,#38BDF8_45%,#0284C7_100%)] ring-[3px] ring-[#0D3B3E] dark:ring-emerald-400/80 shadow-[0_10px_22px_-6px_rgba(13,59,62,0.48),inset_0_2px_4px_rgba(255,255,255,0.65)] overflow-hidden flex items-center justify-center">
                      {!emblemFailed ? (
                        <img
                          src={RUNBD_EMBLEM_SRC}
                          alt="RunBD Emblem"
                          referrerPolicy="no-referrer"
                          onError={() => setEmblemFailed(true)}
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        <span className="text-xl font-extrabold tracking-tight text-white">RB</span>
                      )}
                    </div>

                    <div className="mt-3 text-center">
                      <h1 className="text-[15px] sm:text-base font-extrabold tracking-tight text-[#3A176E] dark:text-white">
                        RunBD Global Limited
                      </h1>
                    </div>

                    <form onSubmit={handleSubmit} className="mt-4 sm:mt-5 space-y-3.5 sm:space-y-4" noValidate>
                      {/* Login Field */}
                      <div>
                        <label
                          htmlFor="gatekeeper-login"
                          className="block text-[15px] font-extrabold tracking-tight text-[#7E22C0] dark:text-purple-300 [text-shadow:0_1.5px_0_rgba(88,28,135,0.22)] dark:[text-shadow:0_2px_0_rgba(0,0,0,0.45)] mb-1.5"
                        >
                          Login
                        </label>
                        <div className="rounded-[10px] p-[3.5px] bg-[linear-gradient(180deg,#FFA726_0%,#FB8C00_100%)] shadow-[0_4px_0_#D97706,0_8px_14px_-6px_rgba(234,88,12,0.45)]">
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
                            className="w-full px-3.5 py-2 rounded-[6.5px] bg-white dark:bg-[#160E2B] text-sm font-semibold text-[#1E1038] dark:text-white placeholder:text-slate-400 shadow-[inset_0_2px_4px_rgba(15,23,42,0.08)] focus:outline-none focus:ring-2 focus:ring-amber-300 transition-shadow"
                          />
                        </div>
                      </div>

                      {/* Password Field */}
                      <div>
                        <label
                          htmlFor="gatekeeper-password"
                          className="block text-[15px] font-extrabold tracking-tight text-[#7E22C0] dark:text-purple-300 [text-shadow:0_1.5px_0_rgba(88,28,135,0.22)] dark:[text-shadow:0_2px_0_rgba(0,0,0,0.45)] mb-1.5"
                        >
                          Password
                        </label>
                        <div className="relative rounded-[10px] p-[3.5px] bg-[linear-gradient(180deg,#FFA726_0%,#FB8C00_100%)] shadow-[0_4px_0_#D97706,0_8px_14px_-6px_rgba(234,88,12,0.45)] focus-within:ring-4 focus-within:ring-amber-300/60 dark:focus-within:ring-amber-400/40 transition-shadow">
                          <div className="relative rounded-[6.5px] bg-[#FEF3C7] dark:bg-[#191030] shadow-[inset_0_2px_5px_rgba(180,83,9,0.16)] overflow-hidden">
                            {/* Subtle 6-segment clay guide lines echoing reference password blocks */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 grid grid-cols-6 divide-x divide-amber-500/15 dark:divide-amber-400/15"
                            >
                              <span />
                              <span />
                              <span />
                              <span />
                              <span />
                              <span />
                            </div>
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
                              placeholder="Enter password"
                              className="relative z-10 w-full pl-3.5 pr-10 py-2 bg-transparent text-sm font-bold tracking-[0.14em] text-[#2B104E] dark:text-white placeholder:font-medium placeholder:tracking-normal placeholder:text-amber-900/55 dark:placeholder:text-amber-200/45 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-md text-amber-900/75 hover:text-amber-950 dark:text-amber-300/80 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-600/60 cursor-pointer"
                            >
                              {showPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {error && (
                        <div
                          role="alert"
                          data-testid="gatekeeper-error"
                          className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-xs font-semibold text-rose-700 dark:text-rose-300"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{error}</span>
                        </div>
                      )}

                      {/* 3D Clay Purple Submit Button */}
                      <div className="pt-2 flex justify-center">
                        <button
                          type="submit"
                          data-testid="gatekeeper-submit-btn"
                          className="w-[82%] sm:w-[78%] inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-[10px] bg-[linear-gradient(180deg,#9E3CE2_0%,#8222C6_55%,#6716A3_100%)] hover:from-[#A84BEB] hover:via-[#8C2BD1] hover:to-[#7019B0] active:translate-y-[2px] text-white text-sm font-bold tracking-wide shadow-[inset_0_1.5px_0_rgba(255,255,255,0.42),0_5px_0_#460D75,0_12px_20px_-6px_rgba(91,19,145,0.55)] active:shadow-[inset_0_1.5px_0_rgba(255,255,255,0.35),0_2px_0_#460D75] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-all cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Unlock Access</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              </div>

              {/* Monitor Bottom Chin (Pale Lavender-White Bezel + 4 Bottom-Right Embossed Control Bars) */}
              <div
                aria-hidden="true"
                className="mx-[-10px] sm:mx-[-14px] mt-1.5 sm:mt-2 px-4 sm:px-6 py-2.5 sm:py-3 rounded-b-[16px] sm:rounded-b-[22px] bg-[linear-gradient(180deg,#EFE6FD_0%,#DDD1F4_100%)] dark:bg-[linear-gradient(180deg,#261B42_0%,#1C1333_100%)] border-t border-white/80 dark:border-purple-400/20 shadow-[inset_0_-2px_4px_rgba(109,72,163,0.16)] flex items-center justify-between"
              >
                <span className="text-[10px] font-bold tracking-wider uppercase text-purple-900/45 dark:text-purple-300/45">
                  RunBD Gatekeeper
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="w-6 sm:w-8 h-2 rounded-[3px] bg-[#EAE0FA] dark:bg-[#2F2252] border border-[#9E87C8] dark:border-purple-500/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_1px_rgba(76,29,149,0.2)]" />
                  <span className="w-6 sm:w-8 h-2 rounded-[3px] bg-[#EAE0FA] dark:bg-[#2F2252] border border-[#9E87C8] dark:border-purple-500/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_1px_rgba(76,29,149,0.2)]" />
                  <span className="w-6 sm:w-8 h-2 rounded-[3px] bg-[#EAE0FA] dark:bg-[#2F2252] border border-[#9E87C8] dark:border-purple-500/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_1px_rgba(76,29,149,0.2)]" />
                  <span className="w-6 sm:w-8 h-2 rounded-[3px] bg-[#EAE0FA] dark:bg-[#2F2252] border border-[#9E87C8] dark:border-purple-500/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_1px_rgba(76,29,149,0.2)]" />
                </div>
              </div>
            </div>
          </div>

          {/* Tapered Deep-Purple 3D Monitor Stand Neck */}
          <div aria-hidden="true" className="flex flex-col items-center">
            <div
              className="w-24 sm:w-28 h-6 sm:h-8 bg-[linear-gradient(180deg,#3C0A68_0%,#7A20BD_45%,#6616A2_100%)] dark:bg-[linear-gradient(180deg,#250842_0%,#58198C_65%,#43116D_100%)] shadow-[0_10px_18px_-6px_rgba(59,7,100,0.45)]"
              style={{
                clipPath: 'polygon(0% 0%, 100% 0%, 91% 100%, 9% 100%)',
              }}
            />
          </div>
        </div>
      </main>

      <div className="relative z-10 bg-white/55 dark:bg-slate-950/60 backdrop-blur-xs">
        <AppFooter />
      </div>
    </div>
  );
}
