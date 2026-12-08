import React, { useState } from 'react';
import { OutfitZoneLogo } from '../../components/common/OutfitZoneLogo';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { Lock, Mail, AlertCircle, ArrowLeft, UserPlus, KeyRound } from 'lucide-react';

interface AdminLoginPageProps {
  onBackToStore?: () => void;
  onLoginSuccess?: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  onBackToStore,
  onLoginSuccess,
}) => {
  const { signInWithEmailPassword, authError, isLoading } = useAdminAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteSecret, setInviteSecret] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const finishLogin = () => {
    if (onLoginSuccess) {
      onLoginSuccess();
    } else {
      window.history.pushState({}, '', '/admin');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (mode === 'login') {
      if (await signInWithEmailPassword(email, password)) finishLogin();
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, inviteSecret }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setFormError(result.error || 'تعذر إنشاء حساب الأدمن.');
        return;
      }

      const signedIn = await signInWithEmailPassword(email, password);
      if (signedIn) {
        finishLogin();
      } else {
        setFormError('تم إنشاء الحساب. سجّل الدخول الآن باستخدام البريد وكلمة المرور.');
        setMode('login');
        setInviteSecret('');
      }
    } catch {
      setFormError('تعذر الاتصال بالسيرفر. تحقق من الإنترنت وحاول مرة أخرى.');
    } finally {
      setIsCreating(false);
    }
  };

  const busy = isLoading || isCreating;

  return (
    <div className="min-h-screen bg-[#08080a] flex items-center justify-center p-4 text-right selection:bg-neutral-800 selection:text-white">
      <div className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-[#0f0f13] border border-neutral-800 shadow-2xl space-y-6">
        <div className="text-center flex flex-col items-center justify-center space-y-3 pb-4 border-b border-neutral-800/80">
          <OutfitZoneLogo variant="stacked" className="text-white" />
          <div className="space-y-1 mt-2">
            <h1 className="text-base sm:text-lg font-bold text-neutral-200">
              Outfit Zone Admin Dashboard
            </h1>
            <p className="text-xs text-neutral-400">
              {mode === 'login'
                ? 'لوحة التحكم المركزية لإدارة الموديلات والمخزون ومحتوى المتجر'
                : 'إنشاء حساب أدمن جديد باستخدام كود دعوة خاص'}
            </p>
          </div>
        </div>

        {(authError || formError) && (
          <div className="p-3.5 rounded-xl bg-red-950/70 border border-red-800/80 flex items-start gap-2.5 text-xs text-red-200 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            <span>{formError || authError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              البريد الإلكتروني
            </label>
            <div className="relative">
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
                disabled={busy}
                className="w-full px-3.5 py-2.5 pl-10 rounded-xl bg-neutral-900 border border-neutral-800 text-white placeholder-neutral-500 text-sm focus:outline-none focus:border-white transition-colors disabled:opacity-50"
              />
              <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              كلمة المرور {mode === 'signup' && '(10 أحرف على الأقل)'}
            </label>
            <div className="relative">
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 10 : undefined}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••"
                dir="ltr"
                disabled={busy}
                className="w-full px-3.5 py-2.5 pl-10 rounded-xl bg-neutral-900 border border-neutral-800 text-white placeholder-neutral-500 text-sm focus:outline-none focus:border-white transition-colors disabled:opacity-50"
              />
              <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                كود الدعوة (ADMIN_BOOTSTRAP_SECRET)
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  autoComplete="off"
                  value={inviteSecret}
                  onChange={(e) => setInviteSecret(e.target.value)}
                  placeholder="أدخل كود الدعوة"
                  dir="ltr"
                  disabled={busy}
                  className="w-full px-3.5 py-2.5 pl-10 rounded-xl bg-neutral-900 border border-neutral-800 text-white placeholder-neutral-500 text-sm focus:outline-none focus:border-white transition-colors disabled:opacity-50"
                />
                <KeyRound className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">
                هذا الكود مطلوب لإنشاء حساب أدمن، ولا يمنح الصلاحية إلا بعد التحقق منه على السيرفر.
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 px-4 rounded-xl bg-white hover:bg-neutral-200 text-black font-extrabold text-sm transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            {busy
              ? (mode === 'signup' ? 'جاري إنشاء الحساب...' : 'جاري التحقق...')
              : (mode === 'signup' ? 'إنشاء حساب أدمن' : 'تسجيل الدخول')}
          </button>
        </form>

        <div className="text-center space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setFormError(null);
            }}
            className="text-xs text-neutral-300 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {mode === 'login' ? 'إنشاء حساب أدمن بكود دعوة' : 'لديك حساب؟ تسجيل الدخول'}
          </button>
        </div>

        {onBackToStore && (
          <div className="pt-4 border-t border-neutral-800/80 text-center">
            <button
              type="button"
              onClick={onBackToStore}
              className="text-xs text-neutral-400 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>العودة لمتجر Outfit Zone</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminLoginPage;
