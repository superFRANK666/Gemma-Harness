import { useState } from 'react';
import { api, streamTool } from '../bridge';
import { boundedTerminal, LIVE_TRUNCATION_NOTICE, terminalResultNotices } from './sessionEvents';
import type { Navigation, useSessions } from './useSessions';

interface Options extends Navigation {
  chatKey: string;
  sessionId?: string;
  command: string;
  terminal: string | null;
  invalidate: () => void;
  updateConversation: ReturnType<typeof useSessions>['updateConversation'];
}

export function useTerminal({
  chatKey,
  sessionId,
  command,
  terminal,
  invalidate,
  updateConversation,
  bindingBusyRef,
  hasActiveWork,
  notify,
}: Options) {
  const [terminalOperation, setTerminalOperation] = useState('');
  function setCommand(command: string) {
    updateConversation(chatKey, view => ({ ...view, command }));
  }

  function setTerminal(update: string | ((previous: string | null) => string)) {
    updateConversation(chatKey, view => ({
      ...view,
      terminal: boundedTerminal(typeof update === 'string' ? update : update(view.terminal)),
    }));
  }

  async function runCommand() {
    if (!command.trim() || hasActiveWork()) return;
    if (command.trim() === 'clear') {
      setCommand('');
      setTerminal('');
      return;
    }
    bindingBusyRef.current = true;
    const operationId = crypto.randomUUID();
    setTerminalOperation(operationId);
    const cmd = command;
    setCommand('');
    setTerminal(t => (t ?? '') + `\n$ ${cmd}\n`);
    // Batch small chunks to avoid rendering the entire terminal for every IPC event.
    let pending = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      clearTimeout(timer);
      timer = undefined;
      if (!pending) return;
      const text = pending;
      pending = '';
      setTerminal(previous => (previous ?? '') + text);
    }
    try {
      let truncated = false;
      let streamedOutput = false;
      const result = await streamTool(
        {
          operationId,
          sessionId,
          name: 'terminal_run',
          args: { command: cmd, timeout_ms: 600000 },
        },
        event => {
          if (event.type !== 'tool_output') return;
          let text = typeof event.text === 'string' ? event.text : '';
          if (event.truncated === true) {
            text = text.replace(LIVE_TRUNCATION_NOTICE, '');
            if (!truncated) {
              truncated = true;
              streamedOutput = true;
              flush();
              setTerminal(t => {
                const output = (t ?? '') + text;
                return (
                  output +
                  `${output.endsWith('\n') ? '' : '\n'}[实时输出已截断；输出文件每个流最多保留 16 MiB。]\n`
                );
              });
              return;
            }
          }
          if (text) {
            streamedOutput = true;
            pending += text;
            if (pending.length >= 32 * 1024) flush();
            else timer ??= setTimeout(flush, 32);
          }
        },
      );
      flush();
      let fallback = '';
      if (!streamedOutput) {
        const out = typeof result.stdout === 'string' ? result.stdout : '';
        const err = typeof result.stderr === 'string' ? result.stderr : '';
        fallback = out + err;
      }
      const notices = terminalResultNotices(result, truncated, false);
      if (fallback || notices.length) {
        setTerminal(t => {
          let next = (t ?? '') + fallback;
          if (notices.length) {
            next += `${!next || next.endsWith('\n') ? '' : '\n'}${notices.join('\n')}\n`;
          }
          return next;
        });
      }
    } catch (error) {
      flush();
      const message = error instanceof Error ? error.message : String(error);
      setTerminal(t => (t ?? '') + `${!t || t.endsWith('\n') ? '' : '\n'}[终端错误] ${message}\n`);
    } finally {
      bindingBusyRef.current = false;
      invalidate();
      setTerminalOperation('');
    }
  }

  async function copyTerminal() {
    if (!terminal) return;
    try {
      await navigator.clipboard.writeText(terminal);
      notify('已复制终端输出', 'success');
    } catch {
      notify('无法访问剪贴板，请选中终端内容手动复制。');
    }
  }
  function stopCommand() {
    if (terminalOperation) void api('interrupt', { sessionId: terminalOperation }).catch(notify);
  }
  return {
    terminalBusy: !!terminalOperation,
    runCommand,
    stopCommand,
    setCommand,
    copyTerminal,
    clearTerminal: () => setTerminal(''),
  };
}
