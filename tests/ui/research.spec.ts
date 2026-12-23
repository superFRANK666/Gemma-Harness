import type { Page } from '@playwright/test';
import { baseConfig, expect, installDesktopFixture, ipcCalls, screenshot, test } from './fixtures';
import type { Json, Session } from '../../apps/desktop/src/types';

const session: Session = {
  id: 'notes', title: '分析启动流程', workspace: '/tmp/research-fixture', deviceId: 'local',
  connectionId: 'lmstudio', modelReadOnly: true, createdAt: '2026-12-13', updatedAt: '2026-12-16',
};
const checkpoint = {
  objective: '梳理工作台的启动流程', status: 'active',
  steps: [
    { title: '定位应用入口', status: 'completed', result: '启动文件为 src/main.tsx' },
    { title: '核对初始化顺序', status: 'in_progress' },
    { title: '整理依赖关系', status: 'pending' },
  ],
  evidence: [
    { call_id: 'operation-a', claim: '已读取应用入口' },
    { call_id: 'reused', claim: '标识重复，无法核实' },
  ],
  uncertainties: ['仍需核对远端设备初始化顺序'], next_action: '查看项目配置',
};
const activity = (payload: Json) => ({ kind: 'activity', payload });
const tools = [
  { type: 'tool_started', callId: 'reused', operationId: 'operation-a', name: 'file_read', arguments: '{"path":"src/main.tsx"}', deviceId: 'local' },
  { type: 'tool_completed', callId: 'reused', operationId: 'operation-a', name: 'file_read', result: { content: 'createRoot(root)' }, durationMs: 11 },
  { type: 'tool_started', callId: 'reused', operationId: 'operation-b', name: 'file_read', arguments: '{"path":"src/missing.tsx"}', deviceId: 'local' },
  { type: 'tool_completed', callId: 'reused', operationId: 'operation-b', name: 'file_read', result: { isError: true }, durationMs: 9 },
];
const history = [
  { seq: 1, kind: 'message', payload: { role: 'user', content: '请查找项目入口' } },
  ...tools.map(activity),
  { kind: 'task_checkpoint', payload: checkpoint },
  { seq: 8, kind: 'message', bookmarked: true, payload: { role: 'assistant', content: '项目入口在 src/main.tsx，先加载应用设置。' } },
  ...Array.from({ length: 380 }, (_, i) => ({
    seq: i + 9, kind: 'message', payload: { role: 'user', content: `其他记录 ${i}` },
  })),
];
const streamEvents = [
  { type: 'turn_started' }, { type: 'user_saved', seq: 91 }, ...tools,
  { type: 'task_checkpoint', state: checkpoint },
  { type: 'text_delta', text: '入口已定位。' },
  { type: 'assistant_completed', seq: 92, text: '入口已定位。' },
  { type: 'turn_completed', status: 'completed' },
];

async function install(page: Page, compact = false) {
  const config = structuredClone(baseConfig);
  config.workspace = session.workspace;
  config.connections[0].model = 'gemma-4-test';
  if (compact) {
    await page.setViewportSize({ width: 1050, height: 680 });
    config.appearance = { theme: 'light', accent: 'blue', fontFamily: 'system', fontSize: 18, codeFontFamily: 'mono', codeFontSize: 18 };
  }
  await installDesktopFixture(page, { config, sessions: [session], streamEvents });
  await page.goto('/');
  await expect(page.getByRole('button', { name: session.title, exact:true })).toBeVisible();
  await page.evaluate(({ events, session }) => {
    const target = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> };
      __HARNESS_TEST_CALLS__: { cmd: string; args: Json }[];
      finishSlow: () => void;
    };
    let clipboard = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => { clipboard = value; },
      readText: async () => clipboard,
    } });
    const original = target.__TAURI_INTERNALS__.invoke.bind(target.__TAURI_INTERNALS__);
    target.__TAURI_INTERNALS__.invoke = async (cmd, args = {}) => {
      if (cmd !== 'command') return original(cmd, args);
      const request = args.request as Json;
      if (!['search_messages', 'load_session', 'execute_tool', 'interrupt', 'set_message_bookmark'].includes(String(request.action))) {
        return original(cmd, args);
      }
      target.__HARNESS_TEST_CALLS__.push({ cmd, args });
      if (request.action === 'load_session') return { session, events };
      if (request.action === 'set_message_bookmark' || request.action === 'interrupt') return { ok: true };
      if (request.action === 'search_messages') {
        if (request.query === 'slow') await new Promise<void>(resolve => { target.finishSlow = resolve; });
        if (request.query === '错误') throw new Error('读取失败');
        if (request.query === '分页' && !request.beforeSeq) return { items: [], nextBeforeSeq: 500, scanned: 500 };
        return {
          items: [{ seq: 8, sessionId: session.id, bookmarked: true, role: 'assistant', createdAt: session.createdAt,
            snippet: { prefix: '项目', matched: request.query || '入口', suffix: '在 src/main.tsx，先加载应用设置。' } }],
          nextBeforeSeq: null, scanned: 2,
        };
      }
      const parameters = request.args as Json;
      if (request.name === 'file_list') {
        const offset = Number(parameters.offset);
        return {
          offset, has_more: !offset,
          entries: offset ? [{ path: 'src/final.tsx' }] :
            Array.from({ length: 150 }, (_, i) => ({ path: `src/item${i}.tsx` })),
        };
      }
      if (request.name === 'file_search') {
        if (parameters.query === 'slow') await new Promise<void>(resolve => { target.finishSlow = resolve; });
        if (parameters.query === 'invalid') return { matches: [null] };
        if (parameters.query === 'large') return {
          matches: [{ path: 'data.log', line: 450120, text: 'large output', preview_only: true }],
          files_searched: 1, files_skipped: 0, complete: true,
        };
        if (parameters.query === '断线') throw new Error('设备断开连接');
        return {
          matches: [{ path: 'src/main.tsx', line: 77, text: 'const 入口 = 启动()' }],
          files_searched: 100, files_skipped: 1, complete: false, skipped_details: [{ path: 'logo.png', reason: 'not_utf8' }],
        };
      }
      if (request.name === 'file_read') {
        return { content: '// 说明\r\n'.repeat(76) + 'const 入口 = 启动()\r\nreturn 入口', sha256: 'a'.repeat(64) };
      }
      throw new Error('unexpected tool ' + request.name);
    };
  }, { events: history, session });
}

const requests = async (page: Page) => (await ipcCalls(page)).filter(call => call.cmd === 'command').map(c => c.args.request as Json);
const resolveSlow = (page: Page) => page.evaluate(() => (window as unknown as { finishSlow(): void }).finishSlow());

test('read-only mode locks after first send and live tool evidence and message ids remain addressable', async ({ page }) => {
  await install(page);
  const policy = page.getByRole('button', { name: '模型只读' });
  await policy.click();
  await expect(page.getByText('审查代码质量')).toBeVisible();
  await expect(page.getByText('检查电脑操作能力')).toHaveCount(0);
  await screenshot(page, 'readonly-workbench');
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('查找项目的启动入口');
  await page.getByRole('textbox', { name: '消息', exact: true }).press('Enter');
  await expect(policy).toBeDisabled();
  await expect(page.locator('.message.assistant')).toContainText('入口已定位。');
  await expect(page.getByRole('button', { name: '收藏消息' })).toHaveCount(2);
  await page.locator('.message.assistant').hover();
  await page.locator('.message.assistant').getByRole('button', { name: '收藏消息' }).click();
  await expect(page.getByRole('button', { name: '取消收藏' })).toBeVisible();
  await page.getByRole('button', { name: '任务', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1');
  await expect(page.getByText('标识重复，无法核实', { exact: false })).toBeVisible();
  await expect(page.locator('.task-evidence').last()).toBeDisabled();
  await page.locator('.task-evidence').first().click();
  await expect(page.locator('.tool-card[open] .tool-result')).toContainText('createRoot(root)');
  await page.getByRole('button', { name: '复制交接摘要' }).click();
  const summary = await page.evaluate(() => navigator.clipboard.readText());
  expect(summary).toContain('梳理工作台的启动流程');
  expect(summary).toContain('operation-a');
  expect(summary).not.toContain('createRoot(root)');
  await screenshot(page, 'task-checkpoint');
  await page.getByRole('button', { name: '需留意' }).click();
  await expect(page.locator('.task-tool')).toHaveCount(1);
  const calls = await requests(page);
  expect(calls.find(r => r.action === 'create_session')).toMatchObject({ modelReadOnly: true });
  expect(calls.find(r => r.action === 'set_message_bookmark')).toMatchObject({ sessionId: 'fixture-session', seq: 92, bookmarked: true });
  expect(calls.filter(r=>r.name==='file_list')).toHaveLength(1);
});

test('a backend without read-only acknowledgement never receives the prompt', async ({ page }) => {
  await install(page);
  await page.evaluate(() => {
    const target = window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> } };
    const original = target.__TAURI_INTERNALS__.invoke;
    target.__TAURI_INTERNALS__.invoke = async (cmd, args) => (args?.request as Json)?.action === 'create_session'
      ? { id: 'unconfirmed' } : original(cmd, args);
  });
  await page.getByRole('button', { name: '模型只读' }).click();
  const input = page.getByRole('textbox', { name: '消息', exact: true });
  await input.fill('保留草稿');
  await input.press('Enter');
  await expect(page.getByRole('alert')).toContainText('后端未确认只读模式');
  await expect(input).toHaveValue('保留草稿');
  expect((await ipcCalls(page)).some(call => call.cmd === 'stream_turn')).toBeFalsy();
});

test('message library ignores stale responses, pages through empty scans and jumps to bounded history', async ({ page }) => {
  await install(page);
  await page.keyboard.press('Control+Shift+k');
  const search = page.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('slow');
  await expect.poll(async () => (await requests(page)).some(r => r.query === 'slow')).toBeTruthy();
  await search.fill('入口');
  await expect(page.locator('.find-row mark')).toHaveText('入口');
  await resolveSlow(page);
  await expect(page.locator('.find-row mark')).toHaveText('入口');
  await page.getByRole('checkbox', { name: /仅当前项目/ }).check();
  await page.getByRole('combobox', { name: '消息来源' }).selectOption('assistant');
  await search.fill('分页');
  await page.getByRole('button', { name: '继续查找' }).click();
  await expect(page.locator('.find-row')).toHaveCount(1);
  expect((await requests(page)).at(-1)).toMatchObject({ query: '分页', role: 'assistant', beforeSeq: 500,
    project: { workspace: session.workspace, deviceId: session.deviceId } });
  await page.getByRole('button', { name: '上一批' }).click();
  await expect(page.getByText(/本批没有匹配项/)).toBeVisible();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(page.locator('.find-row')).toBeVisible();
  await screenshot(page, 'message-library');
  await page.locator('.find-row').click();
  await expect(page.locator('.message.assistant')).toBeFocused();
  await expect(page.locator('.messages > .message, .messages > .tool-card')).toHaveCount(80);
  await expect(page.getByRole('button', { name: '模型只读' })).toBeDisabled();
  await page.getByRole('button', { name: '取消收藏' }).click();
  await expect(page.locator('.message.assistant .message-bookmark')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '加载较新记录' }).click();
  await expect(page.locator('.messages > .message, .messages > .tool-card')).toHaveCount(160);
  await page.getByRole('button', { name: '回到最新' }).click();
  await expect(page.locator('.message').last()).toHaveText(/其他记录 379/);
  await page.getByRole('button', { name: '任务', exact: true }).click();
  await page.locator('.task-evidence').first().click();
  await expect(page.locator('.tool-card[open] .tool-result')).toContainText('createRoot(root)');
});

test('code search opens the exact CRLF line, quotes into an existing draft and respects dirty edits', async ({ page }) => {
  await install(page);
  const draft = page.getByRole('textbox', { name: '消息', exact: true });
  await draft.fill('请解释这段代码');
  await page.keyboard.press('Control+Shift+f');
  const query = page.getByRole('searchbox');
  await query.fill('入口');
  await page.getByRole('textbox', { name: '文件匹配模式' }).fill('**/*.tsx');
  await query.press('Enter');
  await expect(page.getByText(/检索不完整/)).toContainText('跳过 1 个文件');
  expect((await requests(page)).at(-1)).toMatchObject({ name: 'file_search', args: { query: '入口', glob: '**/*.tsx', path: '.' } });
  await screenshot(page, 'code-search');
  await page.locator('.find-row').click();
  const editor = page.getByRole('textbox', { name: '文件编辑器' });
  await expect(editor).toBeFocused();
  expect(await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('入口');
  expect(await editor.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '引用选区' }).click();
  await expect(draft).toHaveValue('请解释这段代码\n\nsrc/main.tsx:L77\n\n    入口\n\n');
  await editor.fill('未保存的修改');
  await editor.selectText();
  await page.getByRole('button', { name: '引用选区' }).click();
  await expect(draft).toHaveValue(/L1（未保存）/);
  await page.getByRole('button', { name: '搜索项目代码' }).click();
  await query.fill('入口');
  await query.press('Enter');
  await page.locator('.find-row').click();
  await expect(page.getByRole('alert')).toContainText('有未保存的修改');
  await page.getByRole('button', { name: '取消跳转' }).click();
  await expect(query).toHaveValue('入口');
  await page.locator('.find-row').click();
  await page.getByRole('button', { name: '返回编辑' }).click();
  await expect(editor).toHaveValue('未保存的修改');
  await page.getByRole('button', { name: '继续上次搜索' }).click();
  await expect(query).toHaveValue('入口');
  await expect(page.locator('.find-row')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveValue('未保存的修改');
  expect((await requests(page)).filter(r => r.name === 'file_read')).toHaveLength(1);
  expect((await ipcCalls(page)).some(c => c.cmd === 'stream_turn')).toBeFalsy();
});

test('code search handles disconnection, cancellation and late completion on compact high-contrast layouts', async ({ page }) => {
  await install(page, true);
  await page.getByRole('button', { name: /搜索与收藏/ }).click();
  await page.getByRole('button', { name: '消息',exact:true }).click();
  await page.getByRole('searchbox').fill('错误');
  await expect(page.getByText('读取失败')).toBeVisible();
  await page.getByRole('button', { name: '项目代码', exact: true }).click();
  const search = page.getByRole('searchbox');
  await search.fill('invalid');
  await search.press('Enter');
  await expect(page.getByText(/未收到有效搜索结果/)).toBeVisible();
  await search.fill('large');
  await search.press('Enter');
  await page.getByText(/大文件 · 点击复制位置/).click();
  await expect(page.getByText('已复制位置')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('data.log:450120');
  expect((await requests(page)).some(r => r.name === 'file_read')).toBeFalsy();
  await search.fill('断线');
  await search.press('Enter');
  await expect(page.getByText('设备断开连接')).toBeVisible();
  await search.fill('slow');
  await search.press('Enter');
  await page.getByRole('button', { name: '取消搜索' }).click();
  await resolveSlow(page);
  await expect(page.locator('.find-row')).toHaveCount(0);
  const calls = await requests(page);
  expect(calls.at(-1)).toMatchObject({ action: 'interrupt', sessionId: calls.at(-2)?.operationId });
  await page.getByRole('button', { name: '关闭搜索' }).click();
  await page.getByRole('button', { name: session.title, exact:true }).click();
  await page.getByRole('button',{name:'显示详情'}).click();
  await page.getByRole('button', { name: '任务', exact: true }).click();
  await screenshot(page, 'task-compact');
  for (const selector of ['.inspector-tabs', '.task-panel', '.sidebar', '.app-shell']) {
    expect(await page.locator(selector).evaluate(el => el.scrollWidth - el.clientWidth), selector).toBeLessThanOrEqual(1);
  }
});

test('closing a search hit opens its containing directory with navigable pages', async ({ page }) => {
  await install(page);
  await page.getByRole('button', { name: '搜索项目代码' }).click();
  const search = page.getByRole('searchbox');
  await search.fill('入口');
  await search.press('Enter');
  await page.locator('.find-row').click();
  await page.getByRole('button', { name: '← 文件', exact: true }).click();
  const list = page.locator('.file-list');
  await expect(list.getByRole('button', { name: 'src/item149.tsx' })).toBeVisible();
  await list.getByRole('button', { name: '下一页' }).click();
  await expect(list.getByText('final.tsx')).toBeVisible();
  expect((await requests(page)).at(-1)).toMatchObject({ name: 'file_list', args: { path: 'src', depth: 1, offset: 150, limit: 150 } });
  await list.getByRole('button', { name: '上一页' }).click();
  await expect(list.getByText('item0.tsx')).toBeVisible();
});
