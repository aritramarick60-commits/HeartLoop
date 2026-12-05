import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  clearStoredTokens,
  getMe,
  getStoredTokens,
  loginApi,
  logoutApi,
  registerApi,
  RegisterRequest,
  setStoredTokens,
  UserSummary,
} from "../lib/api";

export interface AuthContextValue {
  user: UserSummary | null;
  accessToken: string | null;
  loading: boolean;
  login: (
    email: string,
    password: string,
    totpCode?: string
  ) => Promise<UserSummary>;
  register: (payload: RegisterRequest) => Promise<UserSummary>;
  verifyMfa: (
    email: string,
    password: string,
    totpCode: string
  ) => Promise<UserSummary>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  accessToken: null,
  loading: true,
  login: async () => {
    throw new Error("AuthProvider not mounted");
  },
  register: async () => {
    throw new Error("AuthProvider not mounted");
  },
  verifyMfa: async () => {
    throw new Error("AuthProvider not mounted");
  },
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const { access } = await getStoredTokens();
    if (!access) {
      setAccessToken(null);
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await getMe();
      const latest = await getStoredTokens();
      setAccessToken(latest.access);
      setUser(me);
    } catch {
      await clearStoredTokens();
      setAccessToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string, totpCode?: string) => {
      const res = await loginApi(email, password, totpCode);
      await setStoredTokens(res.tokens.access, res.tokens.refresh);
      setAccessToken(res.tokens.access);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const verifyMfa = useCallback(
    async (email: string, password: string, totpCode: string) => {
      return login(email, password, totpCode);
    },
    [login]
  );

  const register = useCallback(async (payload: RegisterRequest) => {
    const res = await registerApi(payload);
    await setStoredTokens(res.tokens.access, res.tokens.refresh);
    setAccessToken(res.tokens.access);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } catch {
      // Ignore network errors during logout cleanup
    } finally {
      await clearStoredTokens();
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        loading,
        login,
        register,
        verifyMfa,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

