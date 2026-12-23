import type { Page } from '@playwright/test';
import { baseConfig, expect, installDesktopFixture, ipcCalls, test } from './fixtures';
import { DEFAULT_APPEARANCE } from '../../apps/desktop/src/appearance';
import type { Json, Session } from '../../apps/desktop/src/types';

const session: Session = {
  id: 'latest', title: '排查保存流程', workspace: '/project', deviceId: 'local',
  connectionId: 'lmstudio', createdAt: '2026-12-01', updatedAt: '2026-12-01',
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const draft = (page: Page) => page.getByRole('textbox', { name: '消息', exact: true });
const narrow = { width: 1050, height: 680 };

async function open(page: Page, content = '', large = false, fileContent = 'one') {
  const config = structuredClone(baseConfig);
  config.connections[0].model = 'gemma';
  config.workspace = session.workspace;
  if (large) config.appearance = { ...DEFAULT_APPEARANCE, fontSize: 18 };
  await installDesktopFixture(page, { config, sessions: [session] });
  await page.goto('/');
  await expect(draft(page)).toBeVisible();
  await page.evaluate(({ content, session, fileContent }) => {
    const bridge = (window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Json) => Promise<unknown> };
    }).__TAURI_INTERNALS__;
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (cmd, args = {}) => {
      const r = args.request as Json;
      if (cmd === 'command' && r.action === 'load_session') {
        return { session, events: [{ kind: 'message', seq: 5, payload: { role: 'assistant', content } }] };
      }
      if (cmd === 'command' && r.action === 'execute_tool') {
        if (r.name === 'file_list') return { entries: [{ path: 'notes.ts' }], offset: 0, has_more: false };
        if (r.name === 'file_read') return { content: fileContent, sha256: 'a'.repeat(64), raw: true, has_more: false };
      }
      return invoke(cmd, args);
    };
  }, { content, session, fileContent });
  if (content) {
    await page.locator('.sidebar').getByRole('button', { name: session.title }).click();
    await expect(page.locator('.message.assistant')).toBeVisible();
  }
}

test('专注模式保留编辑器和草稿，帮助与上下文菜单优先响应 Escape', async ({ page }) => {
  await page.setViewportSize(narrow);
  await open(page);
  await button(page, '显示详情').click();
  await button(page, 'notes.ts').click();
  const editor = page.getByLabel('文件编辑器');
  await editor.fill('未保存内容');
  await draft(page).fill('先保留草稿');
  await page.keyboard.press('Control+Shift+e');
  await expect(editor).toBeHidden();
  await expect(draft(page)).toBeFocused();
  await expect(button(page, '退出专注模式')).toBeVisible();
  await page.keyboard.press('Control+/');
  const help = page.getByRole('dialog', { name: '键盘快捷键' });
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  const add = button(page, '添加上下文');
  await add.press('ArrowDown');
  await expect(button(page, '引用项目文件')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(button(page, '引用历史消息')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
  await expect(button(page, '退出专注模式')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue('未保存内容');
  await expect(draft(page)).toHaveValue('先保留草稿');
});

test('拖动和键盘调节详情宽度，窄屏限制不会覆盖偏好，支持恢复默认', async ({ page }) => {
  const wide = { width: 1480, height: 900 };
  await page.setViewportSize(wide);
  await open(page);
  const bar = page.getByRole('separator', { name: '调整详情宽度' });
  const width = async () => Number(await bar.getAttribute('aria-valuenow'));
  await expect(bar).toBeVisible();
  const initial = await width();
  const box = (await bar.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  await page.mouse.move(x, box.y + 160);
  await page.mouse.down();
  await page.mouse.move(x - 100, box.y + 160, { steps: 8 });
  await page.mouse.up();
  await expect.poll(width).toBe(initial + 100);
  await bar.press('Shift+ArrowLeft');
  await expect.poll(width).toBe(initial + 164);
  await page.reload();
  await expect.poll(width).toBe(initial + 164);
  await page.setViewportSize(narrow);
  await button(page, '显示详情').click();
  await expect.poll(width).toBeLessThan(initial + 164);
  expect(await page.locator('.conversation-scroll').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(450);
  await page.setViewportSize(wide);
  await expect.poll(width).toBe(initial + 164);
  await bar.press('Home');
  await expect.poll(width).toBe(288);
  await bar.press('Enter');
  await expect.poll(width).toBe(initial);
});

test('大字号开关详情跟随最新消息，手动上翻后保留阅读位置', async ({ page }) => {
  await page.setViewportSize(narrow);
  await open(page, '先写入本地文件，再将最新版本加入同步队列，网络恢复后继续同步。\n\n'.repeat(30), true);
  const pane = page.locator('.conversation-scroll');
  const remaining = () => pane.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
  await expect.poll(remaining).toBeLessThan(2);
  await button(page, '显示详情').click();
  await expect.poll(remaining).toBeLessThan(2);
  await pane.evaluate(el => { el.scrollTop = 80; });
  await expect(button(page, '回到最新')).toBeVisible();
  await button(page, '隐藏详情').click();
  await expect.poll(remaining).toBeGreaterThan(200);
  await button(page, '回到最新').click();
  await expect.poll(remaining).toBeLessThan(2);
});

test('图片在本地预览，关闭后草稿和原附件完整，无模型请求', async ({ page }) => {
  await open(page);
  await draft(page).fill('保留内容');
  const calls = await ipcCalls(page);
  await page.getByLabel('选择图片').setInputFiles({
    name: 'sample.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=', 'base64'),
  });
  const preview = button(page, '预览图片 sample.png');
  await preview.click();
  const dialog = page.getByRole('dialog', { name: '图片预览' });
  await expect(dialog.getByRole('img', { name: 'sample.png' })).toHaveJSProperty('naturalWidth', 1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(preview).toBeVisible();
  await expect(draft(page)).toHaveValue('保留内容');
  await button(page, '移除图片 sample.png').click();
  await expect(preview).toBeHidden();
  expect((await ipcCalls(page)).slice(calls.length).filter(c => c.cmd === 'stream_turn')).toHaveLength(0);
});

test('代码高亮只输出文本与标记，换行和复制保留源码，未知语言及超长行回退', async ({ page }) => {
  const source = 'const text = "<img src=x onerror=alert(1)>" + "' + 'a'.repeat(250) + '";';
  const fenced = (language: string, code: string) => ['~~~' + language, code, '~~~'].join('\n');
  await open(page, [fenced('ts', source), fenced('unknown', source), fenced('ts', 'b'.repeat(1600))].join('\n\n'));
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text: string) => { document.body.dataset.copied = text; } },
  }));
  const blocks = page.locator('.code-block');
  await expect(blocks).toHaveCount(3);
  const first = blocks.first();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator('.hljs-keyword')).toHaveText('const');
  await expect(blocks.locator('img')).toHaveCount(0);
  await expect(blocks.nth(1).locator('code span')).toHaveCount(0);
  await expect(blocks.nth(2).locator('code span')).toHaveCount(0);
  const wrap = first.getByRole('button', { name: '代码自动换行' });
  await wrap.click();
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  await expect(first.locator('pre')).toHaveCSS('white-space', 'pre-wrap');
  await first.getByRole('button', { name: '复制代码' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', source);
});

test('搜索支持按方向键往返、跳过输入法选词、按回车打开会话', async ({ page }) => {
  await page.setViewportSize(narrow);
  const second = { ...session, id: 'second', title: '定位异常日志' };
  await installDesktopFixture(page, { config: { ...baseConfig, workspace: session.workspace }, sessions: [session, second] });
  await page.goto('/');
  await expect(draft(page)).toBeVisible();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('searchbox', { name: '搜索会话标题' });
  await expect(search).toBeFocused();
  const rows = page.locator('.find-session');
  await expect(rows).toHaveCount(2);
  await search.dispatchEvent('keydown', { key: 'ArrowDown', isComposing: true });
  await expect(search).toBeFocused();
  await search.press('ArrowDown');
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(search).toBeFocused();
  await search.press('ArrowUp');
  await expect(rows.last()).toBeFocused();
  const title = await rows.last().locator('strong').innerText();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.breadcrumb strong')).toHaveText(title);
});

test('一万行草稿跳转后行号与光标同步，越界输入和取消不改变文件', async ({ page }) => {
  await page.setViewportSize(narrow);
  const long = '你好🙂 Test\n'.repeat(10_000);
  await open(page, '', true, long);
  await button(page, '显示详情').click();
  await button(page, 'notes.ts').click();
  const editor = page.getByLabel('文件编辑器');
  await editor.focus();
  await editor.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
  await editor.press('x');
  await editor.press('Control+g');
  const target = page.getByRole('spinbutton', { name: '目标行号' });
  await expect(target).toHaveAttribute('max', '10001');
  await target.fill('12000');
  await target.press('Enter');
  await expect(target).toBeVisible();
  await target.fill('8600');
  await target.press('Enter');
  await expect(editor).toBeFocused();
  await expect(editor).toHaveJSProperty('selectionStart', '你好🙂 Test\n'.length * 8599 + 1);
  const location = button(page, '跳转到行');
  await expect(location).toContainText('行 8600 · 列 1');
  const numbers = page.locator('.editor-gutter pre');
  await expect(numbers).toContainText('8600');
  expect((await numbers.innerText()).split('\n').length).toBeLessThan(50);
  await location.click();
  await expect(target).toHaveValue('8600');
  await target.fill('45');
  await target.press('Escape');
  await expect(editor).toBeFocused();
  await expect(location).toContainText('行 8600 · 列 1');
  await editor.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(numbers).toContainText('10001');
  expect(await editor.inputValue()).toBe('x' + long);
});

test('大段多行输入保留纯文本、末尾换行和原生撤销重做，不触发发送', async ({ page }) => {
  await page.setViewportSize(narrow);
  await open(page);
  await button(page, '显示详情').click();
  await button(page, 'notes.ts').click();
  const content = '\n  <button>保持文本</button> &amp;\t你好🙂  \n'.repeat(550);
  for (const field of [draft(page), page.getByLabel('文件编辑器')]) {
    const original = await field.inputValue();
    await field.focus();
    await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
    await page.keyboard.insertText(content);
    expect(await field.inputValue()).toBe(content + original);
    await expect(page.getByRole('button', { name: '保持文本' })).toHaveCount(0);
    expect(await page.evaluate(() => document.execCommand('undo'))).toBe(true);
    expect(await field.inputValue()).toBe(original);
    expect(await page.evaluate(() => document.execCommand('redo'))).toBe(true);
    expect(await field.inputValue()).toBe(content + original);
  }
  expect((await ipcCalls(page)).some(c => c.cmd === 'stream_turn')).toBe(false);
});

test('项目和会话操作支持方向键与 Home、End，关闭时焦点返回触发按钮', async ({ page }) => {
  const project = { ...session, name: '文档', id: 'docs' };
  await installDesktopFixture(page, { projects: [project], sessions: [session] });
  await page.goto('/');
  for (const trigger of [button(page, '管理项目 文档'), button(page, '会话操作')]) {
    await trigger.press('ArrowDown');
    const options = page.getByRole('menuitem');
    await expect(options.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(options.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(options.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(options.last()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(options).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test('窄窗口下超长项目名优先显示，装饰图不会覆盖标题或挤出消息区', async ({ page }) => {
  await page.setViewportSize(narrow);
  const config = structuredClone(baseConfig);
  config.connections[0].model = 'gemma';
  config.appearance = { ...DEFAULT_APPEARANCE, fontSize: 18 };
  config.workspace = '/Users/test/' + '超长名称-Production'.repeat(9) + '-v016';
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await button(page, '显示详情').click();
  const intro = page.locator('.project-intro');
  const heading = intro.getByRole('heading');
  await expect(heading).toHaveAttribute('title', config.workspace);
  const layout = await intro.evaluate(node => {
    const text = node.querySelector('h1')!.getBoundingClientRect();
    const art = node.querySelector('.welcome-art')!.getBoundingClientRect();
    return { gap: art.left - text.right, width: text.width, overflow: node.scrollWidth - node.clientWidth };
  });
  expect(layout.width).toBeGreaterThan(250);
  expect(layout.gap).toBeGreaterThanOrEqual(-1);
  expect(layout.overflow).toBeLessThanOrEqual(1);
  await expect(draft(page)).toHaveAttribute('placeholder', /超长名称-P…-v016$/);
});
