import React, { useEffect, useRef, useState } from "react";
import { ToastState } from "../types/app";

interface ToastProps {
  toast: ToastState | null;
  onRestore?: (path: string) => void;
  onClose?: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onRestore, onClose }) => {
  const [fading, setFading] = useState(false);
  const [paused, setPaused] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setFading(false);
    setPaused(false);
  }, [toast?.id]);

  useEffect(() => {
    if (!toast || paused) return;
    setFading(false);
    const actionable = Boolean(toast.actionLabel || toast.actions?.length || toast.restorePath || toast.onMessageClick);
    const isError = toast.type === "error";
    const fadeDelay = actionable || isError ? 7000 : 3000;
    const closeDelay = actionable || isError ? 8000 : 4000;
    const fadeTimer = window.setTimeout(() => setFading(true), fadeDelay);
    const closeTimer = window.setTimeout(() => onCloseRef.current?.(), closeDelay);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(closeTimer);
    };
  }, [toast?.id, toast?.type, paused]);

  if (!toast) return null;

  return (
    <div
      className={`toast toast-${toast.type}${fading ? " is-fading" : ""}`}
      role={toast.type === "error" ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <span
        className="toast-message"
        role={toast.onMessageClick ? "button" : undefined}
        tabIndex={toast.onMessageClick ? 0 : undefined}
        title={toast.onMessageClick ? "クリックして保存フォルダーを開く" : undefined}
        onClick={toast.onMessageClick ? () => void toast.onMessageClick?.() : undefined}
        onKeyDown={toast.onMessageClick ? (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            void toast.onMessageClick?.();
          }
        } : undefined}
      >{toast.message}</span>
      {toast.restorePath && onRestore && (
        <button
          className="btn btn-restore"
          onClick={() => onRestore(toast.restorePath!)}
        >
          ↩ 元に戻す
        </button>
      )}
      {toast.actionLabel && toast.onAction && (
        <button className="btn btn-toast-action" onClick={() => void toast.onAction?.()}>
          {toast.actionLabel}
        </button>
      )}
      {toast.actions?.map((action) => <button
        key={action.label}
        className="btn btn-toast-action"
        onClick={() => void action.onAction()}
      >{action.label}</button>)}
      {onClose && (
        <button type="button" className="btn-close" aria-label="通知を閉じる" onClick={onClose}>
          ✕
        </button>
      )}
    </div>
  );
};
