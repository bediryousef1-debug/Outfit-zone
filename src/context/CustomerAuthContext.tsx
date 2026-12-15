import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type CustomerProfile = {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  status: 'active' | 'banned';
};

type CustomerAuthValue = {
  loading: boolean;
  userId: string | null;
  email: string | null;
  profile: CustomerProfile | null;
  banned: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string, phone: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  completePasswordReset: (password: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const CustomerAuthContext = createContext<CustomerAuthValue | undefined>(undefined);

export const CustomerAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);

  const loadProfile = useCallback(async (id: string, userEmail: string | null) => {
    if (!supabase) return;
    let { data } = await supabase
      .from('profiles')
      .select('id, email, full_name, phone, status')
      .eq('id', id)
      .maybeSingle();

    if (!data) {
      // First sign-in after the migration: create the row from the auth metadata.
      const { data: { user } } = await supabase.auth.getUser();
      const metadata = user?.user_metadata || {};
      const { data: inserted } = await supabase
        .from('profiles')
        .insert({
          id,
          email: userEmail || '',
          full_name: String(metadata.full_name || ''),
          phone: String(metadata.phone || ''),
        })
        .select('id, email, full_name, phone, status')
        .maybeSingle();
      data = inserted || null;
    }
    setProfile(
      data
        ? {
            id: data.id,
            email: data.email || userEmail || '',
            full_name: data.full_name || '',
            phone: data.phone || '',
            status: data.status === 'banned' ? 'banned' : 'active',
          }
        : { id, email: userEmail || '', full_name: '', phone: '', status: 'active' }
    );
  }, []);

  const applySession = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      setUserId(null); setEmail(null); setProfile(null); setLoading(false); return;
    }
    await loadProfile(session.user.id, session.user.email ?? null);
    setUserId(session.user.id);
    setEmail(session.user.email ?? null);
    setLoading(false);
  }, [loadProfile]);

  useEffect(() => {
    void applySession();
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => { void applySession(); });
    return () => subscription.unsubscribe();
  }, [applySession]);

  const signIn = useCallback(async (emailInput: string, password: string) => {
    if (!supabase) throw new Error('اتصال الحسابات غير متاح حاليًا.');
    const { data, error } = await supabase.auth.signInWithPassword({ email: emailInput.trim(), password });
    if (error) throw new Error(error.message.includes('Invalid login') ? 'البريد أو كلمة المرور غير صحيحة.' : error.message);
    if (data.user) {
      const { data: profileRow } = await supabase.from('profiles').select('status').eq('id', data.user.id).maybeSingle();
      if (profileRow?.status === 'banned') {
        await supabase.auth.signOut();
        throw new Error('هذا الحساب موقوف. تواصل مع خدمة العملاء.');
      }
    }
    await applySession();
  }, [applySession]);

  const signUp = useCallback(async (emailInput: string, password: string, fullName: string, phone: string) => {
    if (!supabase) throw new Error('اتصال الحسابات غير متاح حاليًا.');
    const { data, error } = await supabase.auth.signUp({
      email: emailInput.trim(),
      password,
      options: { data: { full_name: fullName.trim(), phone: phone.trim() } },
    });
    if (error) throw new Error(error.message);
    await applySession();
    return { needsConfirmation: Boolean(data.user && !data.session) };
  }, [applySession]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUserId(null); setEmail(null); setProfile(null);
  }, []);

  const requestPasswordReset = useCallback(async (emailInput: string) => {
    if (!supabase) throw new Error('اتصال الحسابات غير متاح حاليًا.');
    const redirectTo = `${window.location.origin}/account/reset`;
    const { error } = await supabase.auth.resetPasswordForEmail(emailInput.trim(), { redirectTo });
    if (error) throw new Error(error.message);
  }, []);

  const completePasswordReset = useCallback(async (password: string) => {
    if (!supabase) throw new Error('اتصال الحسابات غير متاح حاليًا.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new Error(error.message);
    await applySession();
  }, [applySession]);

  const refreshProfile = useCallback(async () => {
    if (userId) await loadProfile(userId, email);
  }, [userId, email, loadProfile]);

  return (
    <CustomerAuthContext.Provider
      value={{
        loading,
        userId,
        email,
        profile,
        banned: profile?.status === 'banned',
        signIn,
        signUp,
        signOut,
        requestPasswordReset,
        completePasswordReset,
        refreshProfile,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
};

export function useCustomerAuth(): CustomerAuthValue {
  const context = useContext(CustomerAuthContext);
  if (!context) throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  return context;
}
