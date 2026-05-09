import { createContext, useContext, useState, ReactNode, useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Center, Loader } from "@mantine/core";
import * as api from "./api";

// Re-export so callers don't need to import api.ts separately.
export type AuthUser = api.AuthUser;

interface AuthState {
  user: AuthUser | null;
  /** True only during the initial /api/auth/me boot check. */
  loading: boolean;
  login: (usernameOrEmail: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string, nickname?: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Re-fetch the current user (e.g. after a nickname update). */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  // On mount: ask the server whether there's an active session.
  useEffect(() => {
    api
      .authMe()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (usernameOrEmail: string, password: string) => {
    await api.authLogin(usernameOrEmail, password);
    setUser(await api.authMe());
  };

  const register = async (email: string, username: string, password: string, nickname?: string) => {
    await api.authRegister(email, username, password, nickname);
    setUser(await api.authMe());
  };

  const logout = async () => {
    await api.authLogout();
    setUser(null);
  };

  const refreshUser = async () => {
    const data = await api.authMe();
    setUser(data);
  };

  // Block rendering until we know whether the user is logged in.
  if (loading) {
    return (
      <Center style={{ minHeight: "100vh" }}>
        <Loader color="indigo" />
      </Center>
    );
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/auth?next=${next}`} replace />;
  }
  return <>{children}</>;
}
