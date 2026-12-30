// Sonidos de los desplegables, silencio compartido e icono junto al reloj.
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
  opciones,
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
const espia = (c) =>
  c.ev(
    `window.__s=[];if(!window.__e){window.__e=1;const o=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(t){__s.push('♪');return o.call(this,t)};for(const e of ['change','focusin'])document.addEventListener(e,x=>__s.push(e+':'+x.target.tagName),true)}`,
  );
const toma = (c) => c.ev('__s.splice(0).join(" ")');
await ejecutar(async () => {
  const app = abrir();
  let w = await conectar(false);
  await dormir(1500);
  const ver = async () => JSON.parse(await z('ver|' + app.pid));
  const { proyecto } = await limpia(w);
  await ordena(w, 'elegir_proyecto', { id: proyecto });
  await ordena(w, 'guardar_preferencias', {
    preferencias: { ...PREF, botones_widget: true, botones_principal: true },
  });
  await ordena(w, 'fijar_widget', { fijado: true });
  const ids = [];
  for (const n of ['Mañanas', 'Tardes', 'Fin de semana', 'Revisión rápida']) {
    await ordena(w, 'guardar_plantilla', {
      id: null,
      ficha: { nombre: n + ' e2e', proyecto_id: proyecto, ...opciones([]) },
    });
  }
  await ordena(w, 'elegir_plantilla', { id: null });
  await dormir(400);
  await z(`captura|${app.pid}|${aqui}/s-widget.png`);
  await espia(w);
  await z(`toca|${app.pid}|50|30`);
  await dormir(600);
  const a = await toma(w);
  comprueba(
    'widget: abrir suena y se queda abierto',
    a.includes('♪') && (await w.ev(`document.querySelector('select.plantilla').matches(':open')`)),
    a,
  );
  await z(`captura|${app.pid}|${aqui}/s-abierto.png`);
  await z(`tecla|${app.pid}|40`);
  await dormir(250);
  await z(`tecla|${app.pid}|40`);
  await dormir(250);
  const m = await toma(w);
  comprueba('moverse con las flechas suena', m.split('♪').length >= 3, m);
  await z(`toca|${app.pid}|50|75`);
  await dormir(500);
  const e = await toma(w);
  comprueba(
    'elegir con el ratón suena',
    e.includes('change') && e.includes('♪') && !!(await ordena(w, 'consultar_sesion')).plantilla,
    e + ' ' + (await ordena(w, 'consultar_sesion')).plantilla?.nombre,
  );
  // Icono junto al reloj
  await ordena(w, 'fijar_widget', { fijado: false });
  await hoja.pedir('delante');
  await dormir(300);
  await z('bandeja|' + app.pid);
  await dormir(900);
  let s = await ver();
  comprueba(
    'el icono trae el widget si está abierto',
    s.foco === 'WIDGET' && s.abajo === 'WIDGET',
    s.foco,
  );
  // Desaparecer y volver a mitad
  const mira = `(()=>{const m=document.querySelector('main');return getComputedStyle(m.querySelector('header .icono')).opacity+' '+m.className})()`;
  await ordena(w, 'quitar_widget');
  await dormir(120);
  const medio = await w.ev(mira);
  await ordena(w, 'mostrar_widget');
  await dormir(900);
  comprueba(
    'si se vuelve a pedir mientras se va, se queda',
    +medio.split(' ')[0] < 1 && (await ver()).widget && (await w.ev(mira)).startsWith('1'),
    medio + ' → ' + (await w.ev(mira)),
  );
  // Silencio compartido
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(1200);
  await p.foto('s-principal.png');
  await w.ev(
    `document.querySelector('[aria-label="Silenciar la aplicación y el widget"]').click()`,
  );
  await dormir(400);
  comprueba(
    'silenciar en el widget cambia también la aplicación',
    (await p.ev(`document.querySelector('.al-pie').textContent.trim()`)) === 'Quitar silencio',
  );
  await espia(p);
  await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
  await dormir(300);
  comprueba('y no suena nada', !(await toma(p)).includes('♪'));
  await p.ev(`document.querySelector('.al-pie').click()`);
  await dormir(400);
  comprueba(
    'quitarlo en la aplicación cambia el widget',
    await w.ev(`!!document.querySelector('[aria-label="Silenciar la aplicación y el widget"]')`),
  );
  await p.ev(`document.querySelector('[data-apartado=sesiones]').click()`);
  await dormir(200);
  comprueba('y vuelve a sonar', (await toma(p)).includes('♪'));
  // Desaparece de verdad, y con el widget quitado el icono abre la aplicación
  await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
  await dormir(700);
  await p.ev(
    `(()=>{const s=document.querySelector('[name=tema_widget]');s.scrollIntoView({block:'center'});s.focus()})()`,
  );
  await p.orden('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: ' ',
    code: 'Space',
    windowsVirtualKeyCode: 32,
    text: ' ',
  });
  await dormir(500);
  await p.foto('s-ajustes.png');
  await p.orden('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  });
  for (const x of (await ordena(p, 'listar_plantillas')).filter((x) => x.nombre.endsWith('e2e'))) {
    await ordena(p, 'borrar', { tipo: 'plantilla', id: x.id });
    await ordena(p, 'eliminar', { tipo: 'plantilla', id: x.id });
  }
  w.cerrar();
  await ordena(p, 'quitar_widget');
  await dormir(900);
  await hoja.pedir('delante');
  await z('bandeja|' + app.pid);
  await dormir(700);
  s = await ver();
  comprueba(
    'con el widget quitado, el icono abre la aplicación',
    !s.widget && s.foco === 'Seguimiento de escritura',
    s.foco,
  );
  await ordena(p, 'guardar_preferencias', { preferencias: PREF });
  p0.kill();
});
