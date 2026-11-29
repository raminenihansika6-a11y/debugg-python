import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError, getToken, request, setToken, type AuthResponse, type User } from "./api";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(getToken() !== null); // only wait if there is a token to check

  // On page load, turn a stored token back into a user.
  useEffect(() => {
    if (!getToken()) return;
    request<User>("/auth/me")
      .then(setUser)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setToken(null); // expired or invalid
      })
      .finally(() => setLoading(false));
  }, []);

  async function finish(res: AuthResponse) {
    setToken(res.access_token);
    setUser(res.user);
  }

  const value: AuthState = {
    user,
    loading,
    login: async (email, password) => finish(await request<AuthResponse>("/auth/login", { body: { email, password } })),
    register: async (name, email, password) =>
      finish(await request<AuthResponse>("/auth/register", { body: { name, email, password } })),
    updateUser: setUser,
    logout: () => {
      setToken(null);
      setUser(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
