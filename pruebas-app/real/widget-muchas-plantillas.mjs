// El widget con muchas plantillas: el desplegable, el teclado y los botones.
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
  di('clic', await z.pedir(`toca|${app.pid}|50|22`));
  await dormir(700);
  await z.pedir(`captura|${app.pid}|${aqui}/c-abierto.png`);
  for (let i = 0; i < n - 1; i++) await z.pedir(`tecla|${app.pid}|40`);
  await z.pedir(`tecla|${app.pid}|13`);
  await dormir(600);
  let v = await vista(w);
  comprueba(
    'elegir en él con ratón y teclado',
    v.plantilla?.id === (await suyas()).at(-1).id,
    v.plantilla?.nombre,
  );
  await w.foto('c-widget.png');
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
  // El widget que solo viene a dar la noticia
  for (const boton of ['Seguir', 'Finalizar'])
    for (const antes of ['quitado', 'puesto']) {
      await hoja.pedir('delante');
      await ordena(w, 'iniciar_a_mano', {
        proyecto,
        opciones: opciones([h], { meta_palabras: 10, interrumpir: true }),
      });
      await dormir(300);
      if (antes === 'quitado') {
        ordena(w, 'quitar_widget').catch(() => {});
        await dormir(600);
        w.cerrar();
      }
      hoja.pedir('teclas|12|aa ');
      if (antes === 'quitado') {
        await dormir(700);
        w = await conectar(false);
      }
      await dormir(1300);
      const cumplida = (await vista(w)).cumplida;
      await w.boton(boton);
      await dormir(1100);
      const s = await ver();
      const e = bd('select id,estado from sesion order by id desc limit 1')[0];
      comprueba(
        `${antes}, «${boton}»: lo hace y ${antes === 'quitado' ? 'se cierra' : 'se queda'}`,
        cumplida &&
          s.widget === (antes === 'puesto') &&
          (boton === 'Seguir' ? e.estado !== 'finalizada' : e.estado === 'finalizada'),
        JSON.stringify([s.widget, e.estado, s.foco]),
      );
      if (antes === 'quitado') {
        w.cerrar();
        let p;
        if (boton === 'Seguir') {
          await hoja.pedir('delante');
          await dormir(500);
          const a = bd('select estado from sesion order by id desc limit 1')[0].estado;
          di('  tras volver a escribir:', a);
          await z.pedir('bandeja|' + app.pid);
        }
        p = await conectar(true);
        await dormir(900);
        await ordena(p, 'abrir_resumen');
        await ordena(p, 'cerrar_resumen', {
          cierre: { nota: '', etiquetas: [], total: null, campos: [] },
        });
        await elimina(p, 'sesion', e.id);
        // Se vuelve a poner desde el menú: reiniciar es más sencillo que pulsarlo
        if (boton === 'Seguir' || antes === 'quitado') {
          p.cerrar();
          const f = await import('./comun.mjs');
          await f.matar();
          await dormir(500);
          const nuevo = abrir();
          app.pid2 = nuevo.pid;
          Object.defineProperty(app, 'pid', { value: nuevo.pid, configurable: true });
          w = await conectar(false);
          await dormir(1200);
        }
      } else {
        await ordena(w, 'abrir_resumen');
        await ordena(w, 'cerrar_resumen', {
          cierre: { nota: '', etiquetas: [], total: null, campos: [] },
        });
        await elimina(w, 'sesion', e.id);
      }
    }
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  z.p.kill();
});
