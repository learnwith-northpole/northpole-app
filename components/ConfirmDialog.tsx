"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./ui";

interface Options {
  title: string;
  body?: string;
  confirmLabel?: string;
  /** Destructive actions get the error color on the confirm button. */
  danger?: boolean;
}

/**
 * In-app replacement for window.confirm(). Usage:
 *   const [confirm, dialog] = useConfirm();
 *   if (!(await confirm({ title: "Delete this thread?", danger: true }))) return;
 *   …and render {dialog} somewhere in the component.
 */
export function useConfirm() {
  const [state, setState] = useState<(Options & { resolve: (ok: boolean) => void }) | null>(null);

  const confirm = useCallback(
    (opts: Options) => new Promise<boolean>((resolve) => setState({ ...opts, resolve })),
    [],
  );

  const close = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };

  const dialog = state ? <ConfirmDialog {...state} onClose={close} /> : null;
  return [confirm, dialog] as const;
}

function ConfirmDialog({ title, body, confirmLabel = "Confirm", danger, onClose }: Options & { onClose: (ok: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Destructive dialogs focus Cancel, so a stray Enter doesn't delete anything.
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/25 px-4" onMouseDown={() => onClose(false)}>
      <div
        role="alertdialog"
        aria-modal
        aria-labelledby="confirm-title"
        aria-describedby={body ? "confirm-body" : undefined}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-[8px] border border-line bg-surface p-6"
      >
        <h2 id="confirm-title" className="font-serif text-[20px] font-semibold leading-snug">
          {title}
        </h2>
        {body && (
          <p id="confirm-body" className="mt-2 text-[14px] leading-relaxed text-muted">
            {body}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button ref={cancelRef} variant="ghost" size="sm" onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => onClose(true)}
            className={danger ? "!border-error !bg-error hover:!bg-[#8f3e37]" : ""}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
