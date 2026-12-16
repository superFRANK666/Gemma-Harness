import { useLayoutEffect, useRef, type ReactNode } from 'react';

export default function WorkbenchDialog({ label, className, children, onClose }: {
  label: string;
  className: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label} className={className}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onMouseDown={event => { if (event.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}
