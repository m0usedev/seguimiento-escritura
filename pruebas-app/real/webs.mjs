// Webs del navegador en la aplicación real. Navegador aparte, con perfil vacío y páginas de este equipo.
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  ordena,
  comprueba,
  limpia,
  opciones,
  PREF,
  ejecutar,
  pid,
  proceso,
  di,
  aqui,
} from './comun.mjs';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
const sitio = proceso(path.join(aqui, 'monitores.exe'), []);
await sitio.lista();
const EXE = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};
const srv = http
  .createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(`<title>P ${q.headers.host}</title><input>`);
  })
  .listen(0);
await new Promise((o) => srv.on('listening', o));
const puerto = srv.address().port;
let dep = 9450;
const navs = [];
async function navega(cual, url, ...extra) {
  const d = ++dep,
    perfil = fs.mkdtempSync(path.join(aqui, 'nav-'));
  const p = spawn(
    EXE[cual],
    [
      '--user-data-dir=' + perfil,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-background-networking',
      '--remote-debugging-port=' + d,
      `--host-resolver-rules=MAP * 127.0.0.1:${puerto}`,
      '--window-size=900,600',
      '--window-position=200,200',
      ...extra,
      url,
    ],
    { stdio: 'ignore' },
  );
  const n = {
    p,
    perfil,
    j: async (r, method = 'GET') => {
      const x = await fetch(`http://127.0.0.1:${d}/json/${r}`, { method });
      const t = await x.text();
      try {
        return JSON.parse(t);
      } catch {
        return t;
      }
    },
    delante: () => sitio.pedir('delante|' + p.pid),
    cierra: () => {
      try {
        execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {}
      setTimeout(() => fs.rmSync(perfil, { recursive: true, force: true }), 800);
    },
  };
  navs.push(n);
  for (let i = 0; i < 40; i++) {
    try {
      await n.j('list');
      break;
    } catch {
      await dormir(200);
    }
  }
  await dormir(1800);
  return n;
}
await ejecutar(async () => {
  try {
    abrir();
    const w = await conectar(false);
    await dormir(1000);
    const { hoja: h, proyecto } = await limpia(w);
    await ordena(w, 'guardar_preferencias', { preferencias: PREF });
    const webs = (g) => ordena(w, 'cambiar_guardar_webs', { guardar: g }),
      tramos = () =>
        bd(
          'select programa,web,papel,sesion_id from tramo_foco where sesion_id=(select max(id) from sesion) order by id',
        ).map((t) => ({ p: t.programa, w: t.web, papel: t.papel }));
    await ordena(w, 'cambiar_guardar_programas', { guardar: true });
    await webs(false);
    comprueba('vienen apagadas', (await ordena(w, 'consultar_guardar_webs')) !== true);
    const [c, e] = await Promise.all([
      navega('chrome', 'http://www.uno.test/ruta/secreta?a=1'),
      navega('edge', 'http://www.tres.test/x'),
    ]);
    await hoja.pedir('delante');
    await ordena(w, 'iniciar_a_mano', {
      proyecto,
      opciones: opciones([h], { margen_salida_s: 0 }),
    });
    await dormir(500);
    // Con la opción apagada
    comprueba('Chrome pasa delante', (await c.delante()) === 'True');
    await dormir(900);
    await c.j('new?http://dos.test/b', 'PUT');
    await dormir(1500);
    await hoja.pedir('delante');
    await dormir(800);
    let t = tramos();
    comprueba(
      'apagada: consta Chrome y ninguna web',
      t.some((x) => /Chrome/.test(x.p)) && t.every((x) => x.w === null),
      JSON.stringify(t.map((x) => x.p)),
    );
    // Se enciende con la sesión en marcha
    await webs(true);
    let n = tramos().length;
    const nuevos = () =>
      tramos()
        .slice(n)
        .filter((x) => x.papel === 'fuera')
        .map((x) => x.w);
    await c.delante();
    await dormir(900);
    const uno = (await c.j('list')).find((x) => x.type === 'page' && x.url.includes('uno.test')).id;
    await c.j('activate/' + uno);
    await dormir(1000);
    const dos = (await c.j('list')).find((x) => x.type === 'page' && x.url.includes('dos.test')).id;
    await c.j('activate/' + dos);
    await dormir(1000);
    await c.j('new?about:blank', 'PUT');
    await dormir(1000);
    await c.j('activate/' + uno);
    await dormir(1000);
    comprueba(
      'Chrome: cada pestaña con su dominio y nada más',
      nuevos().join() === 'dos.test,uno.test,dos.test,,uno.test',
      JSON.stringify(nuevos()),
    );
    n = tramos().length;
    await e.delante();
    await dormir(900);
    comprueba(
      'Edge: sin «www»',
      nuevos().join() === 'tres.test',
      JSON.stringify(tramos().slice(n)),
    );
    await hoja.pedir('delante');
    await dormir(700);
    const sal = bd('select salidas from v_sesion where id=(select max(id) from sesion)')[0].salidas;
    comprueba('de Chrome a Edge es una sola salida (dos con la de antes)', sal === 2, sal);
    // Se apaga con el navegador delante
    await c.delante();
    await dormir(900);
    n = tramos().length;
    await webs(false);
    await dormir(700);
    await c.j('activate/' + dos);
    await dormir(1000);
    comprueba(
      'al apagarla con Chrome delante deja de constar en el acto',
      nuevos().every((x) => x === null),
      JSON.stringify(tramos().slice(n)),
    );
    await webs(true);
    // Ventanas privadas
    c.cierra();
    e.cierra();
    await dormir(600);
    const pc = await navega('chrome', 'http://secreto.test/', '--incognito'),
      pe = await navega('edge', 'http://secreto.test/', '--inprivate');
    await hoja.pedir('delante');
    await dormir(500);
    n = tramos().length;
    const desde = async (n, u) => {
      const t = (await n.j('list')).find(
        (x) => x.type === 'page' && x.url.includes('secreto.test'),
      );
      const c = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((o) => (c.onopen = o));
      const r = new Promise((o) => (c.onmessage = (m) => o(JSON.parse(m.data))));
      c.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression: `!!window.open('${u}')`, userGesture: true, returnByValue: true },
        }),
      );
      const v = (await r).result.result.value;
      c.close();
      return v;
    };
    await pc.delante();
    await dormir(900);
    const ab1 = await desde(pc, 'http://secreto2.test/');
    await dormir(1100);
    await pe.delante();
    await dormir(900);
    const ab2 = await desde(pe, 'http://secreto2.test/');
    await dormir(1100);
    t = tramos().slice(n);
    comprueba(
      'privadas, con dos pestañas: solo el navegador',
      ab1 &&
        ab2 &&
        t.some((x) => /Chrome/.test(x.p)) &&
        t.some((x) => /Edge/.test(x.p)) &&
        t.every((x) => x.w === null),
      JSON.stringify([ab1, ab2, t]),
    );
    await hoja.pedir('delante');
    await dormir(500);
    n = tramos().length;
    await pc.j('new?http://normal.test/', 'PUT');
    await dormir(1300);
    await pc.delante();
    await dormir(1000);
    const visto = tramos()
      .slice(n)
      .filter((x) => /Chrome/.test(x.p))
      .map((x) => x.w);
    comprueba(
      'la ventana normal junto a la privada sí consta',
      visto.at(-1) === 'normal.test',
      JSON.stringify(visto),
    );
    const todo = JSON.stringify(
      bd('select programa,web from tramo_foco where sesion_id=(select max(id) from sesion)'),
    );
    comprueba('ni rutas ni privadas en la sesión', !/secret|ruta|about/i.test(todo));
    await hoja.pedir('delante');
    await ordena(w, 'abrir_resumen');
    await dormir(900);
    const det = await ordena(w, 'consultar_detalle', {
      sesion: bd('select max(id) i from sesion')[0].i,
      id: bd('select max(id) i from sesion')[0].i,
    });
    comprueba(
      'el resumen los enseña juntos',
      det.reparto?.some((r) => r.nombre === 'Google Chrome · uno.test'),
      JSON.stringify(det.reparto ?? det),
    );
    await ordena(w, 'cerrar_resumen', {
      cierre: { nota: '', etiquetas: [], total: null, campos: [] },
    });
    await webs(false);
  } finally {
    navs.forEach((n) => n.cierra());
    sitio.p.kill();
    srv.close();
    await dormir(1200);
    for (const d of fs.readdirSync(aqui).filter((x) => x.startsWith('nav-')))
      fs.rmSync(path.join(aqui, d), { recursive: true, force: true });
  }
});
