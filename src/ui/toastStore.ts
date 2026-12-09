import { create } from "zustand";
import { newId } from "../core/model";

export type ToastTone = "info" | "warning" | "error";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastItem = {
  id: string;
  tone: ToastTone;
  message: string;
  details?: string[];
  action?: ToastAction;
};

export type PushToastInput = {
  tone: ToastTone;
  message: string;
  details?: string[];
  action?: ToastAction;
  /** Auto-dismiss delay in ms. Defaults to 5000ms for info; warnings and errors stay until dismissed. */
  durationMs?: number;
};

type ToastState = {
  toasts: ToastItem[];
  push(input: PushToastInput): string;
  dismiss(id: string): void;
  clear(): void;
};

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(id: string): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

export const useToast = create<ToastState>()((set) => ({
  toasts: [],

  push({ tone, message, details, action, durationMs }) {
    const id = newId();
    const item: ToastItem = {
      id,
      tone,
      message,
      ...(details && details.length > 0 ? { details } : {}),
      ...(action ? { action } : {}),
    };
    set((s) => ({ toasts: [...s.toasts, item] }));

    const delay = durationMs ?? (tone === "info" ? 5000 : 0);
    if (delay > 0) {
      const timer = setTimeout(() => {
        timers.delete(id);
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, delay);
      timers.set(id, timer);
    }

    return id;
  },

  dismiss(id) {
    clearTimer(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  clear() {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    set({ toasts: [] });
  },
}));
