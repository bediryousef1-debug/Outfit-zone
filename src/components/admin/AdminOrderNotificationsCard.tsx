import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, BellRing, Loader2, Monitor, AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

/**
 * "Order notifications on this computer" — turns the browser's own desktop
 * notifications on for the signed-in admin, so a new order pops up as a Windows
 * toast even when no tab of the store is open (as long as the browser runs).
 */

type PermissionState = 'checking' | 'unsupported' | 'off' | 'on' | 'denied';

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output.buffer as ArrayBuffer;
}

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const {
      data: { session },
    } = (await supabase?.auth.getSession()) || { data: { session: null } };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
  } catch {
    /* the request will be rejected and the card will say so */
  }
  return headers;
}

export const AdminOrderNotificationsCard: React.FC = () => {
  const [state, setState] = useState<PermissionState>('checking');
  const [devices, setDevices] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const refresh = useCallback(async () => {
    if (!supported) {
      setState('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      setState('denied');
    }

    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = registration ? await registration.pushManager.getSubscription() : null;

      const response = await fetch('/api/admin/push/status', { headers: await authHeaders() });
      if (response.ok) {
        const data = await response.json();
        setDevices(Number(data.devices) || 0);
      }

      if (Notification.permission === 'denied') {
        setState('denied');
        return;
      }
      setState(subscription ? 'on' : 'off');
    } catch {
      setState(subscriptionFallback());
    }
  }, [supported]);

  // When the status call fails we still know the local truth: a subscription on
  // this browser exists or it does not.
  function subscriptionFallback(): PermissionState {
    return Notification.permission === 'denied' ? 'denied' : 'off';
  }

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enable = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const statusResponse = await fetch('/api/admin/push/status', { headers: await authHeaders() });
      const statusData = await statusResponse.json().catch(() => ({}));
      if (!statusResponse.ok || !statusData.publicKey) {
        throw new Error(statusData.error || 'تعذر تجهيز الإشعارات. حاول تاني.');
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        throw new Error('المتصفح مش سامح بالإشعارات.');
      }

      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(statusData.publicKey),
        }));

      const saveResponse = await fetch('/api/admin/push/subscribe', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });

      if (!saveResponse.ok) {
        const saveData = await saveResponse.json().catch(() => ({}));
        throw new Error(saveData.error || 'تعذر حفظ الجهاز على السيرفر.');
      }

      const saved = await saveResponse.json().catch(() => ({}));
      setDevices(Number(saved.devices) || 1);
      setState('on');
      setMessage('الإشعارات اتفعّلت على الجهاز ده. جرّب زر التجربة تحت.');
    } catch (err: any) {
      setError(err?.message || 'تعذر تفعيل الإشعارات.');
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = registration ? await registration.pushManager.getSubscription() : null;

      if (subscription) {
        await fetch('/api/admin/push/unsubscribe', {
          method: 'POST',
          headers: await authHeaders(),
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }

      setState('off');
      setMessage('الإشعارات اتقفلت على الجهاز ده. تليجرام لسه بيوصلك.');
      await refresh();
    } catch (err: any) {
      setError(err?.message || 'تعذر إيقاف الإشعارات.');
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/admin/push/test', {
        method: 'POST',
        headers: await authHeaders(),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'التجربة فشلت.');
      }
      setMessage('الإشعار التجريبي اتبعت. لو مظهرش، شوف إعدادات إشعارات ويندوز.');
    } catch (err: any) {
      setError(err?.message || 'التجربة فشلت.');
    } finally {
      setBusy(false);
    }
  };

  const isOn = state === 'on';

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-[#121216] border border-neutral-800 space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-800/80 pb-2">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Monitor className="w-4 h-4 text-neutral-400" />
          إشعارات الطلبات على الكمبيوتر
        </h2>
        <span
          className={`text-[11px] font-bold px-2 py-1 rounded-lg border ${
            isOn
              ? 'bg-emerald-950/40 border-emerald-900/70 text-emerald-300'
              : 'bg-neutral-900 border-neutral-800 text-neutral-400'
          }`}
        >
          {state === 'checking'
            ? 'جارٍ الفحص…'
            : isOn
              ? 'مفعّل على الجهاز ده'
              : state === 'unsupported'
                ? 'المتصفح مش بيدعم'
                : state === 'denied'
                  ? 'مرفوض من المتصفح'
                  : 'مقفول'}
        </span>
      </div>

      <p className="text-xs text-neutral-400 leading-relaxed">
        لما ييجي طلب جديد، إشعار يظهر على شاشة الويندوز من المتصفح نفسه — حتى لو مفيش تاب مفتوح
        للمتجر، بشرط إن المتصفح شغال. ده زيادة على تليجرام، مش بدال منه.
      </p>

      {state === 'unsupported' && (
        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-900/70 text-[11px] text-amber-200 leading-relaxed">
          المتصفح ده مش بيدعم إشعارات الديسكتوب. افتح لوحة التحكم من Chrome أو Edge على الويندوز.
        </div>
      )}

      {state === 'denied' && (
        <div className="p-3 rounded-xl bg-red-950/50 border border-red-900/70 text-[11px] text-red-200 leading-relaxed">
          المتصفح رافض الإشعارات للموقع ده. اضغط على أيقونة القفل جنب العنوان ← الإشعارات ←
          السماح، وبعدين أعد تحميل الصفحة.
        </div>
      )}

      {message && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-900/70 text-[11px] text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-950/50 border border-red-900/70 text-[11px] text-red-200 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isOn ? (
          <button
            type="button"
            onClick={enable}
            disabled={busy || state === 'unsupported' || state === 'checking'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-black text-xs font-bold hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
            فعّل الإشعارات على الجهاز ده
          </button>
        ) : (
          <button
            type="button"
            onClick={disable}
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 text-xs font-bold hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellOff className="w-4 h-4" />}
            إيقاف على الجهاز ده
          </button>
        )}

        <button
          type="button"
          onClick={sendTest}
          disabled={busy || state === 'unsupported'}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 text-xs font-bold hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
        >
          <Bell className="w-4 h-4" />
          إشعار تجريبي
        </button>

        <span className="text-[11px] text-neutral-500">
          أجهزة مفعّلة: {devices}
        </span>
      </div>
    </div>
  );
};

export default AdminOrderNotificationsCard;
