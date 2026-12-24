import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useLanguage } from '../../context/LanguageContext';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

interface Props {
  mode: Mode;
  onNavigate: (path: string) => void;
}

const titlesAr: Record<Mode, string> = {
  login: 'تسجيل الدخول',
  register: 'إنشاء حساب',
  forgot: 'استعادة كلمة المرور',
  reset: 'كلمة مرور جديدة',
};

const titlesEn: Record<Mode, string> = {
  login: 'Sign In',
  register: 'Create Account',
  forgot: 'Reset Password',
  reset: 'New Password',
};

// Localized messages replace the browser's native validation bubbles on this form.
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fieldClass =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white';

export const AccountAuthPage: React.FC<Props> = ({ mode, onNavigate }) => {
  const { signIn, signUp, requestPasswordReset, completePasswordReset, userId } = useCustomerAuth();
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const titles = isAr ? titlesAr : titlesEn;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  // Supabase recovery links land here with the session in the URL hash.
  useEffect(() => {
    if (mode !== 'reset' || !supabase) return;
    const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
    if (!hash) return;
    const params = new URLSearchParams(hash);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (accessToken && refreshToken) {
      void supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    }
  }, [mode]);

  useEffect(() => {
    if (userId && (mode === 'login' || mode === 'register' || mode === 'reset')) {
      onNavigate('/account');
    }
  }, [userId, mode, onNavigate]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setDone('');

    const cleanEmail = email.trim();
    if (mode !== 'reset') {
      if (!cleanEmail) return setError(isAr ? 'اكتب البريد الإلكتروني.' : 'Please enter your email address.');
      if (!emailPattern.test(cleanEmail)) {
        return setError(
          isAr
            ? 'اكتب بريد إلكتروني صحيح، مثال name@example.com.'
            : 'Please enter a valid email address, e.g. name@example.com.'
        );
      }
    }
    if (mode === 'register' && !fullName.trim()) {
      return setError(isAr ? 'اكتب الاسم بالكامل.' : 'Please enter your full name.');
    }
    if (mode !== 'forgot' && !password) {
      return setError(isAr ? 'اكتب كلمة المرور.' : 'Please enter your password.');
    }
    if ((mode === 'register' || mode === 'reset') && !confirm) {
      return setError(isAr ? 'اكتب تأكيد كلمة المرور.' : 'Please confirm your password.');
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else if (mode === 'register') {
        if (password.length < 8) {
          throw new Error(isAr ? 'كلمة المرور لازم تكون 8 أحرف على الأقل.' : 'Password must be at least 8 characters.');
        }
        if (password !== confirm) {
          throw new Error(isAr ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
        }
        if (!/^01[0125][0-9]{8}$/.test(phone.trim())) {
          throw new Error(
            isAr
              ? 'اكتب رقم موبايل مصري صحيح، مثال 01012345678.'
              : 'Please enter a valid Egyptian mobile number, e.g. 01012345678.'
          );
        }
        const result = await signUp(email, password, fullName, phone);
        setDone(
          result.needsConfirmation
            ? isAr
              ? 'بعتنالك إيميل تفعيل. افتحه واضغط اللينك عشان تقدر تسجل الدخول.'
              : 'We sent you a verification email. Open it and click the link to sign in.'
            : isAr
              ? 'تم إنشاء الحساب وتسجيل الدخول.'
              : 'Account created and signed in.'
        );
      } else if (mode === 'forgot') {
        await requestPasswordReset(email);
        setDone(
          isAr
            ? 'لو الإيميل ده مسجل عندنا، هيوصلك لينك لإعادة تعيين كلمة المرور خلال دقايق.'
            : 'If this email is registered, you will receive a password reset link shortly.'
        );
      } else {
        if (password.length < 8) {
          throw new Error(isAr ? 'كلمة المرور لازم تكون 8 أحرف على الأقل.' : 'Password must be at least 8 characters.');
        }
        if (password !== confirm) {
          throw new Error(isAr ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
        }
        await completePasswordReset(password);
        setDone(isAr ? 'تم تغيير كلمة المرور. جارٍ تحويلك لحسابك...' : 'Password updated. Redirecting to your account...');
        onNavigate('/account');
      }
    } catch (err: any) {
      setError(err?.message || (isAr ? 'حدث خطأ. حاول مرة أخرى.' : 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10" dir="rtl">
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{titles[mode]}</h1>
      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
        {isAr
          ? 'الحساب بيخليك تتابع طلباتك وتشوف سجلك. الشراء كضيف شغال زي ما هو ومش محتاج حساب.'
          : 'An account lets you track your orders and view your history. Guest checkout still works without an account.'}
      </p>

      <form onSubmit={submit} noValidate className="mt-6 space-y-3">
        {mode === 'register' && (
          <>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={isAr ? 'الاسم بالكامل' : 'Full name'} className={fieldClass} />
            <input required inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={isAr ? 'رقم الموبايل (01xxxxxxxxx)' : 'Mobile number (01xxxxxxxxx)'} dir="ltr" className={fieldClass} />
          </>
        )}
        {mode !== 'reset' && (
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={isAr ? 'البريد الإلكتروني' : 'Email address'} dir="ltr" className={fieldClass} />
        )}
        {mode !== 'forgot' && (
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={isAr ? 'كلمة المرور' : 'Password'} dir="ltr" className={fieldClass} />
        )}
        {(mode === 'register' || mode === 'reset') && (
          <input required type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={isAr ? 'تأكيد كلمة المرور' : 'Confirm password'} dir="ltr" className={fieldClass} />
        )}

        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</div>}
        {done && <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{done}</div>}

        <button type="submit" disabled={busy} className="w-full rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black">
          {busy ? (isAr ? 'جارٍ التنفيذ...' : 'Please wait...') : titles[mode]}
        </button>
      </form>

      <div className="mt-5 space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
        {mode === 'login' && (
          <>
            <button type="button" onClick={() => onNavigate('/account/register')} className="block underline">
              {isAr ? 'معندكش حساب؟ اعمل حساب جديد' : "Don't have an account? Create one"}
            </button>
            <button type="button" onClick={() => onNavigate('/account/forgot')} className="block underline">
              {isAr ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
            </button>
          </>
        )}
        {mode === 'register' && (
          <button type="button" onClick={() => onNavigate('/account/login')} className="block underline">
            {isAr ? 'عندك حساب؟ سجل الدخول' : 'Already have an account? Sign in'}
          </button>
        )}
        {(mode === 'forgot' || mode === 'reset') && (
          <button type="button" onClick={() => onNavigate('/account/login')} className="block underline">
            {isAr ? 'رجوع لتسجيل الدخول' : 'Back to sign in'}
          </button>
        )}
      </div>
    </div>
  );
};

export default AccountAuthPage;
