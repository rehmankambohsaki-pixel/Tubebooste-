import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  MailCheck,
  Play,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  loginUser,
  sendPasswordReset,
  signInWithGoogle,
  signUpUser,
  suggestUsernameFromName,
} from '../services/authService';
import type { UserAccount } from '../types';
import { LegalModal } from './LegalModal';

interface AuthScreenProps {
  onAuthenticated: (user: UserAccount) => void;
}

type AuthMode = 'login' | 'signup' | 'forgot';

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 5.04c1.94 0 3.51.68 4.6 1.72l3.43-3.43C17.95 1.39 15.23 0 12 0 7.31 0 3.25 2.69 1.28 6.6l3.99 3.1C6.23 6.82 8.88 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.87 3c2.26-2.09 3.55-5.17 3.55-8.82z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.3a7.17 7.17 0 0 1 0-4.6L1.28 6.6A12.01 12.01 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l3.99-3.1z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.12 0-5.77-1.78-6.73-4.66L1.28 17.4C3.25 21.31 7.31 24 12 24z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  const suggestedHandle = suggestUsernameFromName(fullName);

  useEffect(() => {
    if (!usernameEdited && mode === 'signup') {
      setUsername(suggestedHandle);
    }
  }, [suggestedHandle, usernameEdited, mode]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleSubmitting(true);
    try {
      const user = await signInWithGoogle();
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'signup') {
        const user = await signUpUser({
          fullName,
          email,
          password,
          confirmPassword,
          username,
          acceptedTerms,
        });
        onAuthenticated(user);
      } else if (mode === 'login') {
        const user = await loginUser({ email, password });
        onAuthenticated(user);
      } else {
        await sendPasswordReset(email);
        setNotice(
          `Password reset link sent to ${email.trim()}. Check your inbox (and spam folder) to set a new password, then log in.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  return (
    <div className="min-h-screen tubeboost-canvas relative overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Animated atmospheric orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-24 w-96 h-96 rounded-full bg-violet-600/25 blur-[110px] animate-orb"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 -right-24 w-[420px] h-[420px] rounded-full bg-rose-500/20 blur-[120px] animate-orb"
        style={{ animationDelay: '-4s' }}
      />

      {/* Single attribution header at the top of the auth page */}
      <div className="w-full max-w-5xl mb-6 text-center relative z-10">
        <p className="text-xs sm:text-sm font-semibold tracking-wide text-violet-300">
          Made by Rehman Kamboh
        </p>
      </div>

      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
        {/* Brand showcase column */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="lg:col-span-6 space-y-6 text-center lg:text-left"
        >
          <div className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 via-violet-600 to-sky-400 flex items-center justify-center shadow-lg shadow-violet-900/50">
              <Play className="w-5 h-5 text-white fill-white ml-0.5" />
            </div>
            <span className="font-display text-2xl font-bold tracking-tight text-white">
              TubeBoost
            </span>
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12]">
              Rank faster. Talk live with AI. Grow like a pro.
            </h1>
            <p className="text-base text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Generate high-CTR titles, live web trends, video scripts, real-time Gemini Live voice chat, live speech translation, and studio voiceovers—synced securely with your account.
            </p>
          </div>

          <div className="hidden sm:grid grid-cols-3 gap-4 pt-2 max-w-lg mx-auto lg:mx-0">
            <div className="glass-panel-subtle rounded-2xl p-4">
              <p className="font-mono text-lg font-semibold text-white">Voice</p>
              <p className="text-xs text-slate-400 mt-1">Gemini Live &amp; speech</p>
            </div>
            <div className="glass-panel-subtle rounded-2xl p-4">
              <p className="font-mono text-lg font-semibold text-white">18+</p>
              <p className="text-xs text-slate-400 mt-1">Creator languages</p>
            </div>
            <div className="glass-panel-subtle rounded-2xl p-4">
              <p className="font-mono text-lg font-semibold text-white">Cloud</p>
              <p className="text-xs text-slate-400 mt-1">Firebase synced history</p>
            </div>
          </div>
        </motion.div>

        {/* Glass Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.04 }}
          className="lg:col-span-6"
        >
          <div className="glass-panel rounded-3xl p-6 sm:p-8 max-w-md mx-auto w-full">
            {mode !== 'forgot' ? (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/30 border border-white/10 mb-5">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-[42px] rounded-xl text-sm font-medium transition-all ${
                    mode === 'login'
                      ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`min-h-[42px] rounded-xl text-sm font-medium transition-all ${
                    mode === 'signup'
                      ? 'bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-md'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Sign up
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="w-5 h-5 text-violet-300" />
                  <h2 className="text-lg font-semibold text-white">Reset password</h2>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs text-violet-300 hover:text-violet-200 font-medium"
                >
                  Back to login
                </button>
              </div>
            )}

            {mode !== 'forgot' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleSubmitting || submitting}
                  className="w-full min-h-[46px] rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2.5 shadow-md transition-all active:scale-[0.99] disabled:opacity-60"
                >
                  <GoogleMark />
                  <span>{googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}</span>
                </button>

                <div className="relative my-5 flex items-center">
                  <div className="flex-1 border-t border-white/10" />
                  <span className="px-3 text-[11px] uppercase tracking-wider text-slate-400">
                    or with email
                  </span>
                  <div className="flex-1 border-t border-white/10" />
                </div>
              </>
            )}

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-xs text-rose-200 leading-relaxed space-y-2"
              >
                <p>{error}</p>
                {mode === 'signup' && error.toLowerCase().includes('already exists') && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-violet-200 underline underline-offset-2 font-medium hover:text-white"
                  >
                    Switch to Log in
                  </button>
                )}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="mb-4 rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-4 py-3 text-xs text-emerald-200 leading-relaxed flex items-start gap-2"
              >
                <MailCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    maxLength={120}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alexander Reid"
                    className="glass-input w-full min-h-[44px] rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  maxLength={200}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="glass-input w-full min-h-[44px] rounded-xl px-3.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>

              {mode === 'forgot' && (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Enter your account email above and we will send you a secure password reset link from Firebase.
                </p>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs text-violet-300 hover:text-violet-200 font-medium"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="glass-input w-full min-h-[44px] rounded-xl pl-3.5 pr-12 text-sm text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-300">
                        Confirm password
                      </label>
                      {passwordsMatch && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          Matches
                        </span>
                      )}
                      {passwordsMismatch && (
                        <span className="text-[11px] text-rose-300">Passwords do not match</span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="glass-input w-full min-h-[44px] rounded-xl pl-3.5 pr-12 text-sm text-white placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white transition-colors"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="auth-username" className="block text-xs font-medium text-slate-300">
                        Username <span className="text-slate-500">(optional)</span>
                      </label>
                      {suggestedHandle && username !== suggestedHandle && (
                        <button
                          type="button"
                          onClick={() => {
                            setUsername(suggestedHandle);
                            setUsernameEdited(false);
                          }}
                          className="text-[11px] text-violet-300 hover:text-violet-200 inline-flex items-center gap-1"
                        >
                          <Sparkles className="w-3 h-3" />
                          Use @{suggestedHandle}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">@</span>
                      <input
                        id="auth-username"
                        type="text"
                        maxLength={60}
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          setUsernameEdited(true);
                        }}
                        placeholder={suggestedHandle || 'alex_reid'}
                        className="glass-input w-full min-h-[44px] rounded-xl pl-8 pr-3.5 text-sm text-white placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-3 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded border-white/20 bg-black/40 text-violet-500 focus:ring-violet-400"
                    />
                    <span className="text-xs text-slate-300 leading-relaxed">
                      I agree to the{' '}
                      <button
                        type="button"
                        onClick={() => setLegalDoc('terms')}
                        className="text-violet-300 hover:text-violet-200 underline underline-offset-2"
                      >
                        Terms &amp; Conditions
                      </button>{' '}
                      and{' '}
                      <button
                        type="button"
                        onClick={() => setLegalDoc('privacy')}
                        className="text-violet-300 hover:text-violet-200 underline underline-offset-2"
                      >
                        Privacy Policy
                      </button>
                      .
                    </span>
                  </label>
                </>
              )}

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="w-full min-h-[48px] mt-2 rounded-xl bg-gradient-to-r from-violet-600 via-violet-500 to-rose-500 hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-900/40 transition-all active:scale-[0.99] disabled:opacity-50"
              >
                <span>
                  {submitting
                    ? 'Please wait...'
                    : mode === 'signup'
                      ? 'Create account'
                      : mode === 'login'
                        ? 'Log in'
                        : 'Send reset email'}
                </span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </motion.div>
      </div>

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
};
