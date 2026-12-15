import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useCustomerAuth } from '../../context/CustomerAuthContext';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

interface Props {
  mode: Mode;
  onNavigate: (path: string) => void;
}

const titles: Record<Mode, string> = {
  login: 'تسجيل الدخول',
  register: 'إنشاء حساب',
  forgot: 'استعادة كلمة المرور',
  reset: 'كلمة مرور جديدة',
};

// Arabic messages replace the browser's own English validation bubbles on this form.
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fieldClass =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white';

export const AccountAuthPage: React.FC<Props> = ({ mode, onNavigate }) => {
  const { signIn, signUp, requestPasswordReset, completePasswordReset, userId } = useCustomerAuth();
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

    // Validate here, in Arabic, instead of letting the browser show its own
    // English bubble (the form is noValidate).
    const cleanEmail = email.trim();
    if (mode !== 'reset') {
      if (!cleanEmail) return setError('اكتب البريد الإلكتروني.');
      if (!emailPattern.test(cleanEmail)) return setError('اكتب بريد إلكتروني صحيح، مثال name@example.com.');
    }
    if (mode === 'register' && !fullName.trim()) return setError('اكتب الاسم بالكامل.');
    if (mode !== 'forgot' && !password) return setError('اكتب كلمة المرور.');
    if ((mode === 'register' || mode === 'reset') && !confirm) return setError('اكتب تأكيد كلمة المرور.');

    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else if (mode === 'register') {
        if (password.length < 8) throw new Error('كلمة المرور لازم تكون 8 أحرف على الأقل.');
        if (password !== confirm) throw new Error('كلمتا المرور غير متطابقتين.');
        if (!/^01[0125][0-9]{8}$/.test(phone.trim())) throw new Error('اكتب رقم موبايل مصري صحيح، مثال 01012345678.');
        const result = await signUp(email, password, fullName, phone);
        setDone(result.needsConfirmation
          ? 'بعتنالك إيميل تفعيل. افتحه واضغط اللينك عشان تقدر تسجل الدخول.'
          : 'تم إنشاء الحساب وتسجيل الدخول.');
      } else if (mode === 'forgot') {
        await requestPasswordReset(email);
        setDone('لو الإيميل ده مسجل عندنا، هيوصلك لينك لإعادة تعيين كلمة المرور خلال دقايق.');
      } else {
        if (password.length < 8) throw new Error('كلمة المرور لازم تكون 8 أحرف على الأقل.');
        if (password !== confirm) throw new Error('كلمتا المرور غير متطابقتين.');
        await completePasswordReset(password);
        setDone('تم تغيير كلمة المرور. جارٍ تحويلك لحسابك...');
        onNavigate('/account');
      }
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10" dir="rtl">
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{titles[mode]}</h1>
      <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
        الحساب بيخليك تتابع طلباتك وتشوف سجلك. الشراء كضيف شغال زي ما هو ومش محتاج حساب.
      </p>

      <form onSubmit={submit} noValidate className="mt-6 space-y-3">
        {mode === 'register' && (
          <>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="الاسم بالكامل" className={fieldClass} />
            <input required inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل (01xxxxxxxxx)" dir="ltr" className={fieldClass} />
          </>
        )}
        {mode !== 'reset' && (
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="البريد الإلكتروني" dir="ltr" className={fieldClass} />
        )}
        {mode !== 'forgot' && (
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="كلمة المرور" dir="ltr" className={fieldClass} />
        )}
        {(mode === 'register' || mode === 'reset') && (
          <input required type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="تأكيد كلمة المرور" dir="ltr" className={fieldClass} />
        )}

        {error && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</div>}
        {done && <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{done}</div>}

        <button type="submit" disabled={busy} className="w-full rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 dark:bg-white dark:text-black">
          {busy ? 'جارٍ التنفيذ...' : titles[mode]}
        </button>
      </form>

      <div className="mt-5 space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
        {mode === 'login' && (
          <>
            <button type="button" onClick={() => onNavigate('/account/register')} className="block underline">معندكش حساب؟ اعمل حساب جديد</button>
            <button type="button" onClick={() => onNavigate('/account/forgot')} className="block underline">نسيت كلمة المرور؟</button>
          </>
        )}
        {mode === 'register' && (
          <button type="button" onClick={() => onNavigate('/account/login')} className="block underline">عندك حساب؟ سجل الدخول</button>
        )}
        {(mode === 'forgot' || mode === 'reset') && (
          <button type="button" onClick={() => onNavigate('/account/login')} className="block underline">رجوع لتسجيل الدخول</button>
        )}
      </div>
    </div>
  );
};

export default AccountAuthPage;
