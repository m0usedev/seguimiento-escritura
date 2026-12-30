// Ocultar y mostrar el widget desde la ventana principal.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import {
  dormir,
  abrir,
  conectar,
  hoja,
  di,
  ordena,
  comprueba,
  limpia,
  PREF,
  ejecutar,
  aqui,
} from './comun.mjs';
const p0 = spawn(aqui + '/widget.exe', [], { stdio: ['pipe', 'pipe', 'inherit'] }),
  l = readline.createInterface({ input: p0.stdout })[Symbol.asyncIterator]();
await l.next();
const z = async (x) => {
  p0.stdin.write(x + '\n');
  return (await l.next()).value;
};
await ejecutar(async () => {
  const app = abrir();
  let w = await conectar(false);
  await dormir(1200);
  const ver = async () => JSON.parse(await z('ver|' + app.pid));
  await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  await ordena(w, 'fijar_widget', { fijado: false });
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(1200);
  const dice = () => p.ev(`document.querySelector('.al-pie + button').textContent.trim()`);
  comprueba(
    'con el widget puesto ofrece ocultarlo',
    (await dice()) === 'Ocultar widgets',
    await dice(),
  );
  await p.foto('b-lateral.png');
  w.cerrar();
  await p.boton('Ocultar widgets');
  await dormir(700);
  comprueba(
    'lo oculta',
    !(await ver()).widget && (await dice()) === 'Mostrar widgets',
    await dice(),
  );
  await p.boton('Mostrar widgets');
  w = await conectar(false);
  await dormir(1200);
  let s = await ver();
  comprueba(
    'lo muestra delante',
    s.widget && s.abajo === 'WIDGET' && (await dice()) === 'Ocultar widgets',
    JSON.stringify([s.foco, s.abajo]),
  );
  await hoja.pedir('delante');
  await dormir(500);
  s = await ver();
  di('al ir a otra ventana:', s.abajo);
  ordena(w, 'quitar_widget').catch(() => {});
  await dormir(700);
  comprueba('si se quita con su ✕, el botón se entera', (await dice()) === 'Mostrar widgets');
  w.cerrar();
  p0.kill();
});
