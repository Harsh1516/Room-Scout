import { useLayoutEffect, useRef } from 'react';

const positions = {
  center: 'inset-0 m-auto',
  left: 'top-2.5 sm:top-5 left-2.5 sm:left-6 right-auto bottom-auto m-0',
  right: 'top-2.5 sm:top-5 right-2.5 sm:right-6 left-auto bottom-auto m-0',
};

// Mount only while open. Native dialogs handle stacking, focus and Escape
// without waiting for an animation, including when a second dialog opens.
export function InstantDialog({
  label, onDismiss, busy = false, position = 'center', className = '',
  backdrop = 'backdrop:bg-black/20 backdrop:backdrop-blur-[4px]', children,
}) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`instant-dialog fixed border-0 bg-transparent p-0 overflow-visible max-h-none text-inherit ${positions[position]} ${className} ${backdrop}`}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (!busy && event.target === event.currentTarget) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
