import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import type { Json } from './types';
export const desktop = isTauri();
export async function api<T = Json>(action: string, data: Json = {}): Promise<T> {
  if (!desktop) throw new Error('请在桌面应用中使用此功能。浏览器页面仅用于界面预览。');
  return invoke<T>('command', { request: { action, ...data } });
}
export async function stream(sessionId: string, input: string, event: (value: Json) => void, images: string[] = []) {
  await invokeStream('stream_turn', { sessionId, input, images }, event);
}

async function invokeStream(command: 'stream_turn' | 'stream_tool', args: Json, event: (value: Json) => void) {
  let endStream: () => void = () => {};
  const drained = new Promise<void>(resolve => { endStream = resolve; });
  const onEvent = new Channel<Json>(value => {
    if (value.type === 'stream_ended') endStream();
    else event(value);
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await invoke<{ error: string | null; result?: Json } | null>(
      command, { ...args, onEvent },
    );
    if (!result) return;
    // A command can resolve before the webview fetches the last channel messages.
    const incomplete = command === 'stream_tool'
      ? '终端输出未完整送达，请先核对命令执行结果。'
      : '会话更新未完整送达，请切换会话后重新打开该会话查看结果。';
    await Promise.race([
      drained,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(incomplete)), 10000);
      }),
    ]);
    if (result.error) throw new Error(result.error);
    return result.result;
  } finally {
    clearTimeout(timeout);
    onEvent.onmessage = () => {};
  }
}
export async function choosePath(directory = true): Promise<string | null> {
  if (!desktop) throw new Error('选择本地文件需要桌面应用');
  const { open } = await import('@tauri-apps/plugin-dialog');
  const value = await open({ directory, multiple: false });
  return typeof value === 'string' ? value : null;
}
export const pretty = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value, null, 2);

export async function streamTool(request: Json, event: (value: Json) => void): Promise<Json> {
  if (!desktop) throw new Error('终端需要桌面应用');
  const result = await invokeStream('stream_tool', { request }, event);
  if (!result) throw new Error('终端未返回执行结果。');
  return result;
}
