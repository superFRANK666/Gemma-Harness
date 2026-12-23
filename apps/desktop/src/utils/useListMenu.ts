import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKey } from 'react';

export function useListMenu() {
  const [menu, setMenu] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (menu) root.current?.querySelector('[role=menu]')?.scrollIntoView({ block: 'nearest' });
  }, [menu]);

  function navigate(event: ReactKey<HTMLDivElement>, id: string) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const { key, currentTarget, target } = event;
    const trigger = target instanceof HTMLButtonElement && target.hasAttribute('aria-expanded');
    if (!trigger && (menu !== id || !(target instanceof Element && target.closest('[data-menu]')))) return;
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && (trigger || (key !== 'Home' && key !== 'End'))) return;
    event.preventDefault();
    if (menu !== id) setMenu(id);
    requestAnimationFrame(() => {
      const items = [...currentTarget.querySelectorAll<HTMLButtonElement>('[data-menu] button:enabled')];
      if (!items.length) return;
      const current = items.findIndex(item => item === document.activeElement);
      if (key === 'Home') items[0].focus();
      else if (key === 'End') items[items.length - 1].focus();
      else if (key === 'ArrowDown') items[(current + 1) % items.length].focus();
      else items[current < 1 ? items.length - 1 : current - 1].focus();
    });
  }

  useEffect(() => {
    if (!menu) return;
    function outside(e: Event) {
      const active = root.current?.querySelector('button[aria-expanded=true]')?.parentElement;
      if (!active?.contains(e.target as Node)) setMenu(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return;
      e.preventDefault();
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
  return { menu, setMenu, root, navigate };
}
