import type { Page } from '@playwright/test';
import { test, expect, installDesktopFixture, screenshot } from './fixtures';

type Mode =
  | 'available'
  | 'current'
  | 'error'
  | 'download-error'
  | 'interrupted'
  | 'offline'
  | 'recheck-error'
  | 'install-error'
  | 'restart-error'
  | 'slow-error';
async function updateFixture(page: Page, mode: Mode) {
  await installDesktopFixture(page, { projects: [] });
  await page.goto('/');
  await page.evaluate(mode => {
    type Json = Record<string, unknown>;
    const target = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> };
      __UPDATE_TEST_CALLS__: string[];
      __UPDATE_TEST_CHECK_ARGS__: Json[];
      __UPDATE_TEST_REJECT__: () => void;
    };
    const original = target.__TAURI_INTERNALS__.invoke.bind(target.__TAURI_INTERNALS__);
    const calls: string[] = [];
    const checkArgs: Json[] = [];
    target.__UPDATE_TEST_CALLS__ = calls;
    target.__UPDATE_TEST_CHECK_ARGS__ = checkArgs;
    target.__TAURI_INTERNALS__.invoke = async (cmd, args = {}) => {
      if (cmd === 'plugin:updater|check') {
        calls.push(cmd);
        checkArgs.push(args);
        if (mode === 'error' || (mode === 'recheck-error' && checkArgs.length > 1))
          throw new Error('TEST_FIXTURE update endpoint unavailable');
        if (mode === 'slow-error')
          return new Promise((_resolve, reject) => {
            target.__UPDATE_TEST_REJECT__ = () => reject(new Error('TEST_FIXTURE delayed check failed'));
          });
        return mode === 'current'
          ? null
          : { rid: 31, currentVersion: '0.3.1', version: '0.3.2', rawJson: {} };
      }
      if (cmd === 'plugin:updater|download') {
        calls.push(cmd);
        if (mode === 'offline' || (mode === 'interrupted' && calls.filter(item => item === cmd).length === 1))
          throw new Error('connection reset by peer');
        if (mode === 'download-error') throw new Error('TEST_FIXTURE signature verification failed');
        return 32;
      }
      if (cmd === 'plugin:updater|install' && mode === 'install-error') {
        calls.push(cmd);
        throw new Error('TEST_FIXTURE installation failed');
      }
      if (cmd === 'plugin:process|restart' && mode === 'restart-error') {
        calls.push(cmd);
        throw new Error('TEST_FIXTURE restart failed');
      }
      if (
        cmd === 'prepare_app_update' ||
        cmd === 'cancel_app_update' ||
        cmd === 'plugin:updater|install' ||
        cmd === 'plugin:process|restart' ||
        cmd === 'plugin:resources|close'
      ) {
        calls.push(cmd);
        return null;
      }
      return original(cmd, args);
    };
  }, mode);
}
const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __UPDATE_TEST_CALLS__: string[] }).__UPDATE_TEST_CALLS__);
const checkArgs = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __UPDATE_TEST_CHECK_ARGS__: Array<{ headers?: Array<[string, string]> }> })
        .__UPDATE_TEST_CHECK_ARGS__,
  );

async function manualCheck(page: Page) {
  await expect(page.locator('.update-trigger')).toHaveCount(0);
  await page.getByRole('button', { name: /设置与连接/ }).click();
  await page.getByRole('button', { name: '版本与控制' }).click();
  const updates = page.getByRole('region', { name: '检查应用更新' });
  await updates.getByRole('button', { name: '检查更新', exact: true }).click();
  return updates;
}

test('startup check announces an update without installing it', async ({ page }) => {
  await updateFixture(page, 'available');
  const panel = page.getByRole('region', { name: '应用更新' });
  await expect(panel).toContainText('0.3.2', { timeout: 7000 });
  await expect(panel.getByRole('button', { name: '下载并安装' })).toBeVisible();
  expect(await calls(page)).toEqual(['plugin:updater|check']);
  await screenshot(page, 'update-available');
});

test('a downloaded update waits for unsent input before installing and restarting', async ({ page }) => {
  await updateFixture(page, 'available');
  await expect(page.getByRole('button', { name: '发现更新' })).toBeVisible({ timeout: 7500 });
  const panel = page.getByRole('region', { name: '应用更新' });
  await expect(panel).toContainText('0.3.2');
  const input = page.getByRole('textbox', { name: '消息', exact: true });
  await input.fill('尚未发送');
  await panel.getByRole('button', { name: '下载并安装' }).click();
  await expect(panel).toContainText('请先处理「新会话」中未提交的消息');
  expect(await calls(page)).toEqual(['plugin:updater|check', 'plugin:updater|download']);
  await input.fill('');
  await panel.getByRole('button', { name: '安装并重启' }).click();
  await expect
    .poll(() => calls(page))
    .toEqual([
      'plugin:updater|check',
      'plugin:updater|download',
      'prepare_app_update',
      'plugin:updater|install',
      'plugin:process|restart',
    ]);
});

test('a failed download never installs or claims success', async ({ page }) => {
  await updateFixture(page, 'download-error');
  await expect(page.getByRole('button', { name: '发现更新' })).toBeVisible({ timeout: 7500 });
  const panel = page.getByRole('region', { name: '应用更新' });
  await panel.getByRole('button', { name: '下载并安装' }).click();
  await expect(panel).toContainText('下载失败');
  await expect(panel).not.toContainText('更新已安装');
  expect(await calls(page)).toEqual(['plugin:updater|check', 'plugin:updater|download']);
});

test('manual checks distinguish a current version from an unavailable endpoint', async ({ page }) => {
  await updateFixture(page, 'current');
  await manualCheck(page);
  await expect(page.getByRole('region', { name: '检查应用更新' })).toContainText('当前已是最新版本');
});

test('manual check errors remain visible instead of reporting a current version', async ({ page }) => {
  await updateFixture(page, 'error');
  await manualCheck(page);
  const panel = page.getByRole('region', { name: '检查应用更新' });
  await expect(panel).toContainText('TEST_FIXTURE update endpoint unavailable');
  await expect(panel).not.toContainText('当前已是最新版本');
});

test('opening a background check shows its eventual error', async ({ page }) => {
  await updateFixture(page, 'slow-error');
  await expect.poll(() => calls(page), { timeout: 7000 }).toEqual(['plugin:updater|check']);
  await manualCheck(page);
  const panel = page.getByRole('region', { name: '检查应用更新' });
  await expect(panel).toContainText('正在检查更新');
  await page.evaluate(() =>
    (window as unknown as { __UPDATE_TEST_REJECT__: () => void }).__UPDATE_TEST_REJECT__(),
  );
  await expect(panel).toContainText('TEST_FIXTURE delayed check failed');
});

test('settings shows the running version and checks for updates', async ({ page }) => {
  await updateFixture(page, 'current');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const settings = page.getByRole('dialog', { name: '设置与连接' });
  await settings.getByRole('button', { name: '版本与控制' }).click();
  await expect(settings.getByRole('region', { name: '当前版本' })).toContainText('v0.3.2');
  const updates = settings.getByRole('region', { name: '检查应用更新' });
  await updates.getByRole('button', { name: '检查更新', exact: true }).click();
  await expect(updates).toContainText('当前已是最新版本');
  expect(await calls(page)).toEqual(['plugin:updater|check']);
});

test('an update can be installed from clean settings', async ({ page }) => {
  await updateFixture(page, 'available');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const settings = page.getByRole('dialog', { name: '设置与连接' });
  await settings.getByRole('button', { name: '版本与控制' }).click();
  const updates = settings.getByRole('region', { name: '检查应用更新' });
  await updates.getByRole('button', { name: '检查更新', exact: true }).click();
  await updates.getByRole('button', { name: '下载并安装' }).click();
  await expect
    .poll(() => calls(page))
    .toEqual([
      'plugin:updater|check',
      'plugin:updater|download',
      'prepare_app_update',
      'plugin:updater|install',
      'plugin:process|restart',
    ]);
  await expect(settings).toBeHidden();
});

test('install from settings waits for unsaved settings without redownloading', async ({ page }) => {
  await updateFixture(page, 'available');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const settings = page.getByRole('dialog', { name: '设置与连接' });
  await page.setViewportSize({ width: 1480, height: 940 });
  await settings.getByLabel('模型 ID').fill('unsaved-model');
  await settings.getByRole('button', { name: '版本与控制' }).click();
  const updates = settings.getByRole('region', { name: '检查应用更新' });
  await updates.getByRole('button', { name: '检查更新', exact: true }).click();
  await updates.getByRole('button', { name: '下载并安装' }).click();
  await expect(updates).toContainText('请先保存或取消未完成的设置');
  await expect(updates.getByRole('button', { name: '检查更新', exact: true })).toBeDisabled();
  await expect(page.getByRole('region', { name: '应用更新', exact: true })).toBeHidden();
  expect(await calls(page)).toEqual(['plugin:updater|check', 'plugin:updater|download']);
  await settings.getByRole('button', { name: '取消', exact: true }).click();
  await settings.getByRole('button', { name: '放弃修改', exact: true }).click();
  const panel = page.getByRole('region', { name: '应用更新' });
  await panel.getByRole('button', { name: '安装并重启' }).click();
  await expect
    .poll(() => calls(page))
    .toEqual([
      'plugin:updater|check',
      'plugin:updater|download',
      'prepare_app_update',
      'plugin:updater|install',
      'plugin:process|restart',
    ]);
});

test('a pending update stays available after search and settings dialogs close', async ({ page }) => {
  await updateFixture(page, 'available');
  const panel = page.getByRole('region', { name: '应用更新', exact: true });
  await expect(page.getByRole('button', { name: '发现更新' })).toBeVisible({ timeout: 7500 });
  await expect(panel).toContainText('0.3.2');
  await page.getByRole('button', { name: /搜索与收藏/ }).click();
  await expect(panel).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: /设置与连接/ }).click();
  await expect(panel).toBeHidden();
  const settings = page.getByRole('dialog', { name: '设置与连接' });
  await settings.getByRole('button', { name: '取消', exact: true }).click();
  await expect(panel).toContainText('0.3.2');
  expect(await calls(page)).toEqual(['plugin:updater|check']);
});

test('a failed install releases the backend update guard', async ({ page }) => {
  await updateFixture(page, 'install-error');
  await expect(page.getByRole('button', { name: '发现更新' })).toBeVisible({ timeout: 7500 });
  const panel = page.getByRole('region', { name: '应用更新' });
  await panel.getByRole('button', { name: '下载并安装' }).click();
  await expect(panel).toContainText('安装失败');
  expect(await calls(page)).toEqual([
    'plugin:updater|check',
    'plugin:updater|download',
    'prepare_app_update',
    'plugin:updater|install',
    'cancel_app_update',
  ]);
});

test('manual checks send cache-bypass headers while background checks do not', async ({ page }) => {
  await updateFixture(page, 'current');
  await expect.poll(() => calls(page), { timeout: 7000 }).toEqual(['plugin:updater|check']);
  expect((await checkArgs(page))[0]?.headers).toBeUndefined();
  await manualCheck(page);
  await expect(page.getByRole('region', { name: '检查应用更新' })).toContainText('当前已是最新版本');
  const args = await checkArgs(page);
  expect(args).toHaveLength(2);
  expect(args[1]?.headers).toEqual(
    expect.arrayContaining([
      ['cache-control', 'no-cache'],
      ['pragma', 'no-cache'],
    ]),
  );
});

test('an installed update awaiting manual restart blocks redundant checks', async ({ page }) => {
  await updateFixture(page, 'restart-error');
  await expect(page.getByRole('button', { name: '发现更新' })).toBeVisible({ timeout: 7500 });
  const panel = page.getByRole('region', { name: '应用更新' });
  await panel.getByRole('button', { name: '下载并安装' }).click();
  await expect(panel).toContainText('更新已安装，但未能自动重启');
  const trigger = page.getByRole('button', { name: '待重启更新' });
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(panel).toBeHidden();
  await trigger.click();
  await expect(panel).toContainText('更新已安装，但未能自动重启');
  expect(await calls(page)).toEqual([
    'plugin:updater|check',
    'plugin:updater|download',
    'prepare_app_update',
    'plugin:updater|install',
    'plugin:process|restart',
  ]);
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const settings = page.getByRole('dialog', { name: '设置与连接' });
  await settings.getByRole('button', { name: '版本与控制' }).click();
  await expect(
    settings
      .getByRole('region', { name: '检查应用更新' })
      .getByRole('button', { name: '检查更新', exact: true }),
  ).toBeDisabled();
});

test('only transient download errors retry once before installation', async ({ page }) => {
  await updateFixture(page, 'interrupted');
  const section = await manualCheck(page);
  await section.getByRole('button', { name: '下载并安装' }).click();
  await expect(section).toContainText('下载连接中断');
  await expect
    .poll(() => calls(page))
    .toEqual([
      'plugin:updater|check',
      'plugin:updater|download',
      'plugin:updater|download',
      'prepare_app_update',
      'plugin:updater|install',
      'plugin:process|restart',
    ]);
});

test('two consecutive interruptions return control without attempting an install', async ({ page }) => {
  await updateFixture(page, 'offline');
  const section = await manualCheck(page);
  await section.getByRole('button', { name: '下载并安装' }).click();
  await expect(section).toContainText('下载失败');
  await expect(section.getByRole('button', { name: '下载并安装' })).toBeEnabled();
  expect(await calls(page)).toEqual([
    'plugin:updater|check',
    'plugin:updater|download',
    'plugin:updater|download',
  ]);
});

test('manual recheck failure keeps the previously available update usable', async ({ page }) => {
  await updateFixture(page, 'recheck-error');
  const section = await manualCheck(page);
  await expect(section).toContainText('0.3.2');
  await section.getByRole('button', { name: '检查更新', exact: true }).click();
  await expect(section).toContainText('endpoint unavailable');
  await expect(section.getByRole('button', { name: '下载并安装' })).toBeEnabled();
});
