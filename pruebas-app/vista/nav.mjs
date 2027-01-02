// Abre Edge sin ventana con la interfaz compilada y un núcleo simulado.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
const PROYECTO = path.dirname(path.dirname(import.meta.dirname)),
  RAIZ = path.join(PROYECTO, 'interfaz/dist/interfaz/browser'),
  SALIDA = path.join(PROYECTO, 'pruebas-app/salida');
fs.mkdirSync(SALIDA, { recursive: true });
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
export async function abrir({
  ancho = 960,
  alto = 680,
  escala = 1,
  oscuro = false,
  simulado,
  url = '/principal/index.html#principal',
}) {
  const s = http
    .createServer((q, r) => {
      const f = path.join(RAIZ, decodeURI(q.url.split('?')[0]));
      fs.readFile(f, (e, d) => {
        if (e) {
          r.writeHead(404);
          r.end();
          return;
        }
        r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' });
        r.end(d);
      });
    })
    .listen(0);
  await new Promise((r) => s.on('listening', r));
  const puerto = s.address().port;
  const perfil = fs.mkdtempSync(path.join(process.env.TEMP, 'edge-'));
  const p = spawn(
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--no-first-run',
      '--mute-audio',
      // Aunque el perfil sea nuevo, Edge entra con la cuenta de Windows y se trae sus extensiones.
      // Además de no ser asunto de las pruebas, alguna abre una pestaña que tapa esta y la para
      '--disable-sync',
      '--disable-extensions',
      '--user-data-dir=' + perfil,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  // Al acabar, también si la prueba se corta: ni Edge abierto ni su perfil en el disco
  process.on('exit', () => {
    p.kill();
    try {
      fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {}
  });
  const ws = await new Promise((r) => {
    let t = '';
    p.stderr.on('data', (d) => {
      t += d;
      const m = t.match(/ws:\/\/\S+/);
      if (m) r(m[0]);
    });
  });
  const base = 'http://' + ws.split('/')[2];
  let pag;
  for (let i = 0; i < 30 && !pag; i++) {
    pag = (await (await fetch(base + '/json')).json()).find((x) => x.type === 'page');
    await dormir(100);
  }
  const c = new WebSocket(pag.webSocketDebuggerUrl);
  await new Promise((r) => (c.onopen = r));
  let n = 0;
  const esp = {};
  const errores = [];
  c.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) {
      esp[d.id]?.(d);
      delete esp[d.id];
    } else if (d.method === 'Runtime.exceptionThrown')
      errores.push(
        d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text,
      );
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error')
      errores.push(d.params.args.map((a) => a.description || a.value).join(' '));
  };
  const cdp = (method, params = {}) =>
    new Promise((r, mal) => {
      const id = ++n;
      // Si la página se queda parada, que se sepa en qué, en vez de esperar sin fin.
      const plazo = setTimeout(
        () => mal(new Error(`Sin respuesta a ${method} ${JSON.stringify(params).slice(0, 300)}`)),
        20000,
      );
      esp[id] = (d) => {
        clearTimeout(plazo);
        r(d);
      };
      c.send(JSON.stringify({ id, method, params }));
    });
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: ancho,
    height: alto,
    deviceScaleFactor: escala,
    mobile: false,
  });
  await cdp('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: oscuro ? 'dark' : 'light' }],
  });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: simulado });
  await cdp('Page.navigate', { url: `http://localhost:${puerto}${url}` });
  await dormir(900);
  const ev = async (e) => {
    const r = await cdp('Runtime.evaluate', {
      expression: e,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.result.exceptionDetails)
      throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result.result.value;
  };
  const pulsar = (t, i = 0) =>
    ev(
      `(()=>{const b=[...document.querySelectorAll('button,summary')].filter(b=>b.textContent.trim()===${JSON.stringify(t)}||b.getAttribute('aria-label')===${JSON.stringify(t)})[${i}];if(!b)throw new Error('no hay '+${JSON.stringify(t)});b.click()})()`,
    );
  const foto = async (f) => {
    const r = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SALIDA, f + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  const tecla = async (key, code = key, vk = 0, text) => {
    await cdp('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode: vk,
      text,
    });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
  };
  const cerrar = async () => {
    await cdp('Browser.close').catch(() => {});
    c.close();
    s.close();
    setTimeout(() => {
      try {
        p.kill();
      } catch {}
    }, 500);
  };
  return { cdp, ev, pulsar, foto, tecla, cerrar, errores };
}
