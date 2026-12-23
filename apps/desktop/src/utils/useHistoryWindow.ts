import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Activity } from '../types';
import { prefersReducedMotion } from '../appearance';
import { HISTORY_WINDOW } from './sessionEvents';

// A jump into an old conversation should mount one window, not the entire tail.
export function useHistoryWindow(activities: Activity[], chatKey: string) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const scrollTop = useRef(0);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const pending = useRef<string | 'latest' | null>(null);
  const [range, setRange] = useState<{ start: number; end?: number }>({ start: 0 });
  const [atBottom, setAtBottom] = useState(true);

  const latest = useCallback((count: number) => {
    pending.current = 'latest';
    follow.current = true;
    anchor.current = null;
    setAtBottom(true);
    setRange({ start: Math.max(0, count - HISTORY_WINDOW) });
  }, []);

  function jump(list: Activity[], target: Activity) {
    const index = list.indexOf(target);
    if (index < 0) return;
    const start = Math.max(0, Math.min(index - HISTORY_WINDOW / 2, list.length - HISTORY_WINDOW));
    const end = start + HISTORY_WINDOW;
    anchor.current = null;
    follow.current = false;
    pending.current = target.id;
    setAtBottom(false);
    setRange({ start, end: end < list.length ? end : undefined });
  }

  function earlier() {
    const viewport = scrollRef.current;
    if (viewport) anchor.current = { height: viewport.scrollHeight, top: viewport.scrollTop };
    follow.current = false;
    setAtBottom(false);
    setRange(prev => ({ ...prev, start: Math.max(0, prev.start - HISTORY_WINDOW) }));
  }

  function newer() {
    const end = (range.end ?? activities.length) + HISTORY_WINDOW;
    setRange({ start: range.start, end: end < activities.length ? end : undefined });
  }

  function handleScroll() {
    const viewport = scrollRef.current;
    if (!viewport || !activities.length) return;
    const nearBottom = !range.end && viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 64;
    if (nearBottom || viewport.scrollTop !== scrollTop.current) {
      follow.current = nearBottom;
      setAtBottom(nearBottom);
    }
    scrollTop.current = viewport.scrollTop;
  }

  useLayoutEffect(() => {
    const output = scrollRef.current;
    if (!output) return;
    const target = pending.current;
    pending.current = null;
    if (!activities.length) {
      // A welcome screen starts at its heading, even with a large type size.
      output.scrollTop = scrollTop.current = 0;
      follow.current = true;
      anchor.current = null;
      setAtBottom(true);
      return;
    }
    if (target) {
      if (target === 'latest') {
        output.scrollTop = output.scrollHeight;
      } else {
        const item = output.querySelector<HTMLElement>(`[data-activity-id="${CSS.escape(target)}"]`);
        if (item) {
          const group = item.closest<HTMLDetailsElement>('details.read-group');
          if (group) group.open = true;
          if (item instanceof HTMLDetailsElement) item.open = true;
          const focus = item instanceof HTMLDetailsElement ? item.querySelector('summary') ?? item : item;
          // A native dialog can restore its opener after React commits. Let
          // WebKit finish that focus change before focusing the destination.
          requestAnimationFrame(() => {
            if (focus.isConnected && !document.querySelector('dialog[open]')) {
              focus.focus({ preventScroll: true });
            }
          });
          focus.scrollIntoView({ block: focus.clientHeight > output.clientHeight ? 'start' : 'center' });
          if (!prefersReducedMotion()) {
            item.animate([{ backgroundColor: 'var(--accent-dark)' }, { backgroundColor: 'transparent' }], 1700);
          }
        }
      }
      scrollTop.current = output.scrollTop;
      if (!range.end && output.scrollHeight <= output.clientHeight) {
        follow.current = true;
        setAtBottom(true);
      }
      return;
    }
    if (anchor.current) {
      output.scrollTop = anchor.current.top + output.scrollHeight - anchor.current.height;
      scrollTop.current = output.scrollTop;
      anchor.current = null;
      return;
    }
    if (!follow.current) return;
    const frame = requestAnimationFrame(() => {
      if (follow.current && scrollRef.current === output) {
        output.scrollTop = output.scrollHeight;
        scrollTop.current = output.scrollTop;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [activities, chatKey, range]);

  const hasMessages = activities.length > 0;
  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport || !hasMessages) return;
    // Reflowing code and messages during a panel resize must not lose the live tail.
    const observer = new ResizeObserver(() => {
      if (!follow.current) return;
      viewport.scrollTop = viewport.scrollHeight;
      scrollTop.current = viewport.scrollTop;
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [hasMessages]);

  return { scrollRef, atBottom, ...range, earlier, newer, latest, jump, handleScroll };
}
