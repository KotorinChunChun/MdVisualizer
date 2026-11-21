import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright-core';

const kinds = (process.argv[4] ?? 'svg,drawio,mermaid,csv,tsv,text').split(',');
if (kinds.some(kind => !['svg','drawio','mermaid','csv','tsv','text'].includes(kind))) throw new Error('未対応の検証形式です。');
const root = path.resolve(import.meta.dirname, '..');
const version = process.argv[2];
const runId = process.argv[3] ?? `standalone-layout-${Date.now()}`;
if (!/^v\d+\.\d+\.\d+$/.test(version ?? '') || !/^[\w-]+$/.test(runId)) throw new Error('版と実行識別子を指定してください。');
const relative = `dev/history/${version}/logs/${runId}`;
const directory = path.join(root, relative);
await fs.mkdir(directory); // 古い証跡への上書きを拒否する。
await fs.writeFile(path.join(directory, 'harness.html'), `<html><body><div id="root"></div><script type="module" src="/${relative}/harness.tsx"></script></body></html>`);
await fs.writeFile(path.join(directory, 'harness.tsx'), `
import React,{useState} from 'react'; import{createRoot}from'react-dom/client';
import{StandaloneDocumentPreview}from'/src/components/StandaloneDocumentPreview';
import{WorkspaceViewControls}from'/src/components/WorkspaceViewControls';
import{BrowserCapabilitiesContext}from'/src/components/BrowserCapabilities';
import '/src/styles/app.css';import '/src/styles/content.css';import '/src/styles/themes.css';import '/src/styles/file-workspace.css';
const sources={svg:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"></svg>',drawio:'<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>',mermaid:'flowchart LR\\nA-->B',csv:'name,id\\r\\n日本語,003\\r\\n',tsv:'name\\tid\\r\\n日本語\\t003\\r\\n',text:'# plain text'};
const kind=new URL(location.href).searchParams.get('kind');
document.documentElement.dataset.theme=new URL(location.href).searchParams.get('theme');
function Harness(){const[draft,setDraft]=useState(sources[kind]);const[mode,setMode]=useState('preview');const[direction,setDirection]=useState('auto');return <BrowserCapabilitiesContext.Provider value={{canRunPowerShell:false,canUseCodexActions:false,canCopyBitmap:false,canOpenContainingFolder:false}}><div className="app-container"><div className="view-controls">{kind!=='text'&&<WorkspaceViewControls code={mode!=='preview'} preview={mode==='edit'?'off':'preview'} direction={direction} onDirectionChange={setDirection} onChange={(code,preview)=>setMode(preview==='off'?'edit':code?'split':'preview')}/>}</div><div className="ai-document-layout"><div className="document-workspace"><div className="document-panes"><div className="preview-pane"><main className="preview-container view-file"><StandaloneDocumentPreview document={{path:'fixture.'+kind,kind,content:draft,base_dir:'',image_paths:[],encoding:'UTF-8',modified_at:'',size_bytes:0,revision:'r1'}} imageVersions={{}} mode={mode} direction={direction} theme="light" windowId="cli" tabId="cli" onTextChange={setDraft} onDrawioSave={setDraft}/></main></div></div></div></div></div></BrowserCapabilitiesContext.Provider>};
createRoot(document.getElementById('root')).render(<Harness/>);
`);
const server = await createServer({ root, configFile: false, plugins: [react()], optimizeDeps: { entries: [relative + '/harness.html'] }, server: { host: '127.0.0.1', port: 1424, strictPort: true }, logLevel: 'error' });
await server.listen();
let browser;
const results = [];
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  for (const kind of kinds) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
    const requests = []; page.on('request', request => requests.push(request.url()));
    await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:1424/') || route.request().url().startsWith('data:') ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:1424/${relative}/harness.html?kind=${kind}&theme=light`);
    await page.locator(kind === 'svg' || kind === 'drawio' ? '.drawio-block' : kind === 'mermaid' ? '.mermaid-container' : kind === 'text' ? 'textarea' : '.data-grid-card').waitFor();
    if (kind === 'drawio') await page.evaluate(() => {
      const iframe = document.querySelector('.drawio-block__viewer-frame');
      window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data: { type: 'mdvisualizer-drawio-svg', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"><rect width="300" height="200"/></svg>' } }));
    });
    if (kind === 'mermaid') await page.locator('.mermaid-block svg').waitFor();
    for (const size of [{ width: 1200, height: 850 }, { width: 600, height: 700 }]) {
      await page.setViewportSize(size);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const bounds = await page.evaluate(() => {
        const element = document.querySelector('.drawio-block,.mermaid-container,.data-grid-card,.plain-text-workspace');
        const rect = element.getBoundingClientRect();
        const parent = document.querySelector('.standalone-file-visual,.standalone-document').getBoundingClientRect();
        const canvas = document.querySelector('.drawio-block__svg,.drawio-block__viewer-frame,.mermaid-block');
        const canvasRect = canvas?.getBoundingClientRect();
        const canvasHost = document.querySelector('.drawio-block__preview')?.getBoundingClientRect();
        return { width: rect.width, height: rect.height, availableWidth: parent.width, availableHeight: parent.height, canvasWidth: canvasRect?.width, canvasHeight: canvasRect?.height, canvasHostHeight: canvasHost?.height, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert(bounds.width >= bounds.availableWidth * .95 && bounds.height >= bounds.availableHeight * .9, JSON.stringify({ kind, size, bounds }));
      assert(bounds.overflow <= 1, JSON.stringify({ kind, size, bounds }));
      if (bounds.canvasHostHeight) assert(bounds.canvasHeight >= bounds.canvasHostHeight * .85, JSON.stringify({kind,size,bounds}));
      results.push({ kind, viewportWidth: size.width, viewportHeight: size.height, ...bounds });
    }
    if (kind === 'csv' || kind === 'tsv') assert(!requests.some(url => url.includes('/features/codex/TableCodexAction')), 'AIが無効なら表のAI実装も読み込まない');
    if (kind !== 'text') {
      assert.equal(await page.locator('.standalone-file-toolbar, .mermaid-toolbar__view').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'コード', exact: true }).count(), 1);
      await page.getByRole('button', { name: 'コード｜ビジュアル', exact: true }).click();
      await page.getByLabel('ファイルのテキスト').waitFor();
      assert.equal(await page.locator('.standalone-file-pane').count(), 2);
      const split = await page.locator('.standalone-file-source').boundingBox();
      assert(split.height > 100 && split.width >= 550, `${kind}: 狭幅では上下分割する`);
      await page.getByLabel('分割方向').selectOption('horizontal');
      await page.waitForFunction(() => document.querySelector('.standalone-file-panes')?.dataset.direction === 'horizontal');
      assert((await page.locator('.standalone-file-source').boundingBox()).width < split.width, `${kind}: 左右分割を選べる`);
      await page.getByRole('button', { name: 'ビジュアル', exact: true }).click();
      if (kind === 'csv' || kind === 'tsv') {
        await page.getByRole('button', { name: '表を編集' }).click();
        const dialog = page.getByRole('dialog', { name: '表を編集' });
        const actions = dialog.locator('header .table-editor-header-actions');
        await actions.getByRole('button', { name: '反映' }).waitFor();
        const [dialogBounds, actionBounds] = await Promise.all([dialog.boundingBox(), actions.boundingBox()]);
        assert(actionBounds.y - dialogBounds.y < 30, `${kind}: 反映・キャンセルは上端に並ぶ`);
        assert(dialogBounds.x + dialogBounds.width - actionBounds.x - actionBounds.width < 20, `${kind}: 反映・キャンセルは右端に並ぶ`);
        await actions.getByRole('button', { name: 'キャンセル' }).click();
      }
      if (kind === 'svg' || kind === 'drawio') {
        await page.getByRole('button', { name: '編集', exact: true }).click();
        const dialog = page.getByRole('dialog'); await dialog.waitFor();
        const modal = await dialog.boundingBox();
        assert(modal.width >= 550 && modal.height >= 630, `${kind}: 編集領域はビューポートに追従する`);
        await page.setViewportSize({width:1200,height:850});
        const resized = await dialog.boundingBox();
        assert(resized.width > modal.width * 1.8 && resized.height > modal.height + 100, `${kind}: 開いた編集画面もリサイズに追従する`);
      }
    }
    await page.screenshot({ path: path.join(directory, `${kind}-narrow.png`) });
    await page.close();
  }
  await fs.writeFile(path.join(directory, 'summary.json'), JSON.stringify({ status: 'passed', evidence: 'headless-browser; no desktop input', results }, null, 2));
  console.log(JSON.stringify({ status: 'passed', cases: results.length, results }, null, 2));
} catch (error) {
  await fs.writeFile(path.join(directory, 'summary.json'), JSON.stringify({ status: 'failed', error: String(error), results }, null, 2));
  throw error;
} finally { await browser?.close(); await server.close(); }
