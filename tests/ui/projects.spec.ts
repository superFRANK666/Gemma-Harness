import { test, expect, baseConfig, installDesktopFixture, ipcCalls } from './fixtures';
import type { Page } from '@playwright/test';
import type { Project } from '../../apps/desktop/src/types';

const a = '/tmp/projects-ui-fixture/a/app';
const b = '/tmp/projects-ui-fixture/b/app';
const project = (id: string, name: string, workspace: string, deviceId = 'local'): Project => ({ id, name, workspace, deviceId, createdAt: '2026-11-09', updatedAt: '2026-11-09' });
async function setup(page: Page) {
  const config = structuredClone(baseConfig); config.workspace = a; config.connections[0].model = 'TEST_FIXTURE_MODEL';
  await installDesktopFixture(page, { config, projects: [project('a', '项目 A', a), project('b', '项目 B', b), project('remote', '远端 A', a, 'remote-fixture')] });
  await page.goto('/'); await expect(page.getByRole('button', { name: '管理项目 项目 A', exact: true })).toBeVisible();
}
async function menu(page: Page, name: string, action: '重命名' | '移除项目') {
  await page.getByRole('button', { name: `管理项目 ${name}`, exact: true }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

test('renaming a project changes its display name while keeping the conversation and execution path', async ({ page }) => {
  await setup(page);
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('TEST_FIXTURE keep this conversation');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.locator('.message.user')).toContainText('TEST_FIXTURE keep this conversation');
  await expect(page.getByRole('button', { name: '发送', exact: true })).toBeVisible();
  await menu(page, '项目 A', '重命名');
  await page.getByRole('textbox', { name: '项目名称', exact: true }).fill('  我的 Gemma 工程  ');
  await page.getByRole('button', { name: '保存名称', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '管理项目 我的 Gemma 工程', exact: true })).toBeVisible();
  await expect(page.locator('.breadcrumb')).toContainText('我的 Gemma 工程');
  await expect(page.locator('.workspace-path')).toHaveText(a);
  await expect(page.locator('.message.user')).toContainText('TEST_FIXTURE keep this conversation');
  const calls = await ipcCalls(page);
  expect(calls.filter(call => (call.args.request as Record<string, unknown>)?.action === 'rename_project').at(-1)?.args.request).toEqual({ action: 'rename_project', projectId: 'a', name: '我的 Gemma 工程' });
  expect(calls.some(call => ['file_write', 'terminal_run'].includes(String((call.args.request as Record<string, unknown>)?.name)))).toBe(false);
});

test('removing projects keeps other bindings and historical sessions, and explains file preservation', async ({ page }) => {
  await setup(page);
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('TEST_FIXTURE historical task');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByRole('button', { name: '发送', exact: true })).toBeVisible();
  await menu(page, '项目 B', '移除项目');
  await expect(page.getByRole('dialog')).toContainText('文件、Git 仓库和历史会话都会保留');
  await page.getByRole('dialog').getByRole('button', { name: '移除项目', exact: true }).click();
  await expect(page.getByRole('button', { name: '管理项目 项目 B', exact: true })).toHaveCount(0);
  await expect(page.locator('.workspace-path')).toHaveText(a);
  await expect(page.locator('.message.user')).toContainText('TEST_FIXTURE historical task');
  await menu(page, '项目 A', '移除项目');
  await page.getByRole('dialog').getByRole('button', { name: '移除项目', exact: true }).click();
  await expect(page.locator('.workspace-path')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '管理项目 项目 A', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '管理项目 远端 A', exact: true })).toBeVisible();
  await expect(page.locator('.session-item')).toHaveCount(1);
});

test('a running manual terminal blocks project changes, new chat and keyboard navigation', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    type Json = Record<string, unknown>;
    const w = window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> }; __finishProjectTerminal: () => void };
    const invoke = w.__TAURI_INTERNALS__.invoke.bind(w.__TAURI_INTERNALS__);
    w.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd !== 'stream_tool') return invoke(cmd, args);
      return new Promise(resolve => {
        w.__finishProjectTerminal = () => {
          (args?.onEvent as { onmessage: (event: Json) => void }).onmessage({ type: 'stream_ended' });
          resolve({ error: null, result: { exit_code: 0, cancelled: false, output_complete: true } });
        };
      });
    };
  });
  await page.getByRole('button', { name: '终端', exact: true }).click();
  await page.getByRole('textbox', { name: '终端命令', exact: true }).fill('TEST_FIXTURE long-running command');
  await page.getByRole('textbox', { name: '终端命令', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: '停止终端命令', exact: true })).toBeVisible();
  await expect(page.locator('.project-item').filter({ hasText: '项目 B' })).toBeDisabled();
  await page.getByRole('button', { name: /新会话/ }).click();
  await expect(page.getByRole('alert')).toContainText('请先停止当前任务或终端命令');
  await page.keyboard.press('Control+n');
  await expect(page.locator('.workspace-path')).toHaveText(a);
  await page.getByRole('button', { name: '管理项目 项目 A', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: '移除项目', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as unknown as { __finishProjectTerminal: () => void }).__finishProjectTerminal());
  await expect(page.getByRole('button', { name: '停止终端命令', exact: true })).toHaveCount(0);
  await page.locator('.project-item').filter({ hasText: '项目 B' }).click();
  await expect(page.locator('.workspace-path')).toHaveText(b);
});

test('failed removal stays visible with its binding intact and can be retried', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    type Json = Record<string, unknown>;
    const w = window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> } };
    const invoke = w.__TAURI_INTERNALS__.invoke.bind(w.__TAURI_INTERNALS__);
    let rejectOnce = true;
    w.__TAURI_INTERNALS__.invoke = (cmd, args = {}) => {
      if (cmd === 'command' && (args.request as Json)?.action === 'remove_project' && rejectOnce) { rejectOnce = false; return Promise.reject(new Error('TEST_FIXTURE: task started on another window')); }
      return invoke(cmd, args);
    };
  });
  await menu(page, '项目 A', '移除项目');
  await page.getByRole('dialog').getByRole('button', { name: '移除项目', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('task started on another window');
  await expect(page.locator('.workspace-path')).toHaveText(a);
  await expect(page.getByRole('button', { name: '管理项目 项目 A', exact: true })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: '移除项目', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.workspace-path')).toHaveCount(0);
});

test('draft messages, images, permissions and terminal input stay with their execution binding', async ({ page }) => {
  await setup(page);
  const msg = page.getByLabel('消息', { exact: true });
  const cmd = page.getByLabel('终端命令', { exact: true });
  const mode = page.getByRole('button', { name: '模型只读', exact: true });
  const select = async (name: string) => page.locator('.project-item').filter({ hasText: name }).click();
  await msg.fill('only A');
  await mode.click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'only-a.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZKsAAAAASUVORK5CYII=', 'base64'),
  });
  await expect(page.locator('.attachment-chip')).toBeVisible();
  await page.getByRole('button', { name: '终端', exact: true }).click();
  await cmd.fill('git status');
  for (const name of ['项目 B', '远端 A']) {
    await select(name);
    await expect(msg).toHaveValue('');
    await expect(cmd).toHaveValue('');
    await expect(mode).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.attachment-chip')).toHaveCount(0);
    await msg.fill(name);
  }
  await select('项目 A');
  await expect(msg).toHaveValue('only A');
  await expect(cmd).toHaveValue('git status');
  await expect(mode).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.attachment-chip')).toContainText('only-a.png');
  await select('项目 B');
  await expect(msg).toHaveValue('项目 B');
  await page.getByRole('button', {name:'发送', exact:true}).click();
  await expect(page.locator('.message.user')).toContainText('项目 B');
  expect(JSON.stringify((await ipcCalls(page)).filter(c=>c.cmd==='stream_turn'))).not.toContain('data:image');
});

test('startup failure and retry cannot expose a writable placeholder configuration', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = a;
  config.connections[0].model = 'PREVIOUS_MODEL';
  await installDesktopFixture(page, { config });
  await page.addInitScript(() => {
    const w = window as any;
    const original = w.__TAURI_INTERNALS__.invoke;
    let failed = false;
    const delay = new Promise<void>(resolve => { w.finishLoad = () => { failed = true; resolve(); }; });
    w.__TAURI_INTERNALS__.invoke = async (cmd: string, args: any) => {
      if (args?.request?.action === 'snapshot' && !failed) {
        await delay;
        throw new Error('offline');
      }
      return original(cmd, args);
    };
  });
  await page.goto('/');
  await expect(page.getByText('正在读取本机设置…')).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.locator('.settings-modal')).toHaveCount(0);
  await page.evaluate(() => (window as any).finishLoad());
  await page.getByRole('button', {name:'重新读取'}).click();
  await page.locator('.settings-nav').click();
  await expect(page.getByLabel('模型 ID',{exact:true})).toHaveValue('PREVIOUS_MODEL');
  expect((await ipcCalls(page)).some(c => (c.args.request as any)?.action==='save_settings')).toBe(false);
});

test('parking a draft and recovering a failed turn never redispatch a request', async ({ page }) => {
  await setup(page);
  const msg = page.getByRole('textbox', { name: '消息', exact: true });
  await msg.fill('first');
  await page.getByRole('button', { name: '保留草稿并另起空白' }).click();
  await expect(msg).toHaveValue('');
  await msg.fill('second');
  await page.getByRole('button', { name: '切回另一份草稿' }).click();
  await expect(msg).toHaveValue('first');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page.getByRole('button', { name: '恢复为草稿' }).click();
  await expect(msg).toHaveValue('first');
  await page.getByRole('button', { name: '新会话', exact: true }).click();
  await expect(msg).toHaveValue('second');
  expect((await ipcCalls(page)).filter(c => c.cmd === 'stream_turn')).toHaveLength(1);
});

test('initial model setup checks discovery and returns to the original draft without sending', async ({ page }) => {
  await installDesktopFixture(page, { config: { ...baseConfig, workspace: a } });
  await page.goto('/');
  const msg = page.getByRole('textbox', { name: '消息', exact: true });
  await msg.fill('keep this');
  await page.getByRole('button', { name: '下一步 · 配置模型' }).click();
  await page.getByLabel('模型 ID', { exact: true }).fill('gemma-heretic-i1');
  await page.getByRole('button', { name: '验证并用于新会话' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(msg).toHaveValue('keep this');
  await expect(page.getByRole('button', { name: '发送', exact: true })).toBeEnabled();
  const calls = await ipcCalls(page);
  expect(calls.some(c => c.cmd === 'stream_turn')).toBeFalsy();
  expect(calls.filter(c => (c.args.request as any)?.action === 'save_settings')).toHaveLength(1);
});
