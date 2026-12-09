import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  authApi,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  storeTokens,
  USER_KEY,
} from "../services/api";
import { clearCachedUserData } from "../services/queryClient";
import type { Role, User } from "../services/api";

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    role: string;
    district?: string;
    upazila?: string;
    business_name?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx | null>(null);

/** Hard-clear KrishiBondhu active-thread pointers (v7.34). Logout and
 *  every login/register start with a fresh active chat: the previous
 *  thread must not remain open for a guest/next account, and even the
 *  same account relogging in must not auto-restore the pre-logout
 *  thread. Server conversation history is NOT deleted — it stays in
 *  the account's conversation list for manual reopen. */
export function clearAssistantActivePointers(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("fm_assistant_conv_")) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Storage blocked: in-memory state is still cleared by remount.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    if (!getAccessToken()) {
      setUser(null);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
      localStorage.setItem(USER_KEY, JSON.stringify(me));
    } catch {
      // Token invalid and refresh (if any) failed — the interceptor clears tokens.
      if (!getAccessToken()) setUser(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (getAccessToken()) await refreshUser();
      setLoading(false);
    })();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authApi.login(email, password);
    storeTokens(res.access_token, res.refresh_token);
    // ND-1 (SQA, 4 Dec): drop the previous user's cached queries before
    // the new role's pages mount — otherwise the first paint renders the
    // old role's rows (e.g. transporter Orders briefly showing the
    // buyer's orders) until the background refetch lands.
    clearCachedUserData();
    clearAssistantActivePointers();
    setUser(res.user);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    // D13 (SQA, 4 Dec): Login honours the redirect-back `from` only
    // when the account signing in is the same one that was logged in
    // before — a role switch must land on the new role's dashboard,
    // not the previous role's page. Deliberately NOT cleared on logout:
    // a same-user re-login (e.g. after session expiry) may still
    // return to where they were.
    localStorage.setItem("fm_last_email", res.user.email);
    return res.user;
  }, []);

  const register = useCallback(async (data: Parameters<AuthCtx["register"]>[0]) => {
    const res = await authApi.register(data);
    storeTokens(res.access_token, res.refresh_token);
    // ND-1: same as login — a fresh account must never see cached rows
    // from whoever used this browser before.
    clearCachedUserData();
    clearAssistantActivePointers();
    setUser(res.user);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    const rt = getRefreshToken();
    // Hard clear FIRST (v7.34): even if the revoke call fails or hangs,
    // no chatbot messages, active-thread pointer, cached queries or
    // tokens may remain visible to the guest/next account.
    clearAssistantActivePointers();
    clearTokens();
    clearCachedUserData();
    setUser(null);
    try {
      localStorage.removeItem(USER_KEY);
    } catch {
      // ignore
    }
    if (rt) {
      try {
        await authApi.logout(rt);
      } catch {
        // Local session is already gone; server revoke is best-effort.
      }
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refreshUser }),
    [user, loading, login, register, logout, refreshUser]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function roleHome(role: Role | string | undefined): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "transporter":
      // D13 (SQA, 4 Dec): the transporter dashboard IS /dashboard
      // (deliveries, vehicles and stats all live there) — /deliveries
      // is only the deliveries list, not the dashboard.
      return "/dashboard";
    default:
      return "/dashboard";
  }
}
