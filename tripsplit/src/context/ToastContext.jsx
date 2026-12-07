import React, { createContext, useCallback, useContext, useRef, useState } from "react";

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);
  const toast = useCallback((message, type = "ok") => {
    const id = nextId.current++;
    setItems((xs) => [...xs.slice(-2), { id, message, type }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), type === "error" ? 6000 : 2800);
  }, []);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.message}</div>)}
      </div>
    </ToastContext.Provider>
  );
}
