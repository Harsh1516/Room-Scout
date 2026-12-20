import { useCallback, useEffect, useRef } from 'react';

/**
 * Coordinates a native top-layer <dialog> element with React state, including
 * `closedby="any"` light-dismiss fallback for browsers lacking native closedBy support.
 */
export function useModalDialog({
  enabled = true,
  isOpen = false,
  onClose,
  pauseOutsideDismiss = false,
}) {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const pauseDismissRef = useRef(pauseOutsideDismiss);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    pauseDismissRef.current = pauseOutsideDismiss;
  }, [pauseOutsideDismiss]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!enabled || !dialog) return undefined;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
    return undefined;
  }, [enabled, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!enabled || !dialog) return undefined;

    const handleNativeClose = () => {
      dialog.returnValue = '';
      onCloseRef.current?.();
    };
    dialog.addEventListener('close', handleNativeClose);

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onPointerDown = (e) => {
        if (pauseDismissRef.current) {
          pressedOutside = false;
          return;
        }
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e) => {
        if (pauseDismissRef.current) return;
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      return () => {
        dialog.removeEventListener('close', handleNativeClose);
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, [enabled]);

  const requestClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (enabled && dialog?.open) {
      dialog.close();
      return;
    }
    onCloseRef.current?.();
  }, [enabled]);

  return { dialogRef, requestClose };
}
