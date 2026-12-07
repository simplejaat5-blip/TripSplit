import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { backend } from "../services/store";

const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

/** Boots the backend (anonymous auth on Supabase) and holds "who am I". */
export function SessionProvider({ children }) {
  const [state, setState] = useState({ status: "loading", userId: null, name: "", error: "" });

  const boot = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading", error: "" }));
    try {
      const { userId, name } = await backend.init();
      setState({ status: "ready", userId, name, error: "" });
    } catch (e) {
      setState({ status: "error", userId: null, name: "", error: e.message });
    }
  }, []);
  useEffect(() => { boot(); }, [boot]);

  const setName = useCallback((name) => {
    backend.setName(name);
    setState((s) => ({ ...s, name: name.trim() }));
  }, []);

  const value = useMemo(() => ({ ...state, backend, setName, retry: boot }), [state, setName, boot]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
