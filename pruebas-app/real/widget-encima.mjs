// ¿Se queda el widget encima después de interrumpir? Con y sin decidir, y si estaba quitado.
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
  recuperar,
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
  tapa = proc('tapa.exe');
await z.l.next();
await tapa.l.next();
await ejecutar(async () => {
  const app = abrir();
  let w = await conectar(false);
  await dormir(1200);
  const ver = async () => JSON.parse(await z.pedir('ver|' + app.pid));
  const { hoja: h, proyecto } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  await ordena(w, 'fijar_widget', { fijado: false });
  for (const quitado of [false, true])
    for (const decide of [true, false]) {
      await hoja.pedir('delante');
      await ordena(w, 'iniciar_a_mano', {
        proyecto,
        opciones: opciones([h], { meta_palabras: 10, interrumpir: true }),
      });
      await dormir(300);
      if (quitado) {
        ordena(w, 'quitar_widget').catch(() => {});
        await dormir(700);
      }
      await hoja.pedir('teclas|12|aa ');
      if (quitado) {
        w.cerrar();
        w = await conectar(false);
      }
      await dormir(1200);
      const s0 = await ver();
      if (decide) {
        await w.boton('Seguir');
        await dormir(300);
      }
      await tapa.pedir('delante');
      await dormir(700);
      const s1 = await ver();
      comprueba(
        `${quitado ? 'estaba quitado' : 'estaba puesto'}, ${decide ? 'tras «Seguir»' : 'sin decidir'}: al ir a otra ventana baja`,
        s1.abajo !== 'WIDGET',
        JSON.stringify([s0.foco, s0.abajo, s1.foco, s1.abajo]),
      );
      if (quitado && decide) w = await recuperar(w);
      await ordena(w, 'abrir_resumen');
      await ordena(w, 'cerrar_resumen', {
        cierre: { nota: '', etiquetas: [], total: null, campos: [] },
      });
      const id = bd('select max(id) id from sesion')[0].id;
      await ordena(w, 'borrar', { tipo: 'sesion', id });
      await ordena(w, 'eliminar', { tipo: 'sesion', id });
    }
  z.p.kill();
  tapa.p.kill();
});
