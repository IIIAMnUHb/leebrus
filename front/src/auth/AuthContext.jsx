import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, onUnauthorized } from "../api/client.js";
import { storage } from "../lib/storage.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (storage.getToken() ? storage.getUser() || {} : null));
  const navigate = useNavigate();

  useEffect(
    () =>
      onUnauthorized(() => {
        setUser(null);
        const here = window.location.pathname + window.location.search;
        navigate(`/login?next=${encodeURIComponent(here)}&expired=1`, { replace: true });
      }),
    [navigate]
  );

  const login = useCallback(async (loginName, password) => {
    const res = await api.login(loginName, password);
    storage.setSession(res.token, res.user);
    setUser(res.user);
    return res;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* the session is cleared locally anyway */
    }
    storage.clearSession();
    setUser(null);
    navigate("/login", { replace: true });
  }, [navigate]);

  const value = useMemo(() => ({ user, isAuthed: Boolean(user), login, logout }), [user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
