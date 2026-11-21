// 専用デバッグプロファイルの変更箇所だけを確認する。利用者プロファイルには接続しない。
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const directory = path.resolve(process.argv[2] ?? '');
const port = Number(process.argv[3] ?? 9335);
const runId = new Date().toISOString().replaceAll(/[:.]/g, '-');
if (!directory.includes(`${path.sep}logs${path.sep}file-lite-`) || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('専用の版別logsとポートを指定してください。');
const targets = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) })).json();
const pages = targets.filter(target => target.type === 'page' && /^http:\/\/(?:localhost|127\.0\.0\.1):1420\/$/.test(target.url));
assert.equal(pages.length, 1, '専用のデバッグWebViewだけを選択する');
const endpoint = new URL(pages[0].webSocketDebuggerUrl);
assert.equal(endpoint.hostname, '127.0.0.1'); assert.equal(Number(endpoint.port), port);
const socket = new WebSocket(endpoint);
await new Promise((resolve, reject) => { const timer=setTimeout(()=>{socket.close();reject(new Error('CDP接続タイムアウト'));},3000); socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true}); socket.addEventListener('error',error=>{clearTimeout(timer);reject(error);},{once:true}); });
let sequence = 0;
const pending = new Map();
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data); const request = pending.get(message.id); if (!request) return;
  clearTimeout(request.timer); pending.delete(message.id);
  if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result);
});
const command = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, 10_000);
  pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const wait = async predicate => {
  const deadline = performance.now() + 8_000;
  while (performance.now() < deadline) { if (await evaluate(predicate)) return; await delay(60); }
  throw new Error(`条件を満たしません: ${predicate}`);
};
const steps = [];
const step = async (id, run) => {
  const start = performance.now();
  try { const evidence = await run(); steps.push({ id, status: 'passed', elapsedMs: performance.now() - start, evidence }); }
  catch (error) { steps.push({ id, status: 'failed', elapsedMs: performance.now() - start, error: String(error) }); throw error; }
};
let failed;
try {
  await step('専用プロファイル確認', async () => {
    const actual = await evaluate(`window.__TAURI_INTERNALS__.invoke('load_settings')`);
    assert.equal(actual.liteMode, true);
    assert.equal(actual.fileWorkspaceTest, directory);
  });
  await command('Page.reload', { ignoreCache: true });
  await wait(`document.querySelector('.new-document-menu > button') !== null`);
  await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to', {target:{kind:'Webview',label:window.__TAURI_INTERNALS__.metadata.currentWebview.label},event:'tauri://drag-drop',payload:{paths:${JSON.stringify([path.join(directory, 'fixtures/check.tsv')])},position:{x:30*devicePixelRatio,y:60*devicePixelRatio}}})`);
  await wait(`document.querySelector('[aria-label="TSV表"]') !== null`);
  await step('TSV専用表示と初期読込', async () => {
    const state = await evaluate(`(() => { const grid=document.querySelector('.data-grid-card').getBoundingClientRect(); const main=document.querySelector('main').getBoundingClientRect(); return { width:grid.width, available:main.width, footer:document.querySelector('.status-bar').getBoundingClientRect().bottom, height:innerHeight, markdownTools:!!document.querySelector('.preview-panel-toolbar,.document-side-panel'), source:document.querySelector('.data-grid-table tbody td:nth-child(2)').textContent, resources:performance.getEntriesByType('resource').map(x=>x.name.split('/').pop()), heap:performance.memory?.usedJSHeapSize }; })()`);
    assert(state.width >= state.available * .95); assert(Math.abs(state.footer - state.height) < 4); assert.equal(state.markdownTools, false); assert.equal(state.source, '003');
    assert(!state.resources.some(name => /^(?:MarkdownPreview-|CodexPanel-|DesktopHtmlExport-|rasterEditor2Host-|StandaloneDiagramPreview-)/.test(name)));
    const capture = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await fs.writeFile(path.join(directory, `native-table-${runId}.png`), Buffer.from(capture.data, 'base64'));
    return state;
  });
  await step('狭幅ダークの配置', async () => {
    await command('Emulation.setDeviceMetricsOverride', { width: 600, height: 800, deviceScaleFactor: 1, mobile: false });
    const previousTheme = await evaluate(`document.documentElement.dataset.theme`);
    await evaluate(`document.documentElement.dataset.theme='dark'; new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    const bounds = await evaluate(`({width:innerWidth, scroll:document.documentElement.scrollWidth, grid:document.querySelector('.data-grid-card').getBoundingClientRect().width})`);
    assert(bounds.scroll <= bounds.width); assert(bounds.grid >= bounds.width * .95);
    const image = await command('Page.captureScreenshot', { format:'png', captureBeyondViewport:false });
    await fs.writeFile(path.join(directory, `native-narrow-dark-${runId}.png`), Buffer.from(image.data, 'base64'));
    await command('Emulation.clearDeviceMetricsOverride');
    await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(previousTheme)}; new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    return bounds;
  });
  await step('セル編集と実ファイル保存', async () => {
    await evaluate(`document.querySelector('button[aria-label="表を編集"]').click()`);
    await wait(`!!document.querySelector('.table-editor-dialog')`);
    const value = await evaluate(`document.querySelector('[aria-label="行 1 列 3"]').value`) === '試験保存' ? '再試験保存' : '試験保存';
    await evaluate(`(() => { const input=document.querySelector('[aria-label="行 1 列 3"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)}); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await evaluate(`document.querySelector('.table-editor-save').click()`);
    await wait(`!document.querySelector('.table-editor-dialog')`);
    await wait(`!document.querySelector('[data-ui-command="document.save"]').disabled`);
    await evaluate(`document.querySelector('[data-ui-command="document.save"]').click()`);
    await wait(`document.querySelector('[data-ui-command="document.save"]').disabled && document.querySelector('[data-ui-command="document.save"]').textContent === "保存"`);
    const text = await fs.readFile(path.join(directory, 'fixtures/check.tsv'), 'utf8');
    assert.equal(text, `説明\tID\t備考\r\n日本語\t003\t${value}\r\n`);
    return { exactUtf8CrLf: true };
  });
  await step('複数ファイルのネイティブドロップ通知', async () => {
    const paths = ['check.csv', 'check.txt', 'check.md'].map(file => path.join(directory, 'fixtures', file));
    await evaluate(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit_to', {target:{kind:'Webview',label:window.__TAURI_INTERNALS__.metadata.currentWebview.label},event:'tauri://drag-drop',payload:{paths:${JSON.stringify(paths)},position:{x:30*devicePixelRatio,y:60*devicePixelRatio}}})`);
    await wait(`document.querySelectorAll('.tab').length === 4 && !!document.querySelector('.lite-markdown')`);
    return { tabs: 4, boundary: 'native event to tabs; physical OS drag not simulated' };
  });
  await step('ライトモード切替', async () => {
    await evaluate(`document.querySelector('[data-ui-command="view.lite"]').click()`);
    await wait(`!!document.querySelector('[data-ui-command="document.diff"]')`);
    await evaluate(`document.querySelector('[data-ui-command="view.lite"]').click()`);
    await wait(`!!document.querySelector('.lite-markdown') && !document.querySelector('[data-ui-command="document.diff"]')`);
    assert.equal(await evaluate(`document.querySelector('[data-ui-command="view.lite"]').getAttribute('aria-pressed')`), 'true');
  });
  await step('新規8形式の候補とTXT作成', async () => {
    await evaluate(`document.querySelector('.new-document-menu > button').click()`);
    const names = await evaluate(`[...document.querySelectorAll('.new-document-menu [role="menuitem"]')].map(x=>x.textContent)`);
    assert.deepEqual(names, ['*.md', '*.txt', '*.csv', '*.tsv', '*.svg', '*.drawio', '*.mmd', '*.png']);
    await evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(x=>x.textContent==='*.txt').click()`);
    await wait(`!!document.querySelector('textarea[aria-label="テキスト本文"]')`);
    await evaluate(`(() => { const input=document.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'# 下書き003'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await wait(`!document.querySelector('[data-ui-command="document.save"]').disabled`);
    await evaluate(`document.querySelector('[data-ui-command="view.lite"]').click()`);
    await wait(`document.querySelector('textarea')?.value === '# 下書き003' && document.querySelector('[data-ui-command="view.lite"]').getAttribute('aria-pressed') === 'false'`);
    await evaluate(`document.querySelector('[data-ui-command="view.lite"]').click()`);
    await wait(`document.querySelector('textarea')?.value === '# 下書き003' && document.querySelector('[data-ui-command="view.lite"]').getAttribute('aria-pressed') === 'true'`);
    assert.equal(await evaluate(`document.querySelectorAll('.tab').length`), 5);
    return { names, draftRetained: true, tabsRetained: true };
  });
  await step('実画面証跡', async () => {
    const shot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await fs.writeFile(path.join(directory, `native-final-${runId}.png`), Buffer.from(shot.data, 'base64'));
  });
} catch (error) { failed = error; }
finally { socket.close(); for (const request of pending.values()) clearTimeout(request.timer); }
await fs.writeFile(path.join(directory, `native-acceptance-${runId}.json`), JSON.stringify({ steps, status: failed ? 'failed' : 'passed', error: failed ? String(failed) : undefined }, null, 2));
console.log(JSON.stringify({ steps, status: failed ? 'failed' : 'passed', error: failed ? String(failed) : undefined }, null, 2));
if (failed) process.exitCode = 1;
