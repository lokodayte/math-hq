import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Content } from '../data/content.ts';
import { deleteDatabase } from '../storage/db.ts';
import { AppStore, LOCAL_ACCOUNT } from '../storage/store.ts';
import { CloudError, cloudConfigured, rpc, supabase, type Me } from './client.ts';
import { SyncEngine } from './sync.ts';

/** `expired`: the server no longer accepts this sign-in, but the learner can keep studying on this device until signing in again. */
export type AccountStatus = 'loading' | 'signed-out' | 'mfa' | 'recovery' | 'ready' | 'expired' | 'no-profile';
export interface Account {
  status: AccountStatus; mode: 'local' | 'cloud'; userId: string | null; email: string; me: Me | null; store: AppStore | null; sync: SyncEngine | null;
  signIn(email: string, password: string): Promise<string | null>; useWithoutAccount(): void; openSignIn(): void; cancelSignIn(): void; signOut(scope?: 'local' | 'global'): Promise<void>;
  requestReset(email: string): Promise<string | null>; setPassword(password: string): Promise<string | null>; verifyMfa(code: string): Promise<string | null>; refreshMe(): Promise<void>;
}
const Ctx = createContext<Account | null>(null);
export const useAccount = () => { const a = useContext(Ctx); if (!a) throw new Error('AccountProvider missing'); return a; };

/** Remembers which account's offline copy to open. It contains no credentials or learning records. */
const KEY = 'math-hq-account';
type Remembered = { userId: string; role: Me['role']; me: Me } | 'local' | null;
const remembered = (): Remembered => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered; } catch { return null; } };
const remember = (r: Remembered) => (r ? localStorage.setItem(KEY, JSON.stringify(r)) : localStorage.removeItem(KEY));
const reason = (e: { code?: string; message: string; status?: number } | null) => (e ? (e.code || (e.status === 0 || /fetch|network/i.test(e.message) ? 'network' : 'unknown')) : null);

/** The learner's pages as a mentor sees them: the mentor's own sign-in, but no learner database and nothing to synchronize. */
export function AccountAs({ me, children }: { me: Me; children: ReactNode }) {
  const a = useAccount(), value = useMemo<Account>(() => ({ ...a, me, mode: 'cloud', store: null, sync: null }), [a, me]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function AccountProvider({ content, children }: { content: Content; children: ReactNode }) {
  const [state, setState] = useState<Pick<Account, 'status' | 'mode' | 'userId' | 'email' | 'me' | 'store' | 'sync'>>({ status: 'loading', mode: cloudConfigured ? 'cloud' : 'local', userId: null, email: '', me: null, store: null, sync: null });
  const current = useRef(state);
  current.current = state;
  const opening = useRef(0);
  const leaving = useRef(false);
  /** Set while a password-reset link is being completed; the second factor, if enabled, is asked for first. */
  const recovering = useRef(false);

  const close = useCallback(() => { current.current.sync?.stop(); current.current.store?.close(); }, []);
  const openLocal = useCallback(async () => {
    const n = ++opening.current;
    const store = await AppStore.open(LOCAL_ACCOUNT, content);
    if (n !== opening.current) { store.close(); return; }
    close();
    setState({ status: 'ready', mode: 'local', userId: null, email: '', me: null, store, sync: null });
  }, [close, content]);

  const openCloud = useCallback(async (userId: string, email: string) => {
    const n = ++opening.current;
    let me: Me | null = null, status: AccountStatus = 'ready';
    try { me = await rpc<Me | null>('me'); }
    catch (e) {
      const r = remembered();
      if (r && r !== 'local' && r.userId === userId) { me = r.me; status = e instanceof CloudError && e.offline ? 'ready' : 'expired'; }
      else if (n === opening.current) { setState((s) => ({ ...s, status: 'signed-out' })); return; } else return;
    }
    if (n !== opening.current) return;
    if (!me) { setState((s) => ({ ...s, status: 'no-profile', userId, email })); return; }
    if (supabase && status === 'ready' && navigator.onLine) {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') { setState((s) => ({ ...s, status: 'mfa', userId, email })); return; }
    }
    remember({ userId, role: me.role, me });
    if (current.current.userId === userId && current.current.status === 'ready' && current.current.me) { setState((s) => ({ ...s, me })); return; }
    // A mentor account has no learning database; the learner's own copy is opened only for that learner.
    const store = me.role === 'student' ? await AppStore.open(userId, content) : null;
    if (n !== opening.current) { store?.close(); return; }
    const sync = store ? new SyncEngine(store, userId) : null;
    close();
    if (sync) { sync.onMe = (next) => { remember({ userId, role: next.role, me: next }); setState((s) => (s.userId === userId ? { ...s, me: next, status: s.status === 'expired' ? 'ready' : s.status } : s)); }; sync.start(); }
    setState({ status, mode: 'cloud', userId, email, me, store, sync });
  }, [close, content]);

  useEffect(() => {
    if (!supabase) { void openLocal(); return; }
    const recover = async (session: Session) => {
      recovering.current = true;
      const { data } = await supabase!.auth.mfa.getAuthenticatorAssuranceLevel();
      setState((s) => ({ ...s, status: data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2' ? 'mfa' : 'recovery', userId: session.user.id, email: session.user.email ?? '' }));
    };
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Supabase forbids awaiting its own calls inside this callback, so work is deferred.
      setTimeout(() => {
        if (event === 'PASSWORD_RECOVERY' && session) { void recover(session); return; }
        if (event === 'INITIAL_SESSION') {
          const r = remembered();
          // The link may already have been exchanged before this listener existed; a used-up code stays in the address and is not a reset.
          const query = new URLSearchParams(location.search);
          if (session && query.has('reset') && !query.has('code')) { void recover(session); return; }
          if (session) void openCloud(session.user.id, session.user.email ?? '');
          else if (r === 'local') void openLocal();
          else if (r) void openCloud(r.userId, '');
          else setState((s) => ({ ...s, status: 'signed-out' }));
        } else if ((event === 'SIGNED_IN' || event === 'MFA_CHALLENGE_VERIFIED') && session && !recovering.current && !leaving.current) {
          if (current.current.userId !== session.user.id || current.current.status !== 'ready') void openCloud(session.user.id, session.user.email ?? '');
        } else if (event === 'SIGNED_OUT' && !leaving.current && current.current.userId) setState((s) => ({ ...s, status: 'expired' }));
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [openCloud, openLocal]);

  const actions = useMemo(() => ({
    async signIn(email: string, password: string) { const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password }); return reason(error); },
    useWithoutAccount() { remember('local'); void openLocal(); },
    openSignIn() { close(); setState((s) => ({ ...s, status: 'signed-out', store: null, sync: null, userId: null, me: null })); },
    cancelSignIn() { const r = remembered(); if (r === 'local' || !supabase) void openLocal(); },
    async signOut(scope: 'local' | 'global' = 'local') {
      leaving.current = true;
      const { store, sync, userId } = current.current;
      sync?.stop();
      if (supabase) await supabase.auth.signOut({ scope }).catch(() => {});
      // Private records of this account are removed from the device together with its sign-in.
      if (store) await store.destroy(); else if (userId) await deleteDatabase(userId);
      remember(null);
      setState({ status: 'signed-out', mode: 'cloud', userId: null, email: '', me: null, store: null, sync: null });
      leaving.current = false;
    },
    async requestReset(email: string) { const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}${location.pathname}?reset=1` }); return reason(error); },
    async setPassword(password: string) {
      const { data, error } = await supabase!.auth.updateUser({ password });
      if (!error && current.current.status === 'recovery') { recovering.current = false; history.replaceState(null, '', location.pathname + location.hash); setState((s) => ({ ...s, status: 'loading' })); void openCloud(data.user.id, data.user.email ?? ''); }
      return reason(error);
    },
    async verifyMfa(code: string) {
      const { data, error } = await supabase!.auth.mfa.listFactors();
      const factor = data?.totp[0];
      if (error || !factor) return reason(error) ?? 'unknown';
      const r = await supabase!.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
      if (!r.error && recovering.current) setState((s) => ({ ...s, status: 'recovery' }));
      else if (!r.error) { const { data: s } = await supabase!.auth.getSession(); if (s.session) void openCloud(s.session.user.id, s.session.user.email ?? ''); }
      return reason(r.error);
    },
    async refreshMe() { const me = await rpc<Me>('me'); setState((s) => ({ ...s, me })); },
  }), [close, openCloud, openLocal]);

  const value = useMemo<Account>(() => ({ ...state, ...actions }), [state, actions]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
