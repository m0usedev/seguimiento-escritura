// Pantalla completa, zoom, edición de la plantilla desde el widget, hitos y quién da la noticia.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  di,
  ordena,
  comprueba,
  limpia,
  opciones,
  PREF,
  ejecutar,
  aqui,
} from './comun.mjs';
const proc = (x) => {
  const p = spawn(aqui + '/' + x, [], { stdio: ['pipe', 'pipe', 'inherit'] }),
    l = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  return {
    l,
    pedir: async (x) => {
      p.stdin.write(x + '\n');
      return (await l.next()).value;
    },
    p,
  };
};
const z = proc('widget.exe'),
  m = proc('marco.exe');
await z.l.next();
await m.l.next();
const vista = (w) => ordena(w, 'consultar_sesion');
const tirar = async (w) => {
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  const id = bd('select max(id) id from sesion')[0].id;
  await ordena(w, 'borrar', { tipo: 'sesion', id });
  await ordena(w, 'eliminar', { tipo: 'sesion', id });
};
const tecla = (c, k) =>
  c.ev(
    `document.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',ctrlKey:true,bubbles:true,cancelable:true}))`,
  );
const confeti = async (c) => {
  let n = 0;
  for (let i = 0; i < 12; i++) {
    n = Math.max(n, await c.ev(`document.querySelectorAll('.papelito').length`));
    if (n) break;
    await dormir(100);
  }
  return n;
};
await ejecutar(async () => {
  const app = abrir();
  let w = await conectar(false);
  await dormir(1200);
  const maxi = async (x) => JSON.parse(await m.pedir(x + '|' + app.pid));
  const { hoja: h, proyecto } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  // Clic en el icono
  await ordena(w, 'abrir_principal');
  let p = await conectar(true);
  await dormir(1200);
  comprueba('un clic en el icono abre la aplicación', (await maxi('ver')).hay);
  // Maximizada
  await maxi('max');
  await tecla(p, '+');
  await dormir(500);
  let v = await maxi('ver');
  comprueba(
    'Ctrl + no la saca de pantalla completa',
    v.max && (await p.ev('devicePixelRatio')) > 1.05,
    JSON.stringify(v),
  );
  await ordena(p, 'guardar_preferencias', { preferencias: { ...PREF, botones_widget: true } });
  await dormir(400);
  comprueba('otro ajuste tampoco', (await maxi('ver')).max);
  await ordena(p, 'guardar_preferencias', { preferencias: { ...PREF, zoom_principal: 150 } });
  await dormir(400);
  const max = (await maxi('ver')).max;
  v = await maxi('normal');
  await dormir(400);
  v = await maxi('ver');
  comprueba(
    'al restaurarla cabe todo al 150 %',
    max && !v.max && v.ancho >= 900,
    JSON.stringify(v),
  );
  await ordena(p, 'guardar_preferencias', { preferencias: PREF });
  // Zoom con el teclado en el widget
  await tecla(w, '+');
  await dormir(500);
  const g = await w.ev('[outerWidth,devicePixelRatio]');
  comprueba(
    'Ctrl + agranda el widget y no la ventana',
    bd("select valor from ajuste where clave='zoom_widget'")[0].valor === '110' &&
      bd("select valor from ajuste where clave='zoom_principal'")[0].valor === '100',
    g,
  );
  await tecla(w, '0');
  await dormir(300);
  // Editar la plantilla desde el widget, con la principal abierta y cerrada
  for (const x of (await ordena(w, 'listar_plantillas')).filter((x) => x.nombre === 'Prueba e2e')) {
    await ordena(w, 'borrar', { tipo: 'plantilla', id: x.id });
    await ordena(w, 'eliminar', { tipo: 'plantilla', id: x.id });
  }
  const antes = await ordena(w, 'listar_plantillas');
  await ordena(w, 'guardar_plantilla', {
    id: null,
    ficha: {
      nombre: 'Prueba e2e',
      proyecto_id: proyecto,
      ...opciones([h], { palabras_por_hito: 10 }),
    },
  });
  const pl = (await ordena(w, 'listar_plantillas')).find((x) => x.nombre === 'Prueba e2e');
  const elegida = (await vista(w)).plantilla?.id ?? null;
  await ordena(w, 'elegir_plantilla', { id: pl.id });
  await dormir(300);
  const editar = () => w.boton('Editar plantilla');
  const nombre = () =>
    p.ev(
      `document.querySelector('app-plantillas-proyecto input[name=nombre]')?.value+' / '+document.querySelector('[name=palabras_por_hito]')?.value`,
    );
  await w.foto('u-plantilla.png');
  await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
  await dormir(300);
  await editar();
  await dormir(900);
  comprueba(
    'editar desde el widget, con la aplicación abierta',
    (await nombre()) === 'Prueba e2e / 10',
    await nombre(),
  );
  await p.foto('u-editar.png');
  p.cerrar();
  await maxi('cerrar');
  await dormir(800);
  if ((await maxi('ver')).hay) di('sigue abierta');
  await editar();
  p = await conectar(true);
  await dormir(1500);
  comprueba(
    'editar desde el widget, con la aplicación cerrada',
    (await nombre()) === 'Prueba e2e / 10',
    await nombre(),
  );
  // Hito propio de la plantilla
  await hoja.pedir('delante');
  await w.ev(
    `window.__n=0;new MutationObserver(()=>{}).observe(document.body,{childList:true});const a=Element.prototype.animate;Element.prototype.animate=function(k,o){if(JSON.stringify(k).includes('rotate(-1.5deg)'))window.__n++;return a.call(this,k,o)}`,
  );
  await ordena(w, 'iniciar_sesion');
  await dormir(300);
  const tk = await hoja.pedir('teclas|24|aa ');
  await dormir(1500);
  const n = await w.ev('window.__n');
  comprueba('hitos de la plantilla, cada 10', n >= 1 && (await vista(w)).avance === 24, [
    n + ' botes',
    tk,
    (await vista(w)).avance,
  ]);
  await tirar(w);
  await ordena(w, 'elegir_plantilla', { id: elegida });
  await ordena(w, 'borrar', { tipo: 'plantilla', id: pl.id });
  await ordena(w, 'eliminar', { tipo: 'plantilla', id: pl.id });
  comprueba(
    'sin restos de la plantilla',
    (await ordena(w, 'listar_plantillas')).length === antes.length,
  );
  // Noticia con el widget quitado
  for (const quien of ['widget', 'principal'])
    for (const abierta of [true, false]) {
      if (quien === 'widget' && !abierta) continue;
      await ordena(p, 'guardar_preferencias', {
        preferencias: { ...PREF, noticia_sin_widget: quien },
      });
      await hoja.pedir('delante');
      await ordena(p, 'iniciar_a_mano', {
        proyecto,
        opciones: opciones([h], { meta_palabras: 10, interrumpir: true }),
      });
      await dormir(300);
      w.cerrar();
      await ordena(p, 'quitar_widget');
      await dormir(1000);
      if (!abierta) {
        p.cerrar();
        await maxi('cerrar');
        await dormir(900);
        await hoja.pedir('delante');
      }
      const t = Date.now();
      hoja.pedir('teclas|12|aa ');
      let c;
      if (quien === 'widget') c = w = await conectar(false);
      else if (abierta) c = p;
      else c = p = await conectar(true);
      const n = await confeti(c);
      const seg = ((Date.now() - t) / 1000).toFixed(1);
      await dormir(300);
      if (quien === 'principal') await c.foto(`u-noticia-${abierta}.png`);
      await dormir(500);
      v = await vista(c);
      const f = await maxi('ver');
      comprueba(
        `noticia en ${quien}${quien === 'principal' ? (abierta ? ' abierta' : ' cerrada') : ''}: confeti y delante`,
        n > 0 &&
          v.cumplida &&
          (quien === 'widget'
            ? JSON.parse(await z.pedir('ver|' + app.pid)).foco === 'WIDGET'
            : f.foco),
        JSON.stringify([n, seg, v.avance, f.foco, v.situacion, await z.pedir('ver|' + app.pid)]),
      );
      if (quien === 'principal')
        comprueba('  y el widget no aparece', !JSON.parse(await z.pedir('ver|' + app.pid)).widget);
      await tirar(c);
      if (quien === 'principal') {
        await z.pedir('ver|' + app.pid);
      }
    }
  await ordena(p, 'guardar_preferencias', { preferencias: PREF });
  z.p.kill();
  m.p.kill();
});
