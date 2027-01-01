// Pausa al usar la propia aplicación, con clics de verdad en el widget.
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
const p = spawn(aqui + '/widget.exe', [], { stdio: ['pipe', 'pipe', 'inherit'] }),
  l = readline.createInterface({ input: p.stdout })[Symbol.asyncIterator]();
await l.next();
const z = async (x) => {
  p.stdin.write(x + '\n');
  return (await l.next()).value;
};
await ejecutar(async () => {
  const app = abrir();
  const w = await conectar(false);
  await dormir(1200);
  const ver = async () => JSON.parse(await z('ver|' + app.pid));
  const vista = () => ordena(w, 'consultar_sesion');
  const { hoja: h, proyecto } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  await ordena(w, 'fijar_widget', { fijado: true });
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', { proyecto, opciones: opciones([h]) });
  await dormir(300);
  await hoja.pedir('teclas|5|aa ');
  await dormir(300);
  di('clic en el widget:', await z('clic|' + app.pid));
  await dormir(800);
  let v = await vista(),
    f = await ver();
  comprueba(
    'widget: dentro del margen aún no se pausa',
    f.foco === 'WIDGET' && v.situacion === 'activa',
    JSON.stringify([f.foco, v.situacion, v.contando]),
  );
  await dormir(3500);
  v = await vista();
  comprueba(
    'widget: pasado el margen se pausa',
    v.situacion === 'en_pausa' && v.pausa === 'salida',
    JSON.stringify([v.situacion, v.pausa, v.trabajado_s]),
  );
  await w.foto('p-widget.png');
  console.log(await w.texto());
  await hoja.pedir('delante');
  await dormir(500);
  v = await vista();
  comprueba('widget: al volver se reanuda', v.situacion === 'activa' && v.contando);
  await z('clic|' + app.pid);
  await w.ev(`document.querySelector('[aria-label="Abrir la aplicación por el inicio"]').click()`);
  const c = await conectar(true);
  await dormir(4500);
  f = await ver();
  v = await vista();
  comprueba(
    'principal: se pausa',
    f.foco !== 'WIDGET' && v.situacion === 'en_pausa' && v.pausa === 'salida',
    JSON.stringify([f.foco, v.situacion, v.pausa, v.salido_a]),
  );
  await c.foto('p-principal.png');
  console.log((await c.texto()).slice(0, 140));
  await hoja.pedir('delante');
  await dormir(500);
  v = await vista();
  comprueba('principal: al volver se reanuda', v.situacion === 'activa' && v.contando);
  await z('clic|' + app.pid);
  await dormir(200);
  await w.boton('Pausar');
  await dormir(4000);
  v = await vista();
  comprueba('pausar en el widget es a mano', v.pausa === 'manual');
  await w.boton('Reanudar');
  await dormir(300);
  await hoja.pedir('delante');
  await dormir(500);
  v = await vista();
  comprueba('reanudar en el widget arranca al volver', v.situacion === 'activa' && v.contando);
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  const id = bd('select max(id) id from sesion')[0].id;
  di('tiempo repartido', JSON.stringify(bd('select * from tramo_foco where sesion_id=' + id)));
  await ordena(w, 'fijar_widget', { fijado: false });
  await ordena(w, 'borrar', { tipo: 'sesion', id });
  await ordena(w, 'eliminar', { tipo: 'sesion', id });
  p.kill();
});
