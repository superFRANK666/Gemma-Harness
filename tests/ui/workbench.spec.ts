import { test, expect, baseConfig, installDesktopFixture, ipcCalls, nativeDiscovery, screenshot } from './fixtures';

test('browser preview shows an honest disconnected empty state', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('开始使用 Harness');
  await expect(page.getByText('桌面界面预览', { exact: false })).toBeVisible();
  await expect(page.getByText('模型未配置', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '发送', exact: true })).toBeDisabled();
  await expect(page.locator('.brand')).toHaveText('harness');
  await expect(page.locator('.project-item')).toHaveCount(0);
  await expect(page.locator('.session-list')).toBeEmpty();
  await expect(page.locator('.composer-area')).not.toContainText(/就绪|Enter|换行/);
  await expect(page.locator('.composer-status')).toBeEmpty();
  await screenshot(page, 'workbench');
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('这是一条预览测试消息');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('当前为界面预览');
  await expect(page.locator('.composer-status')).not.toContainText('回复已结束');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('empty desktop project and session lists have no placeholder text', async ({ page }) => {
  await installDesktopFixture(page, { projects: [] });
  await page.goto('/');
  await expect(page.getByLabel('项目列表')).toBeEmpty();
  await expect(page.locator('.session-list')).toBeEmpty();
  await expect(page.getByRole('button', { name: '打开项目' })).toBeVisible();
});

test('all settings tabs render in browser preview without claiming backend success', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog', { name: '设置与连接', exact: true });
  const checks = [
    { tab: '模型与推理', text: '实际加载上下文', image: 'settings-models' },
    { tab: '执行设备', text: '一次性配对串', image: 'settings-devices' },
    { tab: '工具与扩展', text: '原生桌面控制', image: 'settings-tools' },
    { tab: '版本与控制', text: '桌面应用中可查看', image: 'settings-version' },
  ];
  for (const check of checks) {
    await dialog.getByRole('button', { name: check.tab, exact: true }).click();
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(check.tab);
    await expect(dialog.getByText(check.text, { exact: false }).first()).toBeVisible();
    await screenshot(page, check.image);
    if (check.tab === '模型与推理') {
      await dialog.getByRole('button', { name: /加载本地模型/ }).click();
      await expect(dialog.getByText('模型 GGUF 文件', { exact: false }).first()).toBeVisible();
      await screenshot(page, 'settings-engine');
    }
  }
  await dialog.getByRole('button', { name: '保存设置', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('请在桌面应用中使用此功能');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.diagnostic-report')).toHaveCount(0);
});

test('discovery uses the actual provider response shape and loaded instance context', async ({ page }) => {
  await installDesktopFixture(page, { discovery: nativeDiscovery });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '发现模型', exact: true }).click();
  await expect(dialog.getByRole('textbox', { name: '模型 ID', exact: true })).toHaveValue('gemma-heretic-i1');
  await expect(dialog.getByRole('combobox', { name: '上下文长度' })).toContainText('12K · 12,288 token');
  await expect(dialog.getByRole('combobox', { name: '上下文长度' })).not.toContainText('256K');
  await expect(dialog.locator('.discovered-models button')).toHaveCount(1);
});

test('an unloaded model does not substitute its theoretical context limit', async ({ page }) => {
  const discovery = {
    models: { object: 'list', data: [{ id: 'gemma-offline', max_context_length: 262144 }] },
    native: { status: 'unavailable', message: 'TEST_FIXTURE: native API absent' },
  };
  await installDesktopFixture(page, { discovery });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '发现模型', exact: true }).click();
  await expect(dialog.getByRole('textbox', { name: '模型 ID', exact: true })).toHaveValue('gemma-offline');
  await expect(dialog.getByRole('combobox', { name: '上下文长度' })).toContainText('8K · 8,192 token');
});

test('selecting a second loaded instance preserves its own id and context', async ({ page }) => {
  const discovery = structuredClone(nativeDiscovery);
  discovery.models.data = [
    { id: 'gemma-instance-a', object: 'model', owned_by: 'local' },
    { id: 'gemma-instance-b', object: 'model', owned_by: 'local' },
  ];
  discovery.native.data.models[0].loaded_instances = [
    { id: 'gemma-instance-a', config: { context_length: 8192, parallel: 1 } },
    { id: 'gemma-instance-b', config: { context_length: 16384, parallel: 1 } },
  ];
  await installDesktopFixture(page, { discovery });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '发现模型', exact: true }).click();
  await expect(dialog.locator('.discovered-models button')).toHaveCount(2);
  await dialog.locator('.discovered-models button').nth(1).click();
  await expect(dialog.getByRole('textbox', { name: '模型 ID', exact: true })).toHaveValue('gemma-instance-b');
  await expect(dialog.getByRole('combobox', { name: '上下文长度' })).toContainText('16K · 16,384 token');
});

test('failed diagnostics retain failed and untested capability states', async ({ page }) => {
  await installDesktopFixture(page);
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: '模型 ID', exact: true }).fill('gemma-heretic-i1');
  await dialog.getByRole('button', { name: '保存并运行诊断', exact: true }).click();
  const report = dialog.locator('.diagnostic-report');
  await expect(report).toContainText('failed');
  await expect(report).toContainText('unknown');
  await expect(report).toContainText('"tested": false');
  await expect(report).not.toContainText('passed');
  const calls = await ipcCalls(page);
  const saved = calls.findIndex(call => (call.args.request as { action?: string })?.action === 'save_settings');
  const diagnosed = calls.findIndex(call => (call.args.request as { action?: string })?.action === 'diagnose');
  expect(saved).toBeGreaterThanOrEqual(0);
  expect(diagnosed).toBeGreaterThan(saved);
});

test('remote inference and remote execution settings save as separate selections', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/local-fixture-project';
  config.devices = [{ id: 'windows-agent', name: 'Windows 11 工作站', url: 'wss://192.168.1.20:45455', certificatePin: 'TEST_FIXTURE_ONLY' }];
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: '服务地址', exact: true }).fill('http://192.168.1.30:1234/v1');
  await dialog.getByRole('combobox', { name: '接口协议', exact: true }).selectOption('responses');
  await dialog.getByRole('textbox', { name: '模型 ID', exact: true }).fill('gemma-heretic-i1');
  await dialog.getByRole('button', { name: '执行设备', exact: true }).click();
  await dialog.getByRole('combobox', { name: '执行设备', exact: true }).selectOption('windows-agent');
  const workspace = dialog.getByPlaceholder('例如 C:\\Projects\\app 或 /home/user/project');
  await expect(workspace).toHaveValue('');
  await expect(dialog.getByRole('button', { name: '选择工作目录', exact: true })).toBeDisabled();
  await workspace.fill('C:\\Projects\\Harness');
  await dialog.getByRole('button', { name: '保存设置', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const saved = (await ipcCalls(page)).filter(call => (call.args.request as { action?: string })?.action === 'save_settings').at(-1);
  const savedConfig = (saved?.args.request as { config: typeof config }).config;
  expect(savedConfig.deviceId).toBe('windows-agent');
  expect(savedConfig.workspace).toBe('C:\\Projects\\Harness');
  expect(savedConfig.connections[0].baseUrl).toBe('http://192.168.1.30:1234/v1');
  expect(savedConfig.connections[0].protocol).toBe('responses');
  const initialTools=(await ipcCalls(page)).map(call=>call.args.request as { action?:string;name?:string }|undefined).filter(r=>r?.action==='execute_tool');
  expect(initialTools.map(r=>r?.name)).toEqual(['file_list','file_list']);
  await expect(page.locator('.statusbar-connection')).toContainText('gemma-heretic-i1');
  await expect(page.getByText('模型已连接', { exact: true })).toHaveCount(0);
  await screenshot(page, 'remote-workbench');
});

test('Tauri Channel failure events do not turn into a completed task', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = 'C:\\Projects\\Harness';
  config.connections[0].model = 'gemma-heretic-i1';
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: '消息', exact: true })).toHaveAttribute('placeholder', /Harness/);
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('运行一个连接测试');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.locator('.composer-status')).toContainText('执行失败');
  await expect(page.getByRole('alert')).toContainText('TEST_FIXTURE: backend unavailable');
  await expect(page.locator('.composer-status')).not.toContainText('回复已结束');
  expect((await ipcCalls(page)).filter(call => call.cmd === 'stream_turn')).toHaveLength(1);
});

test('image attachment and exact user whitespace reach the desktop stream', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/image-fixture';
  config.connections[0].model = 'gemma-4-fixture';
  await installDesktopFixture(page, { config, streamEvents: [{ type: 'turn_completed', status: 'completed' }] });
  await page.goto('/');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6n1cAAAAASUVORK5CYII=', 'base64');
  await page.locator('input[aria-label="选择图片"]').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText('fixture.png', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('  compare this\n');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect.poll(async () => (await ipcCalls(page)).filter(call => call.cmd === 'stream_turn').length).toBe(1);
  const request = (await ipcCalls(page)).find(call => call.cmd === 'stream_turn')!;
  expect(request.args.input).toBe('  compare this\n');
  expect((request.args.images as string[])[0]).toMatch(/^data:image\/png;base64,/);
});

test('thinking budget retry shows a separate status before the final answer', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/retry-fixture';
  config.connections[0].model = 'gemma-4-fixture';
  await installDesktopFixture(page, { config, streamEvents: [
    { type: 'reasoning_delta', text: 'first attempt' },
    { type: 'model_retry', reason: 'output_token_limit', previousOutputTokens: 2048, outputTokens: 4096 },
    { type: 'text_delta', text: 'final answer' },
    { type: 'assistant_completed', text: 'final answer' },
    { type: 'turn_completed', status: 'completed' },
  ] });
  await page.goto('/');
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('Think about this');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByText(/增加预算重试/)).toBeVisible();
  await expect(page.getByText('final answer', { exact: true })).toBeVisible();
  await expect(page.locator('.composer-status')).toContainText('回复已结束');
});

test('a failed tool diagnostic warning is visible alongside model text', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/warning-fixture';
  config.connections[0].model = 'gemma-4-fixture';
  await installDesktopFixture(page, { config, streamEvents: [
    { type: 'capability_warning', capability: 'tool_calling', message: 'TEST_FIXTURE diagnostic warning' },
    { type: 'text_delta', text: 'model text' },
    { type: 'assistant_completed', text: 'model text' },
    { type: 'capability_warning', capability: 'tool_not_run', message: 'TEST_FIXTURE no tool execution event' },
    { type: 'turn_completed', status: 'completed' },
  ] });
  await page.goto('/');
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('Run the tool');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByText('TEST_FIXTURE diagnostic warning', { exact: true })).toBeVisible();
  await expect(page.getByText('TEST_FIXTURE no tool execution event', { exact: true })).toBeVisible();
  await expect(page.getByText('model text', { exact: true })).toBeVisible();
  await expect(page.locator('.composer-status')).toContainText('需要核对');
});

test('a deleted file can be restored from the recorded operation', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/restore-fixture';
  config.connections[0].model = 'gemma-4-fixture';
  await installDesktopFixture(page, { config, streamEvents: [
    { type: 'tool_started', callId: 'delete-call', name: 'file_delete', arguments: '{"path":"old.txt"}', deviceId: 'local' },
    { type: 'tool_completed', callId: 'delete-call', name: 'file_delete', result: { deleted: true, path: 'old.txt', backup_artifact: 'TEST_FIXTURE', sha256: 'f'.repeat(64) } },
    { type: 'assistant_completed', text: 'Deleted.' },
    { type: 'turn_completed', status: 'completed' },
  ] });
  await page.goto('/');
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('Delete old.txt');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page.locator('.tool-card summary').filter({ hasText: 'file_delete' }).click();
  await page.getByRole('button', { name: '恢复删除的文件' }).click();
  await expect(page.getByText('已恢复 old.txt', { exact: true })).toBeVisible();
  const calls = await ipcCalls(page);
  const restore = calls.find(call => call.cmd === 'command' && (call.args.request as Record<string, unknown>)?.action === 'restore_deleted_file');
  expect(restore?.args.request).toMatchObject({ action: 'restore_deleted_file', sessionId: 'fixture-session', callId: 'delete-call' });
});

test('message shortcuts still insert a newline and send', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/keyboard-fixture';
  config.connections[0].model = 'gemma-fixture';
  await installDesktopFixture(page, { config, streamEvents: [{ type: 'turn_completed', status: 'completed' }] });
  await page.goto('/');
  const input = page.getByRole('textbox', { name: '消息', exact: true });
  await input.fill('第一行');
  await input.press('Shift+Enter');
  await input.pressSequentially('第二行');
  await expect(input).toHaveValue('第一行\n第二行');
  await input.press('Enter');
  await expect.poll(async () => (await ipcCalls(page)).filter(call => call.cmd === 'stream_turn').length).toBe(1);
  expect((await ipcCalls(page)).find(call => call.cmd === 'stream_turn')?.args.input).toBe('第一行\n第二行');
});

test('Gemma profile and thinking settings are saved together', async ({ page }) => {
  await installDesktopFixture(page);
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: '模型 ID', exact: true }).fill('gemma-4-fixture');
  await dialog.getByRole('combobox', { name: '接口协议' }).selectOption('chat_completions');
  await dialog.getByRole('combobox', { name: '模型系列' }).selectOption('gemma4');
  await dialog.getByRole('combobox', { name: '推理后端' }).selectOption('llama_cpp');
  await dialog.getByRole('combobox', { name: '思考模式' }).selectOption('on');
  await dialog.getByRole('spinbutton', { name: '单次最大输出 token' }).fill('3072');
  await dialog.getByRole('button', { name: '保存设置', exact: true }).click();
  const saved = (await ipcCalls(page)).filter(call => (call.args.request as { action?: string })?.action === 'save_settings').at(-1);
  const connection = (saved?.args.request as { config: { connections: { modelFamily?: string; backend?: string; thinkingMode?: string; maxOutputTokens?: number | null }[] } }).config.connections[0];
  expect(connection.modelFamily).toBe('gemma4');
  expect(connection.backend).toBe('llama_cpp');
  expect(connection.thinkingMode).toBe('on');
  expect(connection.maxOutputTokens).toBe(3072);
});

test('changing the model clears the previous Gemma profile and thinking mode', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.connections[0] = { ...config.connections[0], model: 'gemma-4-old', modelFamily: 'gemma4', backend: 'llama_cpp', thinkingMode: 'on' };
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: '模型 ID' }).fill('functiongemma-new');
  await expect(dialog.getByRole('combobox', { name: '模型系列' })).toHaveValue('auto');
  await expect(dialog.getByRole('combobox', { name: '思考模式' })).toHaveValue('auto');
});

test('restarting the managed engine drops stale model settings and oversized output limit', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.connections.push({ id: 'managed-llama', name: '内置 llama.cpp', baseUrl: 'http://127.0.0.1:1235', protocol: 'chat_completions', model: 'gemma-local', contextLength: 16384, modelFamily: 'gemma4', backend: 'llama_cpp', thinkingMode: 'on', maxOutputTokens: 8192 });
  config.engineConfig = { binaryPath: '/fixture/llama-server', modelPath: '/fixture/new.gguf', projectorPath: '', contextLength: 8192, port: 1235, gpuLayers: 0 };
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '内置 llama.cpp' }).click();
  await dialog.getByRole('button', { name: '保存并启动推理', exact: true }).click();
  await expect(dialog.locator('.diagnostic-report')).toContainText('test_fixture');
  await dialog.getByRole('button', { name: '保存设置', exact: true }).click();
  const saved = (await ipcCalls(page)).filter(call => (call.args.request as { action?: string })?.action === 'save_settings').at(-1);
  const managed = (saved?.args.request as { config: { connections: { id: string; modelFamily?: string; thinkingMode?: string; maxOutputTokens?: number | null }[] } }).config.connections.find(c => c.id === 'managed-llama');
  expect(managed?.modelFamily).toBe('auto');
  expect(managed?.thinkingMode).toBe('auto');
  expect(managed?.maxOutputTokens).toBeNull();
});

test('managed engine passes an explicitly selected chat template', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.engineConfig = { binaryPath: '/fixture/llama-server', modelPath: '/fixture/model.gguf', projectorPath: '', contextLength: 8192, port: 1235, gpuLayers: 0 };
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /加载本地模型/ }).click();
  await dialog.getByText('本地运行高级设置').click();
  await dialog.getByRole('textbox', { name: /自定义聊天模板 · 可选/ }).fill('/fixture/gemma4.jinja');
  await dialog.getByRole('button', { name: '保存并启动推理', exact: true }).click();
  await expect.poll(async () => (await ipcCalls(page)).some(call => (call.args.request as { action?: string })?.action === 'engine_start')).toBe(true);
  const start = (await ipcCalls(page)).find(call => (call.args.request as { action?: string })?.action === 'engine_start');
  expect((start?.args.request as { config: { chatTemplatePath: string } }).config.chatTemplatePath).toBe('/fixture/gemma4.jinja');
});

test('the desktop layout stays within a supported narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 760 });
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: '消息', exact: true })).toBeVisible();
  await expect(page.locator('.statusbar')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
  await page.getByRole('button', { name: /设置与连接/ }).click();
  const dialog = page.getByRole('dialog');
  const bounds = await dialog.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1120);
  await expect(dialog.getByRole('button', { name: '保存设置', exact: true })).toBeVisible();
  await screenshot(page, 'narrow-settings');
});

test('failed session creation restores the message and attachment without sending', async ({ page }) => {
  const config = structuredClone(baseConfig);
  config.workspace = '/tmp/draft';
  config.connections[0].model = 'fixture';
  await installDesktopFixture(page, { config });
  await page.goto('/');
  await expect(page.locator('.workspace-path')).toHaveText(config.workspace);
  await page.evaluate(() => {
    const ipc = (window as any).__TAURI_INTERNALS__;
    const invoke = ipc.invoke.bind(ipc);
    ipc.invoke = (cmd: string, args: any) => {
      if (args?.request?.action === 'create_session') throw new Error('无法创建测试会话');
      return invoke(cmd, args);
    };
  });
  const message = page.getByLabel('消息', { exact: true });
  await message.fill('保留我的草稿');
  await page.getByLabel('选择图片').setInputFiles({ name: 'draft.png', mimeType: 'image/png', buffer: Buffer.from('fixture') });
  await expect(page.locator('.attachment-chip')).toBeVisible();
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('无法创建测试会话');
  await page.getByRole('button', { name: /新会话/ }).click();
  await expect(message).toHaveValue('保留我的草稿');
  await expect(page.locator('.attachment-chip')).toContainText('draft.png');
  expect((await ipcCalls(page)).some(call => call.cmd === 'stream_turn')).toBe(false);
});
