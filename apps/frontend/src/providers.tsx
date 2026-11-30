'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { registerUnauthorizedHandler } from '@/services/http';
import { makeQueryClient } from '@/lib/query-client';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast debe utilizarse dentro de Providers');
  }
  return ctx;
}

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const toneClasses =
          toast.tone === 'success'
            ? 'border-cocoa-200 bg-white text-cocoa-900 shadow-warm-lg'
            : toast.tone === 'error'
              ? 'border-[#E7C2BB] bg-[#FDF3F1] text-[#7D2417] shadow-warm-lg'
              : 'border-cream-300 bg-white text-cocoa-900 shadow-warm-lg';

        return (
          <div
            key={toast.id}
            role="status"
            className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-md ${toneClasses}`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-xs font-medium opacity-70 hover:opacity-100"
              aria-label="Cerrar aviso"
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => makeQueryClient());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const router = useRouter();
  const pathname = usePathname();

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      queryClient.clear();
      if (pathname !== '/login' && pathname !== '/registro') {
        router.replace('/login');
        router.refresh();
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, [pathname, queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      <ToastContext.Provider value={{ notify }}>
        {children}
        <ToastViewport toasts={toasts} onDismiss={dismiss} />
      </ToastContext.Provider>
    </QueryClientProvider>
  );
}

