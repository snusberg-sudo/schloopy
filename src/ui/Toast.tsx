import { useToast } from "./toastStore";
import "./Toast.css";

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M3.5 3.5 10.5 10.5M10.5 3.5 3.5 10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Floating bottom-center stack of dismissible status and error toasts. */
export function ToastContainer() {
  const toasts = useToast((s) => s.toasts);
  const dismiss = useToast((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-region" data-testid="toast-region">
      {toasts.map((toast) => {
        const isError = toast.tone === "error";
        return (
          <div
            key={toast.id}
            className="toast"
            data-tone={toast.tone}
            role={isError ? "alert" : "status"}
            aria-live={isError ? "assertive" : "polite"}
          >
            <div className="toast__body">
              <p className="toast__message">{toast.message}</p>
              {toast.details && toast.details.length > 0 ? (
                <ul className="toast__details">
                  {toast.details.map((line, index) => (
                    <li key={`${toast.id}-${index}`}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {toast.action ? (
                <div className="toast__actions">
                  <button
                    type="button"
                    className="toast__action"
                    onClick={() => {
                      toast.action?.onClick();
                      dismiss(toast.id);
                    }}
                  >
                    {toast.action.label}
                  </button>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="toast__dismiss"
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
            >
              <CloseIcon />
            </button>
          </div>
        );
      })}
    </div>
  );
}
