// El desplegable de plantillas del widget, abierto varias veces.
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
const z = proc('widget.exe');
await z.l.next();
const vista = (w) => ordena(w, 'consultar_sesion');
const elimina = async (c, tipo, id) => {
  await ordena(c, 'borrar', { tipo, id });
  await ordena(c, 'eliminar', { tipo, id });
};
await ejecutar(async () => {
  const app = abrir();
  let w = await conectar(false);
  await dormir(1200);
  const ver = async () => JSON.parse(await z.pedir('ver|' + app.pid));
  const { hoja: h, proyecto } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, botones_widget: true } });
  await ordena(w, 'fijar_widget', { fijado: true });
  await ordena(w, 'elegir_proyecto', { id: proyecto });
  const elegida = (await vista(w)).plantilla?.id ?? null;
  const suyas = async () => (await vista(w)).plantillas;
  for (const nombre of ['Prueba A', 'Prueba con un nombre bastante largo para el widget'])
    await ordena(w, 'guardar_plantilla', {
      id: null,
      ficha: { nombre, proyecto_id: proyecto, ...opciones([h]) },
    });
  const pl = (await ordena(w, 'listar_plantillas')).filter(
    (x) => x.nombre.startsWith('Prueba A') || x.nombre.startsWith('Prueba con'),
  );
  await ordena(w, 'elegir_plantilla', { id: null });
  await dormir(400);
  const n = await w.ev(`document.querySelector('select.plantilla').options.length`);
  comprueba('el desplegable trae todas', n === (await suyas()).length + 1, n);
  for (let vez = 1; vez <= 5; vez++) {
    await ordena(w, 'elegir_plantilla', { id: null });
    await dormir(500);
    await z.pedir(`toca|${app.pid}|50|30`);
    await dormir(250);
    const a = await w.ev(
      `[document.querySelector('select.plantilla').matches(':open'),document.hasFocus()]`,
    );
    await dormir(450);
    const b = await w.ev(
      `[document.querySelector('select.plantilla').matches(':open'),document.hasFocus()]`,
    );
    for (let i = 0; i < n - 1; i++) await z.pedir(`tecla|${app.pid}|40`);
    await z.pedir(`tecla|${app.pid}|13`);
    await dormir(600);
    const v = await vista(w);
    comprueba(
      'vez ' + vez,
      v.plantilla?.id === (await suyas()).at(-1).id,
      `abierto/foco a los 250 ms ${a}, a los 700 ms ${b}`,
    );
  }
  await ordena(w, 'elegir_plantilla', { id: pl.at(-1).id });
  await dormir(300);
  await w.foto('c-largo.png');
  comprueba(
    'no se sale nada',
    await w.ev(
      `document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight`,
    ),
  );
  await ordena(w, 'elegir_plantilla', { id: elegida });
  for (const x of pl) await elimina(w, 'plantilla', x.id);
  await ordena(w, 'fijar_widget', { fijado: false });
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  z.p.kill();
});
