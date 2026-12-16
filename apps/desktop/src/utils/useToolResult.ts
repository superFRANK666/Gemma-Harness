import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, desktop } from '../bridge';
import { DIRECTORY_PAGE_SIZE } from './editor';
import type { Json } from '../types';

type Result<T> = { data: T | null; busy: boolean; stale: boolean; error: string };
const idle = { data: null, busy: false, stale: false, error: '' };

// One in-flight request per resource. A result belongs only to its original binding.
export function useToolResult<T>(scope: string) {
  const [state, setState] = useState<Result<T>>(idle);
  const revision = useRef(0);
  const running = useRef(false);
  const clear = useCallback(() => {
    revision.current++;
    running.current = false;
    setState(idle);
  }, []);
  useLayoutEffect(() => {
    clear();
    return () => {
      revision.current++;
    };
  }, [scope, clear]);

  // Invalidation during a read schedules at most one refresh of the latest path.
  const invalidate = useCallback(() => setState(prev => (prev.stale ? prev : { ...prev, stale: true })), []);
  const load = useCallback(async (read: () => Promise<T>) => {
    if (running.current) return;
    running.current = true;
    const token = ++revision.current;
    setState(prev => ({ ...prev, busy: true, stale: false, error: '' }));
    try {
      const data = await read();
      if (revision.current === token) setState(prev => ({ ...prev, data, busy: false, error: '' }));
    } catch (reason) {
      if (revision.current === token)
        setState(prev => ({
          ...prev,
          busy: false,
          error: reason instanceof Error ? reason.message : String(reason),
        }));
    } finally {
      if (revision.current === token) running.current = false;
    }
  }, []);
  return { ...state, clear, load, invalidate };
}

export function useDirectory(scope: string, sessionId: string | undefined, active: boolean) {
  const result = useToolResult<{ path: string; listing: Json }>(scope);
  const [base, setBase] = useState('.');
  useLayoutEffect(() => setBase('.'), [scope]);
  const path = result.data?.path ?? base;
  const { load, clear, busy, error, data, stale, invalidate } = result;
  const list = useCallback(
    (path: string, offset = 0) =>
      load(async () => {
        const listing = await api('execute_tool', {
          sessionId,
          name: 'file_list',
          args: { path, depth: 1, offset, limit: DIRECTORY_PAGE_SIZE },
        });
        if (!Array.isArray(listing.entries)) throw new Error('目录读取失败，请确认执行设备与路径。');
        return { path, listing };
      }),
    [load, sessionId],
  );
  const reset = useCallback(
    (dir: string) => {
      setBase(dir);
      clear();
    },
    [clear],
  );
  useEffect(() => {
    if (!active || !desktop || busy || (!stale && (data || error))) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void list(path);
    });
    return () => {
      cancelled = true;
    };
  }, [active, busy, data, error, list, path, stale]);
  return { path, files: data?.listing ?? null, list, busy, error, invalidate, reset };
}
