import type { ReactNode } from 'react';

export function Mark({ small = false }: { small?: boolean }) {
  return (
    <svg className={`brand-mark${small ? ' small' : ''}`} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path d="M5 13 18 8v43L5 56zM46 13l13-5v43l-13 5z" />
      <path d="m18 31 28-11v13L18 44z" opacity=".82" />
    </svg>
  );
}

export function IconButton({
  label,
  hint,
  onClick,
  children,
  active = false,
  disabled = false,
}: {
  label: string;
  hint?: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={hint ? label + ' · ' + hint : label}
      aria-label={label}
      className={`icon-button ${active ? 'active' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
