import type { Page } from '@playwright/test';
import { baseConfig, expect, installDesktopFixture, ipcCalls, screenshot, test } from './fixtures';
import type { Config, Json, Session } from '../../apps/desktop/src/types';

const workspace = '/demo/project';
const history: Session = {
  id: 'remote-chat',
  title: '远端会话',
  workspace: 'D:/Report',
  connectionId: 'history',
  deviceId: 'offsite',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-15',
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const message = (page: Page) => page.getByRole('textbox', { name: '消息', exact: true });
const requests = async (page: Page) =>
  (await ipcCalls(page)).filter(c => c.cmd === 'command').map(c => c.args.request as Json);
const folderOptions = { directory: true, multiple: false };
const pickerCalls = async (page: Page) =>
  (await ipcCalls(page)).filter(c => c.cmd === 'plugin:dialog|open').map(c => c.args.options);
const toolNames = async (page: Page) =>
  (await requests(page)).filter(r => r.action === 'execute_tool').map(r => r.name);

async function open(page: Page, changes: Partial<Config> = {}) {
  const config = structuredClone(baseConfig);
  config.workspace = workspace;
  config.connections[0].model = 'local-model';
  config.connections.push({
    ...config.connections[0],
    id: 'history',
    name: '历史服务',
    model: 'remote-model',
  });
  config.devices = [{ id: 'offsite', name: '工作站', url: 'wss://example.invalid', certificatePin: 'TEST' }];
  Object.assign(config, changes);
  await installDesktopFixture(page, { config, projects: [], sessions: [history] });
  await page.goto('/');
  await expect(button(page, history.title)).toBeVisible();
  await page.evaluate(history => {
    const target = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> };
      __HARNESS_TEST_CALLS__: { cmd: string; args: Json }[];
      finishObservation: () => void;
    };
    const api = target.__TAURI_INTERNALS__;
    const invoke = api.invoke.bind(api);
    api.invoke = async (cmd, args = {}) => {
      const r = args.request as Json;
      if (
        cmd !== 'command' ||
        !['search_messages', 'message_quote', 'capabilities', 'execute_tool'].includes(String(r?.action))
      )
        return invoke(cmd, args);
      target.__HARNESS_TEST_CALLS__.push({ cmd, args });
      if (r.action === 'capabilities') return { status: 'available' };
      if (r.action === 'search_messages')
        return {
          items: [
            {
              seq: 88,
              sessionId: history.id,
              role: 'assistant',
              createdAt: '2026-12-14',
              bookmarked: true,
              snippet: { prefix: '', matched: '历史正文', suffix: '…' },
            },
          ],
          nextBeforeSeq: null,
          scanned: 1,
        };
      if (r.action === 'message_quote') return { text: '历史正文\n重要结论', truncated: false };
      switch (r.name) {
        case 'file_list':
          return { entries: [{ path: 'README.md' }], offset: 0, has_more: false };
        case 'file_read':
          return { content: 'one\ntwo\nthree', sha256: 'a'.repeat(64), raw: true, has_more: false };
        case 'file_read_chunk':
          return { content: 'first\nsecond', has_more: true, offset: 0, encoding: 'utf8' };
        case 'git_diff':
          return { stdout: '', stderr: '', exit_code: 0 };
        case 'desktop_observe':
          return new Promise(resolve => {
            target.finishObservation = () => resolve({ marker: '旧桌面结果' });
          });
        case 'browser_observe':
          return { marker: '浏览器结果' };
        case 'browser_screenshot':
          return { content: [{ type: 'image', mimeType: 'image/png', data: 'AA==' }] };
        default:
          throw new Error('Unexpected operation ' + r.name);
      }
    };
  }, history);
}

test('setup shows only missing actions and never offers a second picker inside the composer or file pane', async ({
  page,
}) => {
  await open(page, { workspace: '', connections: baseConfig.connections });
  await expect(page.locator('.setup-path button')).toHaveCount(2);
  await expect(button(page, '项目上下文')).toHaveCount(0);
  await button(page, '显示详情').click();
  await expect(button(page, '选择文件夹')).toHaveCount(0);
  await button(page, 'Git 变更').click();
  await expect(button(page, '刷新 Git 变更')).toBeDisabled();
  await button(page, '电脑').click();
  await expect(button(page, '观测')).toBeDisabled();
  await expect(button(page, '截图')).toBeDisabled();
  expect(await toolNames(page)).toEqual([]);
  await button(page, '选择项目').click();
  // The first picker loads its plugin lazily. Wait for the fixture's cancellation before opening it again.
  await expect.poll(() => pickerCalls(page)).toEqual([folderOptions]);
  await button(page, '打开项目').click();
  await expect.poll(() => pickerCalls(page)).toEqual([folderOptions, folderOptions]);
  expect((await requests(page)).some(request => request.action === 'open_project')).toBe(false);
});

test('overlapping project entry points open only one folder picker', async ({ page }) => {
  await open(page, { workspace: '', connections: baseConfig.connections });
  const entries = page.getByRole('button', { name: /^(打开项目|选择项目)$/ });
  await expect(entries).toHaveCount(2);
  // Trigger both handlers in one turn, before the first asynchronous dialog can settle.
  await entries.evaluateAll(elements => elements.forEach(element => (element as HTMLButtonElement).click()));
  await expect(page.getByRole('alert')).toContainText('再切换项目');
  await expect.poll(() => pickerCalls(page)).toEqual([folderOptions]);
  expect((await requests(page)).some(request => request.action === 'open_project')).toBe(false);
});

test('example insertion respects the cursor, selected content, and absence of a send action', async ({
  page,
}) => {
  await open(page);
  await expect(page.locator('.setup-path')).toHaveCount(0);
  const input = message(page);
  await input.fill('开头保留结尾');
  await input.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(2, 4));
  await page.locator('.starter-card').first().click();
  await expect(input).toHaveValue(/^开头保留\n\n请先检查.*\n\n结尾$/);
  await expect(input).toBeFocused();
  expect((await requests(page)).some(r => r.action === 'create_session')).toBeFalsy();
});

test('a device check uses saved settings and saving general permissions does not navigate away', async ({
  page,
}) => {
  await open(page);
  await button(page, history.title).click();
  await message(page).fill('保留我的问题');
  await button(page, '查看模型设置').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('模型 ID')).toHaveValue('remote-model');
  await expect(dialog.getByText(/当前会话连接/)).toContainText('历史服务');
  await button(page, '工具与扩展').click();
  const toggle = page.getByRole('switch', { name: '原生桌面控制' });
  await toggle.click();
  await button(page, '检查设备能力').click();
  await expect(page.locator('.diagnostic-report')).toContainText('available');
  expect((await requests(page)).map(r => r.action)).not.toContain('save_settings');
  await button(page, '取消').click();
  await button(page, '放弃修改').click();
  await button(page, '执行设备 工作站').click();
  await expect(dialog).toContainText(history.workspace);
  await button(page, '工具与扩展').click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await button(page, '保存设置').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.breadcrumb')).toContainText(history.title);
  await expect(message(page)).toHaveValue('保留我的问题');
  await expect(page.locator('.statusbar-connection')).toHaveText('remote-model');
  expect((await requests(page)).filter(r => r.action === 'save_settings')).toHaveLength(1);
});

test('computer requests are explicit, deduplicated and scoped to the selected mode', async ({ page }) => {
  await open(page, { toolPermissions: { browser: true, desktop: true, terminal: true } });
  await button(page, '电脑').dblclick();
  expect(await toolNames(page)).toEqual(['file_list']);
  await button(page, '观测').click();
  await expect(button(page, '观测')).toBeDisabled();
  await expect(button(page, '截图')).toBeDisabled();
  await button(page, '电脑').click();
  await page.getByLabel('电脑控制类型').selectOption('browser');
  await button(page, '观测').click();
  await page.evaluate(() => (window as unknown as { finishObservation: () => void }).finishObservation());
  await expect(page.locator('.inspection-content')).toContainText('浏览器结果');
  await button(page, '截图').click();
  await expect(button(page, '放大查看截图')).toBeVisible();
  expect(await toolNames(page)).toEqual([
    'file_list',
    'desktop_observe',
    'browser_observe',
    'browser_screenshot',
  ]);
});
test('cached directories and Git changes require one request each until manually refreshed', async ({
  page,
}) => {
  await open(page);
  for (let n = 0; n < 4; n++) {
    await button(page, 'Git 变更').click();
    await button(page, '文件').click();
  }
  expect(await toolNames(page)).toEqual(['file_list', 'git_diff']);
  await button(page, '刷新文件').click();
  await button(page, 'Git 变更').click();
  await button(page, '刷新 Git 变更').click();
  expect(await toolNames(page)).toEqual(['file_list', 'git_diff', 'file_list', 'git_diff']);
});

test('search keeps independent title, message, bookmark and code filters without sending a private query', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Control+k');
  const field = page.getByRole('searchbox');
  await field.fill('远端');
  await button(page, '消息').click();
  await field.fill('私密问题');
  await page.getByLabel('消息来源').selectOption('assistant');
  await expect(page.locator('.find-row')).toHaveCount(1);
  await button(page, '收藏').click();
  await expect(field).toHaveValue('');
  await field.fill('标记');
  await button(page, '项目代码').click();
  await expect(field).toHaveValue('');
  await field.fill('TODO');
  await page.getByLabel('文件匹配模式').fill('*.ts');
  await button(page, '会话标题').click();
  await expect(field).toHaveValue('远端');
  await button(page, '消息').click();
  await expect(field).toHaveValue('私密问题');
  await expect(page.getByLabel('消息来源')).toHaveValue('assistant');
  await button(page, '收藏').click();
  await expect(field).toHaveValue('标记');
  await button(page, '项目代码').click();
  await expect(field).toHaveValue('TODO');
  await expect(page.getByLabel('文件匹配模式')).toHaveValue('*.ts');
  expect(await toolNames(page)).not.toContain('file_search');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('history quote retrieves only one event and inserts into the current draft', async ({ page }) => {
  await open(page);
  await message(page).fill('再看看');
  await button(page, '添加上下文').click();
  await button(page, '引用历史消息').click();
  await page.getByRole('searchbox').fill('历史');
  await page.locator('.find-row').click();
  await expect(message(page)).toHaveValue(
    /再看看[\s\S]*引用「远端会话」 · 模型\n\n    历史正文\n    重要结论/,
  );
  await expect(page.locator('.breadcrumb')).toContainText('新会话');
  const actions = await requests(page);
  expect(actions.filter(r => r.action === 'message_quote')).toEqual([
    { action: 'message_quote', sessionId: history.id, seq: 88 },
  ]);
  expect(
    actions.some(
      r => r.action === 'load_session' || r.action === 'create_session' || r.action === 'open_project',
    ),
  ).toBeFalsy();
});
test('a remote file quote previews only a bounded chunk in that session before insertion', async ({
  page,
}) => {
  await open(page);
  await button(page, history.title).click();
  await message(page).fill('请看这里');
  await button(page, '添加上下文').click();
  await button(page, '引用项目文件').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('工作站');
  await dialog.getByRole('button', { name: 'README.md' }).click();
  await expect(dialog).toContainText('second');
  await expect(page.locator('.composer textarea')).toHaveValue('请看这里');
  await button(page, '插入草稿').click();
  await expect(message(page)).toHaveValue(
    /请看这里\n\nREADME.md（节选前 8000 字符）\n\n    first\n    second/,
  );
  expect((await requests(page)).find(r => r.name === 'file_read_chunk')).toMatchObject({
    sessionId: history.id,
    args: { path: 'README.md', offset: 0, limit: 32000, encoding: 'utf8' },
  });
  expect((await ipcCalls(page)).some(c => c.cmd === 'plugin:dialog|open')).toBe(false);
});
test('selection and unsaved file quotes use editor text and never write to disk', async ({ page }) => {
  await open(page);
  await button(page, '刷新文件').click();
  await button(page, 'README.md').click();
  const editor = page.getByLabel('文件编辑器');
  await editor.fill('one\nchanged\nthree');
  await editor.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 11));
  await button(page, '添加上下文').click();
  await button(page, '引用代码选区').click();
  await expect(message(page)).toHaveValue(/README.md:L2（未保存）\n\n    changed/);
  await button(page, '添加上下文').click();
  await button(page, '引用项目文件').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'README.md' }).click();
  await expect(dialog.locator('pre')).toHaveText('one\nchanged\nthree');
  await expect(dialog).toContainText('包含未保存的修改');
  await button(page, '插入草稿').click();
  await expect(message(page)).toHaveValue(/three/);
  expect((await toolNames(page)).filter(n => n === 'file_write' || n === 'file_read_chunk')).toEqual([]);
});

test('narrow windows collapse details without reading files, preserving large font actions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1050, height: 680 });
  await open(page, {
    appearance: {
      theme: 'light',
      accent: 'blue',
      fontSize: 18,
      codeFontSize: 18,
      fontFamily: 'system',
      codeFontFamily: 'system',
    },
  });
  await expect(page.locator('.inspector')).toHaveCount(0);
  expect(await toolNames(page)).toEqual([]);
  await button(page, '添加上下文').click();
  await expect(button(page, '引用历史消息')).toBeInViewport();
  await screenshot(page, 'context-narrow');
  await page.keyboard.press('Escape');
  await button(page, '显示详情').click();
  await expect(page.locator('.inspector-tabs')).toBeVisible();
  await expect.poll(async () => await toolNames(page)).toEqual(['file_list']);
  for (const selector of ['.statusbar', '.inspector-tabs', '.composer-toolbar', '.sidebar', '.app-shell']) {
    expect(
      await page.locator(selector).evaluate(e => e.scrollWidth - e.clientWidth),
      selector,
    ).toBeLessThanOrEqual(1);
  }
});

test('large session histories are paged and keep a selected result outside the page visible', async ({
  page,
}) => {
  const sessions = Array.from({ length: 3000 }, (_, index) => ({
    ...history,
    id: String(index),
    title: '旧会话 ' + index,
  }));
  await installDesktopFixture(page, { projects: [], sessions });
  await page.goto('/');
  await expect(page.locator('.session-item')).toHaveCount(60);
  await button(page, '显示更多会话').click();
  await expect(page.locator('.session-item')).toHaveCount(120);
  await page.getByRole('button', { name: /搜索与收藏/ }).click();
  const search = page.getByRole('searchbox', { name: '搜索会话标题' });
  await search.fill('旧会话 2999');
  await search.press('Enter');
  await expect(page.locator('.session-item.selected')).toHaveAccessibleName('旧会话 2999');
  await expect(page.locator('.session-item.selected')).toContainText('offsite');
  await expect(page.locator('.session-item')).toHaveCount(121);
});

test('finishing a terminal during a folder read refreshes the latest folder exactly once', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const target = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> };
      paths: string[];
      finishTerminal: () => void;
      finishListing: () => void;
    };
    const invoke = target.__TAURI_INTERNALS__.invoke.bind(target.__TAURI_INTERNALS__);
    target.paths = [];
    target.__TAURI_INTERNALS__.invoke = async (cmd, args = {}) => {
      if (cmd === 'stream_tool')
        return new Promise(resolve => {
          target.finishTerminal = () => {
            (args.onEvent as { onmessage: (event: Json) => void }).onmessage({ type: 'stream_ended' });
            resolve({ error: null, result: { exit_code: 0, cancelled: false, output_complete: true } });
          };
        });
      const request = args.request as Json | undefined;
      if (request?.name === 'file_list') {
        const path = String((request.args as Json).path);
        target.paths.push(path);
        if (path === '.') return { entries: [{ name: 'src', path: 'src', directory: true }] };
        if (target.paths.length === 2)
          return new Promise(resolve => {
            target.finishListing = () => resolve({ entries: [] });
          });
        return { entries: [{ path: 'src/fresh.ts', name: 'fresh.ts' }] };
      }
      return invoke(cmd, args);
    };
  });
  await button(page, '刷新文件').click();
  await button(page, '终端').click();
  const command = page.getByRole('textbox', { name: '终端命令', exact: true });
  await command.fill('TEST_FIXTURE long command');
  await command.press('Enter');
  await expect(button(page, '停止终端命令')).toBeVisible();
  await button(page, 'src').click();
  await expect(button(page, '刷新文件')).toBeDisabled();
  await page.evaluate(() => (window as unknown as { finishTerminal: () => void }).finishTerminal());
  await expect(button(page, '停止终端命令')).toBeHidden();
  await page.evaluate(() => (window as unknown as { finishListing: () => void }).finishListing());
  await expect(button(page, 'src/fresh.ts')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { paths: string[] }).paths)).toEqual([
    '.',
    'src',
    'src',
  ]);
});
