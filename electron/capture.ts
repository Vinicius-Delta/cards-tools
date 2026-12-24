/**
 * "Record page": a window where the person opens a web page, accepts cookies or signs in, and then
 * has it photographed from top to bottom. The card scrolls that picture itself, so the video is the
 * same every time and never loads the page again.
 *
 * The page runs on its own: a separate session, sandboxed, no preload, every permission refused.
 */
import { app, BrowserWindow, ipcMain, nativeImage, screen, session, WebContentsView, type NativeImage, type WebContents } from 'electron';
import path from 'node:path';
import { pageUrl, SITE_SCREEN, type SiteCapture, type SiteDevice } from '../src/project/site';

const PARTITION = 'persist:capture';
const TOP = 58;
const BOTTOM = 76;
const PAD = 16;

let open: BrowserWindow | null = null;
let prepared = false;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const webOnly = (url: string): boolean => /^https?:\/\//i.test(url);

function prepareSession(): void {
  if (prepared) return;
  prepared = true;
  const ses = session.fromPartition(PARTITION);
  ses.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (e) => e.preventDefault());
}

const childPrefs = { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false };

/** Keeps a page (and what it opens, like a sign-in pop-up) on the web. */
function fence(wc: WebContents, parent: BrowserWindow): void {
  wc.setAudioMuted(true);
  wc.on('will-navigate', (e, url) => {
    if (!webOnly(url)) e.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) =>
    webOnly(url) || url === 'about:blank'
      ? { action: 'allow', overrideBrowserWindowOptions: { parent, autoHideMenuBar: true, webPreferences: childPrefs } }
      : { action: 'deny' },
  );
  wc.on('did-create-window', (child) => fence(child.webContents, parent));
}

/** Marks what stays put while the page scrolls, and says how tall a header at the top is. */
const PIN = `(() => {
  const vw = innerWidth, vh = innerHeight;
  let head = 0;
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' && s.position !== 'sticky') continue;
    if (el.hasAttribute('data-cards-pin')) continue;
    const r = el.getBoundingClientRect();
    if (s.display === 'none' || s.visibility === 'hidden' || !r.width || !r.height) continue;
    const top = r.top <= 1 && r.bottom > 0 && r.width >= vw * 0.6 && r.height <= vh * 0.35;
    if (s.position === 'sticky') el.setAttribute('data-cards-pin', 'stick');
    else if (top) el.setAttribute('data-cards-pin', 'head');
    else if (r.width * r.height < vw * vh * 0.5) el.setAttribute('data-cards-pin', 'float');
    if (top) head = Math.max(head, r.bottom);
  }
  return head;
})()`;

/** `first`: the top of the page, header and all. After it nothing may show up twice. */
const styleFor = (first: boolean): string => `(() => {
  let s = document.getElementById('cards-capture');
  if (!s) { s = document.createElement('style'); s.id = 'cards-capture'; document.documentElement.append(s); }
  s.textContent = 'html,body{scroll-behavior:auto!important}'
    + '[data-cards-pin=float]{opacity:0!important}'
    ${first ? '' : `+ '[data-cards-pin=head]{opacity:0!important}[data-cards-pin=stick]{position:relative!important;top:auto!important;bottom:auto!important}'`};
})()`;

const UNPIN = `(() => {
  document.getElementById('cards-capture')?.remove();
  for (const el of document.querySelectorAll('[data-cards-pin]')) el.removeAttribute('data-cards-pin');
})()`;

async function photograph(wc: WebContents, device: SiteDevice, still: boolean): Promise<SiteCapture> {
  const { css, out, screens } = SITE_SCREEN[device];
  const k = out.w / css.w;
  const run = <T>(code: string): Promise<T> => wc.executeJavaScript(code) as Promise<T>;
  const scrollTo = async (y: number, settle: number): Promise<number> => {
    await run(`window.scrollTo(0, ${Math.round(y)})`);
    await wait(settle);
    return Number(await run('window.scrollY')) || 0;
  };
  const height = async (): Promise<number> =>
    Number(await run('Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)')) || css.h;
  const picture = async (): Promise<NativeImage> => {
    const shot = (await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })) as { data: string };
    const img = nativeImage.createFromBuffer(Buffer.from(shot.data, 'base64'));
    const size = img.getSize();
    return size.width === out.w && size.height === out.h ? img : img.resize({ width: out.w, height: out.h, quality: 'best' });
  };

  try {
    await run(styleFor(true));
    if (!still) {
      // once down the page, so that pictures and sections that wait to be seen are there
      const end = Math.min(await height(), css.h * screens);
      for (let y = 0; y < end; y += css.h * 0.8) await scrollTo(y, 220);
    }
    await scrollTo(0, 900);
    const head = Math.min(css.h * 0.35, Number(await run(PIN)) || 0);
    await run(styleFor(true));
    await wait(150);
    const first = await picture();
    const short = (await height()) <= css.h + 8;
    const parts = [{ y: 0, img: first }];
    if (!still && !short) {
      let at = 0;
      for (let i = 1; i < screens; i++) {
        await run(styleFor(false));
        // each screen starts a little inside the one before: its bottom row can be half drawn
        const y = await scrollTo(i * (css.h - 2), 320);
        if (y <= at + 1) break;
        at = y;
        await run(PIN);
        await wait(60);
        parts.push({ y, img: await picture() });
      }
    }
    const tall = Math.round(parts[parts.length - 1].y * k) + out.h - 1;
    const whole = Buffer.alloc(out.w * tall * 4);
    for (const p of parts) {
      const rows = p.img.toBitmap();
      const top = Math.min(tall - out.h + 1, Math.round(p.y * k));
      rows.copy(whole, top * out.w * 4, 0, Math.min(out.w * out.h * 4, whole.length - top * out.w * 4));
    }
    const page = nativeImage.createFromBitmap(whole, { width: out.w, height: tall }).toJPEG(90);
    const headRows = Math.round(head * k);
    return {
      page: new Uint8Array(page),
      head: headRows > 4 ? new Uint8Array(first.crop({ x: 0, y: 0, width: out.w, height: headRows }).toPNG()) : null,
      url: wc.getURL(),
      still,
      short,
    };
  } finally {
    await run(UNPIN).catch(() => undefined);
    await run('window.scrollTo(0, 0)').catch(() => undefined);
  }
}

const bar = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Record page</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;overflow:hidden;background:#1e1f23;color:#e7e6e2;font:13px/1.4 'Segoe UI',system-ui,sans-serif}
form{height:${TOP}px;display:flex;gap:10px;align-items:center;padding:0 16px;border-bottom:1px solid #34353b}
h1{font-size:14px;font-weight:600;margin-right:6px;white-space:nowrap}
input{flex:1;min-width:0;font:inherit;color:inherit;background:#131417;border:1px solid #34353b;border-radius:6px;padding:7px 12px}
button{font:inherit;color:inherit;white-space:nowrap;background:#25262b;border:1px solid #34353b;border-radius:6px;padding:7px 14px;cursor:pointer}
button:hover:not(:disabled){background:#2c2d33;border-color:#55565e}
button:active:not(:disabled){transform:scale(.97)}
button:disabled{opacity:.4;cursor:default}
:focus-visible{outline:2px solid #e8a35c;outline-offset:1px}
.primary,.primary:hover:not(:disabled){background:#e8a35c;border-color:#e8a35c;color:#1b1308;font-weight:600}
footer{position:fixed;left:0;right:0;bottom:0;height:${BOTTOM}px;display:flex;gap:10px;align-items:center;padding:0 16px;border-top:1px solid #34353b}
p{margin-right:auto;color:#9a98a0;min-width:0}
p b{display:block;color:#e7e6e2;font-weight:600}
p.error b{color:#e0685f}
</style>
<form id="go"><h1>Record page</h1><input id="address" spellcheck="false" placeholder="Type a web address" aria-label="Web address"><button id="reload" type="button">Reload</button></form>
<footer><p id="says" role="status"><b></b><span></span></p><button id="cancel" type="button">Cancel</button><button id="still" type="button">Take still</button><button id="record" class="primary" type="button">Record scroll</button></footer>
<script>
const $ = (id) => document.getElementById(id);
$('go').addEventListener('submit', (e) => { e.preventDefault(); capture.send('go', $('address').value); $('address').blur(); });
for (const id of ['reload', 'cancel', 'still', 'record']) $(id).addEventListener('click', () => capture.send(id));
addEventListener('keydown', (e) => { if (e.key === 'Escape') capture.send('cancel'); });
capture.on((s) => {
  if (s.url !== undefined && document.activeElement !== $('address')) $('address').value = s.url;
  for (const id of ['reload', 'still', 'record']) $(id).disabled = !!s.busy || !s.ready;
  $('address').disabled = !!s.busy;
  $('says').className = s.error ? 'error' : '';
  $('says').firstChild.textContent = s.title;
  $('says').lastChild.textContent = s.text;
});
capture.send('ready');
</script>`;

/** Opens the window; resolves with the recording, or null if it was closed without one. */
export function recordPage(parent: BrowserWindow, address: string, device: SiteDevice): Promise<SiteCapture | null> {
  if (open) {
    open.focus();
    return Promise.resolve(null);
  }
  prepareSession();
  const { css, out } = SITE_SCREEN[device];
  const area = screen.getDisplayMatching(parent.getBounds()).workAreaSize;
  const scale = Math.min(1, (area.width - 40 - PAD * 2) / css.w, (area.height - 60 - TOP - BOTTOM - PAD * 2) / css.h);
  const [vw, vh] = [Math.round(css.w * scale), Math.round(css.h * scale)];
  const width = Math.max(760, vw + PAD * 2);
  const height = TOP + vh + PAD * 2 + BOTTOM;
  const win = new BrowserWindow({
    parent,
    modal: true,
    width,
    height,
    useContentSize: true,
    resizable: false,
    autoHideMenuBar: true,
    title: 'Record page',
    backgroundColor: '#1e1f23',
    webPreferences: { preload: path.join(__dirname, 'capture-preload.cjs'), contextIsolation: true, sandbox: true },
  });
  open = win;
  const view = new WebContentsView({ webPreferences: { ...childPrefs, backgroundThrottling: false } });
  const wc = view.webContents;
  view.setBackgroundColor('#ffffff');
  win.contentView.addChildView(view);
  view.setBounds({ x: Math.round((width - vw) / 2), y: TOP + PAD, width: vw, height: vh });
  view.setVisible(false);
  fence(wc, win);
  if (device === 'phone') {
    // the page is asked for as a phone would ask: the same engine, named as running on a phone
    const agent = wc.getUserAgent().replace(/^Mozilla\/5\.0 \([^)]*\)/, 'Mozilla/5.0 (Linux; Android 10; K)');
    wc.setUserAgent(`${agent.replace(/ Safari\//, ' Mobile Safari/')}`);
  }
  wc.debugger.attach('1.3');
  const emulate = async (): Promise<void> => {
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: css.w,
      height: css.h,
      deviceScaleFactor: out.w / css.w,
      mobile: device === 'phone',
      scale,
    });
    await wc.debugger.sendCommand('Emulation.setScrollbarsHidden', { hidden: true });
  };

  let ready = false;
  let busy = false;
  let error = '';
  const tell = (): void => {
    if (win.isDestroyed()) return;
    win.webContents.send('capture:state', {
      url: wc.getURL() || pageUrl(address) || '',
      ready,
      busy,
      error: !!error,
      title: error ? 'Could not do that.' : busy ? 'Recording… leave the page as it is.' : 'Accept cookies or sign in here first.',
      text: error || (busy ? 'It scrolls on its own and closes when done.' : 'The recording starts from the top of the page as you leave it.'),
    });
  };
  const load = (text: string): void => {
    const url = pageUrl(text);
    if (!url) {
      error = 'That is not a web address.';
      return tell();
    }
    error = '';
    ready = false;
    view.setVisible(true);
    void wc.loadURL(url).catch((e: Error) => {
      // a page that sends the browser somewhere else while loading is not a failure
      if (/ERR_ABORTED/.test(e.message)) return;
      error = e.message.replace(/ loading '.*'$/, '');
      tell();
    });
    tell();
  };
  wc.on('dom-ready', () => {
    ready = webOnly(wc.getURL());
    void emulate().then(tell);
  });
  wc.on('did-navigate', () => tell());
  wc.on('did-navigate-in-page', () => tell());

  return new Promise((resolve) => {
    let result: SiteCapture | null = null;
    const onDo = (e: Electron.IpcMainEvent, action: string, value: unknown): void => {
      if (win.isDestroyed() || e.sender !== win.webContents) return;
      if (action === 'ready') {
        if (pageUrl(address)) load(address);
        else tell();
      } else if (action === 'cancel') win.close();
      else if (busy) return;
      else if (action === 'go') load(String(value));
      else if (action === 'reload') wc.reload();
      else if ((action === 'record' || action === 'still') && ready) {
        busy = true;
        error = '';
        tell();
        void photograph(wc, device, action === 'still').then(
          (r) => {
            result = r;
            if (!win.isDestroyed()) win.close();
          },
          (err: Error) => {
            busy = false;
            error = err.message;
            tell();
          },
        );
      }
    };
    ipcMain.on('capture:do', onDo);
    win.on('closed', () => {
      ipcMain.removeListener('capture:do', onDo);
      if (!wc.isDestroyed()) wc.close();
      open = null;
      resolve(result);
    });
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(bar)}`);
  });
}

app.on('before-quit', () => open?.destroy());
