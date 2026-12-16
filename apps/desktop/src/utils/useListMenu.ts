import { useEffect, useRef, useState } from 'react';

export function useListMenu() {
  const [menu, setMenu] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setMenu(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      root.current?.querySelector<HTMLButtonElement>('button[aria-expanded=true]')?.focus();
      setMenu(null);
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);
  return { menu, setMenu, root };
}
