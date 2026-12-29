import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from '../lib/firebase';
import { BrandMark, EM_BOT_HERO_SRC } from './BrandMark';

interface AuthViewProps {
  onContinueDemo: () => void;
  onAuthSuccess: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export function AuthView({ onContinueDemo, onAuthSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const friendlyAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Use Sign in with Google below or enable Email/Password in Firebase Authentication > Sign-in method.';
    }
    if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
      return 'Incorrect email or password. Double-check your credentials or reset your password.';
    }
    if (raw.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Switch to Sign In instead.';
    }
    if (raw.includes('auth/weak-password')) {
      return 'Use at least 6 characters for your account password.';
    }
    if (raw.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in popup was closed before completing login.';
    }
    if (raw.includes('auth/too-many-requests')) {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    return raw.replace('Firebase: ', '').slice(0, 180);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onAuthSuccess();
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          setNotice('Please verify your email address via the link sent to your inbox before saving cloud settings.');
        }
        onAuthSuccess();
      } else if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
        }
        await sendEmailVerification(cred.user);
        setNotice('Account created. A verification email has been sent to your inbox.');
        onAuthSuccess();
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice('Password reset instructions sent. Check your email inbox.');
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F1EA] flex flex-col lg:flex-row">
      {/* Left luxury obsidian brand hero */}
      <div className="relative lg:w-1/2 overflow-hidden flex flex-col justify-between p-8 sm:p-12 lg:p-16 border-b lg:border-b-0 lg:border-r border-[#F4F1EA]/[0.06]">
        <img
          src={EM_BOT_HERO_SRC}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/75 to-[#09090B]/60"
        />

        <div className="relative z-10 flex items-center gap-3">
          <BrandMark size="md" />
          <div>
            <div className="text-lg font-bold tracking-tight font-display text-[#F4F1EA]">EM BOT</div>
            <div className="text-xs text-[#E5C158] tracking-wide">Smart Trading Robot</div>
          </div>
        </div>

        <div className="relative z-10 py-10 lg:py-0 max-w-lg space-y-5">
          <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#E5C158]">
            Trade Smart · Trade With Discipline
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold font-display leading-tight tracking-tight text-[#F4F1EA] [text-wrap:balance]">
            Disciplined Exness MT5 execution from your pocket.
          </h1>
          <p className="text-sm sm:text-base text-[#C2C0BA] leading-relaxed">
            Control your EM BOT Expert Advisor remotely, scan XAUUSD, BTCUSD, ETHUSD and major Forex pairs every 30 seconds with EMA 9/21, RSI and ATR confirmation, and audit every trade in real time.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-[#A1A1AA]">
            <span>Max 10 global open trades</span>
            <span aria-hidden="true">·</span>
            <span>Daily drawdown guard</span>
            <span aria-hidden="true">·</span>
            <span>Zero exposed MT5 keys</span>
          </div>
        </div>

        <div className="relative z-10 hidden lg:block text-xs text-[#71717A]">
          Appichi mobile irraa EM BOT MT5 to&apos;achuu, chart scan gochuu fi history ilaaluuf tajaajila.
        </div>
      </div>

      {/* Right auth surface */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold font-display tracking-tight">
              {mode === 'login' ? 'Sign in to EM BOT' : mode === 'register' ? 'Create trading account' : 'Reset password'}
            </h2>
            <p className="text-sm text-[#A1A1AA]">
              {mode === 'login'
                ? 'Access your cloud risk settings, saved trade history, and MT5 bridge controls.'
                : mode === 'register'
                ? 'Register with email verification or sign in directly with Google.'
                : 'Enter your registered email to receive a password reset link.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#111216] border border-[#F4F1EA]/[0.07]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setNotice(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA] hover:text-[#F4F1EA]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setNotice(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-[#1F222A] text-[#E5C158]' : 'text-[#A1A1AA] hover:text-[#F4F1EA]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200 leading-relaxed">
              {error}
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#F0D57C] flex items-start gap-2 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[48px] rounded-xl bg-[#F4F1EA] text-[#09090B] font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-white transition-colors cursor-pointer disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4 text-[#09090B]" />
            <span>Continue with Google</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-[#71717A]">
            <div className="h-px flex-1 bg-[#F4F1EA]/[0.08]" />
            <span>or use email</span>
            <div className="h-px flex-1 bg-[#F4F1EA]/[0.08]" />
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="text-xs font-medium text-[#C2C0BA]">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Trader Name"
                    className="w-full min-h-[46px] rounded-xl bg-[#111216] border border-[#F4F1EA]/[0.1] pl-10 pr-4 text-sm text-[#F4F1EA] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="text-xs font-medium text-[#C2C0BA]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="trader@example.com"
                  className="w-full min-h-[46px] rounded-xl bg-[#111216] border border-[#F4F1EA]/[0.1] pl-10 pr-4 text-sm text-[#F4F1EA] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-xs font-medium text-[#C2C0BA]">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                      }}
                      className="text-xs text-[#E5C158] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[46px] rounded-xl bg-[#111216] border border-[#F4F1EA]/[0.1] pl-10 pr-4 text-sm text-[#F4F1EA] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl gold-button-surface font-semibold text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                  ? 'Create Verified Account'
                  : 'Send Reset Link'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-center text-xs text-[#A1A1AA] hover:text-[#E5C158] cursor-pointer"
            >
              Back to Sign In
            </button>
          )}

          <div className="pt-2 border-t border-[#F4F1EA]/[0.07]">
            <button
              type="button"
              onClick={onContinueDemo}
              className="w-full min-h-[46px] rounded-xl border border-[#D4AF37]/30 bg-transparent text-[#E5C158] text-sm font-medium hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
            >
              Explore in DEMO MODE (Practice Account)
            </button>
            <p className="mt-2 text-center text-xs text-[#71717A]">
              Always test all trading logic on a demo account before connecting live funds.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
