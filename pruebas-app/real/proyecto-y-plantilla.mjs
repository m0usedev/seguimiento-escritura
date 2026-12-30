// El proyecto y la plantilla se eligen desde la ventana principal y desde el widget.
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
await ejecutar(async () => {
  const app = abrir();
  let w = await conectar(false);
  await dormir(1500);
  const { proyecto, hoja: h } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  await ordena(w, 'fijar_widget', { fijado: true });
  const largo = 'Relatos larguísimos de invierno e2e';
  for (const p of (await ordena(w, 'listar_proyectos')).filter((p) => p.nombre === largo)) {
    await ordena(w, 'borrar', { tipo: 'proyecto', id: p.id });
    await ordena(w, 'eliminar', { tipo: 'proyecto', id: p.id });
  }
  await ordena(w, 'crear_proyecto', {
    ficha: { nombre: largo, color: '#ea580c', palabras_iniciales: 0, etiquetas: [] },
    plantillas: [],
  });
  const otro = (await ordena(w, 'listar_proyectos')).find((p) => p.nombre === largo).id;
  const antes = (await ordena(w, 'consultar_sesion')).plantilla?.id ?? null;
  await ordena(w, 'guardar_plantilla', {
    id: null,
    ficha: { nombre: 'Plantilla con proyecto propio e2e', proyecto_id: proyecto, ...opciones([h]) },
  });
  const t = (await ordena(w, 'listar_plantillas')).find((x) => x.nombre.endsWith('propio e2e')).id;
  await ordena(w, 'elegir_plantilla', { id: t });
  const actual = async () => (await ordena(w, 'consultar_sesion')).proyecto?.id;
  comprueba('la plantilla trae su proyecto', (await actual()) === proyecto);
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(1300);
  await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(900);
  await p.ev(
    `[...document.querySelectorAll('li.tarjeta')].find(l=>l.textContent.includes(${JSON.stringify(largo)})).querySelectorAll('button').forEach(b=>b.textContent.trim()==='Usar este'&&b.click())`,
  );
  await dormir(500);
  comprueba(
    '«Usar este» cambia el proyecto aunque la plantilla tenga el suyo',
    (await actual()) === otro,
  );
  await p.foto('o-principal.png');
  await w.foto(`o-widget.png`);
  // con ratón, en el widget
  await z(`toca|${app.pid}|20|11`);
  await dormir(600);
  comprueba(
    'el desplegable se abre y no se elige nada sin querer',
    (await w.ev(`document.querySelector('select.proyecto').matches(':open')`)) &&
      (await actual()) === otro,
  );
  await w.foto(`o-abierto.png`);
  const pos = await w.ev(
    `(()=>{const o=[...document.querySelectorAll('select.proyecto option')].find(o=>o.value==='${proyecto}').getBoundingClientRect();return [Math.round((o.x+40)/innerWidth*100),Math.round((o.y+o.height/2)/innerHeight*100)]})()`,
  );
  await z(`toca|${app.pid}|${pos[0]}|${pos[1]}`);
  await dormir(600);
  comprueba('se cambia desde el widget', (await actual()) === proyecto, pos);
  comprueba(
    'y la aplicación lo enseña',
    (await p.ev(`document.querySelector('.barra .nombre').textContent`)) ===
      (await ordena(w, 'consultar_sesion')).proyecto.nombre,
  );
  // sesión a mano con otro proyecto: la siguiente vuelve al de la plantilla
  await ordena(w, 'iniciar_a_mano', { proyecto: otro, opciones: opciones([h]) });
  await dormir(400);
  comprueba(
    'en sesión es un botón con su proyecto',
    (await w.ev(`document.querySelector('button.proyecto').textContent.trim()`)) === largo,
  );
  await w.foto(`o-sesion.png`);
  const n = (await ordena(w, 'consultar_sesion')).numero;
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  comprueba('tras una a mano, vale ese proyecto', (await actual()) === otro);
  await ordena(w, 'elegir_proyecto', { id: otro });
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_sesion');
  await dormir(400);
  const v = await ordena(w, 'consultar_sesion');
  comprueba('iniciar usa el elegido a mano', v.proyecto.id === otro && v.plantilla === null);
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  comprueba('y se mantiene', (await actual()) === otro);
  // montaje a cámara parada
  await dormir(300);
  for (const ms of [60, 150, 240, 330, 450, 600]) {
    await w.ev(
      `(()=>{const m=document.querySelector('main');m.classList.remove('montando');m.offsetWidth;m.classList.add('montando');m.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=${ms}})})()`,
    );
    await dormir(120);
    await w.foto(`m-${ms}.png`);
  }
  for (const ms of [60, 140, 210]) {
    await w.ev(
      `(()=>{const m=document.querySelector('main');m.classList.remove('montando','fuera');m.offsetWidth;m.classList.add('fuera');m.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=${ms}})})()`,
    );
    await dormir(120);
    await w.foto(`f-${ms}.png`);
  }
  await w.ev(`document.querySelector('main').classList.remove('fuera')`);
  await ordena(w, 'elegir_plantilla', { id: antes });
  for (const x of [
    ['plantilla', t],
    ['proyecto', otro],
  ]) {
    await ordena(w, 'borrar', { tipo: x[0], id: x[1] });
    await ordena(w, 'eliminar', { tipo: x[0], id: x[1] });
  }
  await ordena(w, 'elegir_proyecto', { id: proyecto });
  await ordena(w, 'fijar_widget', { fijado: false });
  p0.kill();
});
