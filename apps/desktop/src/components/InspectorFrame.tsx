import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const preferenceKey = 'harness.layout.inspectorWidth';
const minimum = 288;
const maximum = 720;
const chatMinimum = 450;

function readPreference() {
  try {
    const saved = Number(window.localStorage.getItem(preferenceKey));
    return Number.isInteger(saved) && saved >= minimum && saved <= maximum ? saved : null;
  } catch {
    return null;
  }
}

function remember(width: number | null) {
  try {
    if (width === null) window.localStorage.removeItem(preferenceKey);
    else window.localStorage.setItem(preferenceKey, String(width));
  } catch {
    // Private windows can still resize for the lifetime of this panel.
  }
}

export default function InspectorFrame({ children }: { children: ReactNode }) {
  const pane = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; x: number; width: number } | null>(null);
  const [preferred, setPreferred] = useState(readPreference);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [space, setSpace] = useState(0);

  useLayoutEffect(() => {
    const area = pane.current!.parentElement!;
    const observer = new ResizeObserver(() => setSpace(area.clientWidth));
    observer.observe(area);
    setSpace(area.clientWidth);
    return () => observer.disconnect();
  }, []);

  // Keep the user's preference even when a narrower window temporarily limits it.
  const limit = Math.max(minimum, Math.min(maximum, space - chatMinimum));
  const clamp = (value: number) => Math.round(Math.min(limit, Math.max(minimum, value)));
  const ideal = Math.min(370, Math.max(304, space * .265));
  const width = clamp(dragWidth ?? preferred ?? ideal);

  function commit(next: number | null) {
    const result = next === null ? null : clamp(next);
    setPreferred(result);
    remember(result);
  }

  return (
    <aside className="inspector" aria-label="工作区详情" ref={pane} style={{ width }}>
      <div
        role="separator"
        className="inspector-resize"
        tabIndex={0}
        title="拖动或用左右方向键调整宽度，双击或按回车恢复默认"
        aria-label="调整详情宽度"
        aria-orientation="vertical"
        aria-controls="inspector-content"
        aria-valuenow={width}
        aria-valuemin={minimum}
        aria-valuemax={limit}
        aria-valuetext={width + ' 像素'}
        data-dragging={dragWidth !== null || undefined}
        onDoubleClick={() => commit(null)}
        onKeyDown={event => {
          const step = event.shiftKey ? 64 : 16;
          switch (event.key) {
            case 'ArrowLeft': commit(width + step); break;
            case 'ArrowRight': commit(width - step); break;
            case 'Home': commit(minimum); break;
            case 'End': commit(limit); break;
            case 'Enter': commit(null); break;
            default: return;
          }
          event.preventDefault();
        }}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, width, x: event.clientX };
        }}
        onPointerMove={event => {
          const start = drag.current;
          if (start?.id === event.pointerId) setDragWidth(start.width + start.x - event.clientX);
        }}
        onPointerUp={event => {
          const start = drag.current;
          if (start?.id === event.pointerId && start.x !== event.clientX)
            commit(start.width + start.x - event.clientX);
        }}
        onLostPointerCapture={event => {
          if (drag.current?.id !== event.pointerId) return;
          drag.current = null;
          setDragWidth(null);
        }}
      />
      {children}
    </aside>
  );
}
