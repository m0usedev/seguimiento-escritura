// Lo común: abre la aplicación de desarrollo, le habla por el puerto de depuración y lee su base.
// Nunca usa la aplicación instalada ni sus datos.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, SALIDA, compilar } from '../preparar.mjs';
/** Todo lo que se genera (ejecutables, capturas y copias de la base) va a `salida`, fuera de git. */
const aqui = SALIDA,
  exe = process.env.EXE || path.join(RAIZ, 'target/release/seguimiento-escritura.exe');
/** La versión del esquema a la que tiene que llegar cualquier base: una por migración. */
export const VERSION = fs.readdirSync(path.join(RAIZ, 'crates/datos/migraciones')).length;
compilar();
const carpeta = path.join(process.env.APPDATA, 'com.m0usedev.seguimiento-escritura.desarrollo');
if (!fs.readFileSync(exe).includes('com.m0usedev.seguimiento-escritura.desarrollo')) {
  console.log('PARO: el ejecutable no es el de desarrollo');
  process.exit(1);
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const env = {
  ...process.env,
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9333',
};
let app;
const abrir = () => (app = spawn(exe, { env, stdio: ['ignore', 'ignore', 'inherit'] }));
const paginas = async () => {
  try {
    return (await (await fetch('http://127.0.0.1:9333/json/list')).json()).filter(
      (p) => p.type === 'page',
    );
  } catch {
    return [];
  }
};
/** La principal si se pide con `true`, el widget con `false` y la de los logros con «logros». */
async function pagina(principal) {
  const marca = principal === true ? '#principal' : principal ? '#' + principal : '';
  for (let i = 0; i < 60; i++) {
    const p = (await paginas()).find((p) => new URL(p.url).hash === marca);
    if (p) return p;
    await dormir(250);
  }
  const { execFileSync } = await import('node:child_process');
  console.log(
    'sin página',
    principal,
    app.exitCode,
    JSON.stringify((await paginas()).map((p) => p.url)),
  );
  throw Error('sin página ' + principal);
}
async function conectar(principal) {
  const p = await pagina(principal);
  const c = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((o) => (c.onopen = o));
  let id = 0;
  const esp = new Map();
  c.onmessage = ({ data }) => {
    const r = JSON.parse(data);
    esp.get(r.id)?.(r);
    esp.delete(r.id);
  };
  const orden = (method, params = {}) =>
    new Promise((o) => {
      esp.set(++id, o);
      c.send(JSON.stringify({ id, method, params }));
    });
  const ev = async (e) => {
    const r = await orden('Runtime.evaluate', {
      expression: e,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.result.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails.exception));
    return r.result.result.value;
  };
  return {
    ev,
    orden,
    texto: () => ev("document.body.innerText.replace(/\\s+/g,' ').trim()"),
    cerrar: () => c.close(),
    boton: (t) =>
      ev(
        `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)}); if(!b)return 'no está'; if(b.disabled)return 'desactivado'; b.click(); return 'pulsado'})()`,
      ),
    foto: async (n) =>
      fs.writeFileSync(
        path.join(aqui, n),
        Buffer.from((await orden('Page.captureScreenshot')).result.data, 'base64'),
      ),
  };
}
const bd = (sql) => {
  const d = new DatabaseSync(path.join(carpeta, 'datos.sqlite'), {
    readOnly: true,
  });
  try {
    return d.prepare(sql).all();
  } finally {
    d.close();
  }
};

const proceso = (cmd, args) => {
  const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const l = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  return {
    p,
    lista: () => l.next(),
    pedir: async (x) => {
      p.stdin.write(x + '\n');
      return Promise.race([
        l.next().then((r) => r.value),
        dormir(20000).then(() => {
          throw Error('sin respuesta a ' + x);
        }),
      ]);
    },
  };
};
const hoja = proceso(path.join(aqui, 'hoja.exe'), []),
  fuera = proceso(path.join(aqui, 'ajeno.exe'), []);
await Promise.all([hoja.lista(), fuera.lista()]);
const t0 = Date.now(),
  di = (...x) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...x);
/**
 * Da una orden al núcleo. Si dice que no, devuelve «FALLO» y el motivo, porque a veces es lo que se
 * comprueba. Si es que la orden está mal hecha, la prueba se ha quedado vieja y tiene que parar.
 */
const ordena = async (c, orden, datos = {}) => {
  const respuesta = await c.ev(
    `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(orden)},${JSON.stringify(datos)}).then(r=>r??'hecho',e=>'FALLO '+e)`,
  );
  if (/^FALLO (invalid args|Command)/.test(respuesta)) throw Error(`${orden}: ${respuesta}`);
  return respuesta;
};
const comprueba = (n, ok, x = '') => di(ok ? 'BIEN' : 'MAL ', n, x);
const medir = (sit, seg) =>
  new Promise((o) => {
    const m = spawn('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(RAIZ, 'docs/medir-consumo.ps1'),
      '-Situacion',
      sit,
      '-Segundos',
      String(seg),
      '-Raiz',
      String(app.pid),
    ]);
    let x = '';
    m.stdout.on('data', (d) => (x += d));
    m.stderr.on('data', (d) => (x += d));
    m.on('exit', () =>
      o(
        x
          .split(/\r?\n/)
          .filter((l) => /Memoria:|CPU:|cambiado|error/i.test(l))
          .join(' | '),
      ),
    );
  });
/** Pone el widget en la vista con ese nombre, «Sesión» si no se dice. En la principal no hace nada. */
export const verVista = async (c, nombre = 'Sesión') => {
  await c.ev(
    `void [...document.querySelectorAll('app-widget nav button')].find(b=>b.textContent.includes('${nombre}'))?.click()`,
  );
  await dormir(500);
};
/** La pizarra con una pestaña de objetivos, `null` es el calendario, y otra de la sesión. */
export const conObjetivos = (elementos, ancho = 280) => {
  const suelto = (panel) => ({ nombre: null, en_fila: false, paneles: [panel] });
  const panelDe = (id) =>
    id === null ? { tipo: 'calendario' } : { tipo: 'objetivo', objetivo: id };
  return {
    ancho,
    paginas: [
      { nombre: 'Objetivos', columnas: [elementos.map((id) => suelto(panelDe(id)))] },
      { nombre: 'Sesión', columnas: [[suelto({ tipo: 'sesion' })]] },
    ],
  };
};
/* Deja la base de desarrollo sin sesión abierta y el widget en la vista de la sesión, y devuelve proyecto y aplicación de prueba */
async function limpia(c) {
  let v = await ordena(c, 'consultar_sesion');
  if (v.situacion === 'interrumpida' || (v.situacion === 'resumen' && v.fin_editable))
    await ordena(c, 'confirmar_fin', { fin: v.fin });
  else if (v.situacion !== 'ninguna') await ordena(c, 'abrir_resumen');
  await ordena(c, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  await dormir(200);
  await verVista(c);
  let apps = await ordena(c, 'listar_aplicaciones');
  let h = apps.find((a) => a.ejecutable.toLowerCase() === 'hoja.exe');
  if (!h) {
    await ordena(c, 'anadir_aplicacion', {
      nombre: 'Hoja',
      ejecutable: 'hoja.exe',
      papel: 'escritura',
    });
    h = (await ordena(c, 'listar_aplicaciones')).find(
      (a) => a.ejecutable.toLowerCase() === 'hoja.exe',
    );
  }
  return {
    hoja: h.id,
    proyecto: (await ordena(c, 'listar_proyectos')).find((p) => !p.archivado).id,
  };
}
const opciones = (apps, mas = {}) => ({
  aplicaciones: apps,
  etiquetas: [],
  pausar_al_salir: true,
  margen_salida_s: 3,
  reanudar_al_volver: true,
  meta_minutos: null,
  meta_palabras: null,
  meta_principal: 'palabras',
  interrumpir: false,
  palabras_por_hito: null,
  ofuscar: false,
  logros: true,
  sonido_logros: true,
  alarma_tiempo: false,
  alarma_palabras: false,
  sonido: null,
  sonido_palabras: 'tada',
  volumen: 3,
  ...mas,
});
const PREF = {
  silencio: false,
  sonido_principal: true,
  volumen_principal: 3,
  premios_principal: true,
  botones_principal: false,
  reducir_movimiento_principal: false,
  sonido_widget: true,
  volumen_widget: 3,
  hitos_widget: true,
  premios_widget: true,
  botones_widget: false,
  reducir_movimiento_widget: false,
  palabras_por_hito: 100,
  logros: true,
  // Los de serie dependen de lo que haya en la base: solo los enciende la prueba que los mira.
  logros_rachas: false,
  logros_concentracion: false,
  logros_superarse: false,
  logros_progreso: false,
  segundos_logro: 5,
  esquina_logros: 'abajo_derecha',
  noticia_sin_widget: 'widget',
  tema_principal: 'sistema',
  tema_widget: 'oscuro',
  zoom_principal: 100,
  zoom_widget: 100,
  opacidad_widget: 100,
  cambiar_opacidad_encima: false,
  opacidad_widget_encima: 100,
  bloquear_widget: false,
  calendario_objetivos: true,
  dias_papelera: 5,
};
async function ejecutar(guion) {
  try {
    await guion();
  } catch (e) {
    console.log('ERROR', e);
  } finally {
    hoja.p.kill();
    fuera.p.kill();
    app?.kill();
    process.exit();
  }
}
export {
  exe,
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  fuera,
  di,
  ordena,
  comprueba,
  medir,
  limpia,
  opciones,
  PREF,
  ejecutar,
  carpeta,
  aqui,
};
export const pid = () => app.pid;
export { proceso };
export const matar = async () => {
  app.kill();
  await dormir(1500);
};
/* El widget se ha cerrado solo: abrir otra vez la aplicación lo trae, y la segunda copia termina sola */
export const recuperar = async (w) => {
  w.cerrar();
  await dormir(500);
  spawn(exe, { env, stdio: 'ignore' });
  const p = await conectar(true);
  await dormir(800);
  await ordena(p, 'mostrar_widget');
  p.cerrar();
  await dormir(900);
  return conectar(false);
};
