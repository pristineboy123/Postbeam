"use client";

/**
 * Toasts.tsx — small pop-up confirmations ("Post scheduled ✓").
 *
 * Any page can call useToasts().toast("Saved") and a little
 * card slides in at the bottom. Toasts disappear by themselves.
 */

import { createContext, useCallback, useContext, useState } from "react";

type ToastKind = "success" | "info" | "error";
interface ToastItem { id: number; kind: ToastKind; message: string }

const ToastContext = createContext<{ toast: (message: string, kind?: ToastKind) => void }>({
  toast: () => {},
});

export function useToasts() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, kind: ToastKind = "success") => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 3800);
  }, []);

  const styles: Record<ToastKind, string> = {
    success: "border-emerald-400/40",
    info: "border-violet-400/40",
    error: "border-red-400/50",
  };
  const icons: Record<ToastKind, string> = { success: "✓", info: "ℹ", error: "!" };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-24 left-1/2 z-[90] flex w-full max-w-sm -translate-x-1/2 flex-col items-center gap-2 px-4 sm:left-auto sm:right-6 sm:translate-x-0 sm:items-end">
        {items.map((item) => (
          <div key={item.id} className={`pointer-events-auto flex items-center gap-2 rounded-xl border bg-white px-4 py-3 text-sm font-medium text-zinc-900 shadow-xl dark:bg-zinc-900 dark:text-white ${styles[item.kind]}`}>
            <span aria-hidden>{icons[item.kind]}</span>
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
