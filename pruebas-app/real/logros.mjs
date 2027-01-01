// Los logros: dónde salen, que no quitan el foco ni pausan, que se van, se apilan, se callan y se guardan. Y uno de serie.
import path from 'node:path';
import {
  aqui,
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
  pid,
  proceso,
} from './comun.mjs';
const sitio = proceso(path.join(aqui, 'monitores.exe'), []);
await sitio.lista();
/** Las ventanas de los logros que hay: la que mide 300 píxeles de ancho, según la escala. */
const ventanas = async (escala) =>
  JSON.parse(await sitio.pedir(`ventanas|${pid()}`)).filter(
    ({ ancho }) => Math.abs(ancho - 300 * escala) <= 2,
  );
const tarjetas = (l) =>
  l.ev(`[...document.querySelectorAll('.puesto:not(.sale)')].map(t=>t.innerText.trim())`);

await ejecutar(async () => {
  abrir();
  const w = await conectar(false);
  await dormir(1200);
  const { hoja: h, proyecto } = await limpia(w);
  const pon = (p) =>
    ordena(w, 'guardar_preferencias', {
      preferencias: { ...PREF, palabras_por_hito: 10, segundos_logro: 3, ...p },
    });
  // La hoja de prueba está en el monitor principal. El widget, en el centro, no estorba.
  const monitor = JSON.parse(await sitio.pedir('monitores')).find((uno) => uno.principal);
  const escala = monitor.dpi / 96;
  const logros = () => ventanas(escala);
  const esquina = ({ x, y, ancho, alto }) =>
    [
      y - monitor.ly < 60 * escala ? 'arriba' : 'abajo',
      x - monitor.lx < 60 * escala ? 'izquierda' : 'derecha',
      Math.min(
        Math.abs(x - monitor.lx - 40 * escala),
        Math.abs(monitor.lx + monitor.lan - x - ancho - 40 * escala),
      ) < 3 &&
      Math.min(
        Math.abs(y - monitor.ly - 40 * escala),
        Math.abs(monitor.ly + monitor.lal - y - alto - 40 * escala),
      ) < 3
        ? 'con su margen'
        : 'MARGEN',
    ].join(' ');
  const lugar = await ordena(w, 'consultar_lugar_widget');
  await ordena(w, 'elegir_lugar_widget', { cuadro: 'centro', monitor: null });
  await pon({});
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', { proyecto, opciones: opciones([h]) });
  await dormir(400);
  const sesion = (await ordena(w, 'consultar_sesion')).numero;
  const palabras = (n) => hoja.pedir(`teclas|${n}|aa `);

  // Uno solo
  comprueba('sin logros no hay ventana', (await logros()).length === 0);
  await palabras(11);
  let l = await conectar('logros');
  await dormir(900);
  let [v] = await logros();
  comprueba(
    'sale abajo a la derecha',
    v && esquina(v) === 'abajo derecha con su margen',
    v && esquina(v),
  );
  comprueba('mide una tarjeta', v && Math.abs(v.alto - 64 * escala) <= 2, JSON.stringify(v));
  comprueba('dice cuánto', /^10 palabras/.test((await tarjetas(l))[0]), await tarjetas(l));
  await l.foto('logros-uno.png');
  const tk = await palabras(2);
  // Las cifras llegan a la interfaz una vez por segundo como mucho.
  await dormir(1300);
  let s = await ordena(w, 'consultar_sesion');
  comprueba(
    'no quita el foco ni pausa',
    !v?.foco && tk === 'ok' && s.situacion === 'activa' && s.avance === 13,
    [tk, s.situacion, s.avance],
  );
  l.cerrar();
  await dormir(3500);
  comprueba('se va sola', (await logros()).length === 0);

  // Al pulsarla
  await pon({ segundos_logro: 30 });
  await palabras(8);
  l = await conectar('logros');
  await dormir(900);
  [v] = await logros();
  const clic = await sitio.pedir(
    `pulsa|${pid()}|${v.x + Math.round(v.ancho / 2)}|${v.y + Math.round(v.alto / 2)}`,
  );
  l.cerrar();
  await dormir(900);
  s = await ordena(w, 'consultar_sesion');
  comprueba(
    'al pulsarla se va, sin pausar',
    clic === 'ok' && !(await logros()).length && s.situacion === 'activa',
    [clic, s.situacion, (await logros()).length],
  );

  // Apiladas: cinco hitos, tres a la vista
  await pon({ segundos_logro: 30, esquina_logros: 'arriba_izquierda' });
  for (let i = 0; i < 5; i++) await palabras(10);
  l = await conectar('logros');
  await dormir(1200);
  [v] = await logros();
  const vistas = await tarjetas(l);
  comprueba(
    'como mucho tres, arriba a la izquierda',
    vistas.length === 3 && v && esquina(v) === 'arriba izquierda con su margen',
    [vistas.length, v && esquina(v)],
  );
  comprueba('miden tres tarjetas', v && Math.abs(v.alto - 208 * escala) <= 3, v?.alto);
  await l.foto('logros-tres.png');
  await l.ev(`document.querySelector('.puesto button').click()`);
  await dormir(900);
  const despues = await tarjetas(l);
  comprueba(
    'al irse una entra la que esperaba',
    despues.length === 3 && despues[0] === vistas[1],
    despues.join(' / '),
  );
  for (let i = 0; i < 6; i++) {
    // Al irse la última se cierra la página, y ya no contesta nadie.
    await Promise.race([
      l.ev(`document.querySelector('.puesto:not(.sale) button')?.click()`),
      dormir(400),
    ]);
    await dormir(100);
  }
  l.cerrar();
  await dormir(900);
  comprueba('con la última se cierra la ventana', (await logros()).length === 0);

  // Callados
  await pon({ logros: false });
  await palabras(10);
  await dormir(1200);
  comprueba('apagados en los ajustes no salen', (await logros()).length === 0);
  await pon({});
  await ordena(w, 'mostrar_logros', { mostrar: false });
  await palabras(10);
  await dormir(1200);
  comprueba('apagados en la sesión tampoco', (await logros()).length === 0);
  await ordena(w, 'mostrar_logros', { mostrar: true });

  // Ofuscados
  await ordena(w, 'ofuscar_sesion', { ofuscar: true });
  await palabras(10);
  l = await conectar('logros');
  await dormir(900);
  comprueba(
    'ofuscados salen sin cifras',
    !/\d/.test((await tarjetas(l)).join()),
    await tarjetas(l),
  );
  l.cerrar();

  // Guardados. Se callan antes de finalizar: el resumen los tiene que enseñar sin abrir el detalle
  await ordena(w, 'mostrar_logros', { mostrar: false });
  await ordena(w, 'abrir_resumen');
  const p = await conectar(true);
  await dormir(1500);
  const enResumen = await p.ev(
    `(l=>l&&!l.closest('details')&&l.checkVisibility()?l.querySelectorAll('li').length:0)(document.querySelector('app-resumen app-lista-logros'))`,
  );
  await p.foto('logros-resumen.png');
  p.cerrar();
  const guardados = bd(
    `select valor from logro where sesion_id=${sesion} and tipo='hito' order by valor`,
  ).map((uno) => uno.valor);
  const { avance } = bd(`select avance from v_sesion where id=${sesion}`)[0];
  const tocan = Array.from({ length: Math.floor(avance / 10) }, (_, i) => (i + 1) * 10);
  comprueba('se guardan todos, también los callados', guardados.join() === tocan.join(), [
    avance,
    guardados.join(),
  ]);
  comprueba(
    'callados, se ven en el resumen',
    enResumen > 0 && enResumen === guardados.length,
    enResumen,
  );
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  await ordena(w, 'borrar', { tipo: 'sesion', id: sesion });
  await ordena(w, 'eliminar', { tipo: 'sesion', id: sesion });

  // De serie: un proyecto al que le faltan cinco palabras para una cifra redonda
  const NOMBRE = 'E2E serie';
  const quita = async () => {
    for (const uno of (await ordena(w, 'listar_proyectos')).filter((p) => p.nombre === NOMBRE)) {
      await ordena(w, 'borrar', { tipo: 'proyecto', id: uno.id });
      await ordena(w, 'eliminar', { tipo: 'proyecto', id: uno.id });
    }
  };
  await quita();
  await ordena(w, 'crear_proyecto', {
    ficha: {
      nombre: NOMBRE,
      color: '#ea580c',
      palabras_iniciales: 9995,
      etiquetas: [],
    },
    plantillas: [],
  });
  const deSerie = (await ordena(w, 'listar_proyectos')).find((p) => p.nombre === NOMBRE).id;
  await pon({
    palabras_por_hito: 0,
    segundos_logro: 30,
    logros_progreso: true,
  });
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', {
    proyecto: deSerie,
    opciones: opciones([h]),
  });
  await dormir(400);
  await palabras(8);
  // Salta al guardar, que es cada diez segundos.
  await dormir(11500);
  l = await conectar('logros');
  await dormir(900);
  const redondas = await tarjetas(l);
  comprueba(
    'la cifra redonda sale al guardar',
    redondas.some((una) => /Cifra redonda\s+10\.000 palabras/.test(una)),
    redondas.join(' / '),
  );
  await l.foto('logros-serie.png');
  l.cerrar();
  const rachas = await ordena(w, 'consultar_rachas', { sesion: null });
  comprueba('hoy ya cuenta en la racha', rachas.escritura.actual >= 1, JSON.stringify(rachas));
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  await quita();
  await ordena(w, 'elegir_proyecto', { id: proyecto });

  await ordena(w, 'elegir_lugar_widget', {
    cuadro: lugar.cuadro,
    monitor: lugar.monitor,
  });
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  di('fin');
  sitio.p.kill();
});
