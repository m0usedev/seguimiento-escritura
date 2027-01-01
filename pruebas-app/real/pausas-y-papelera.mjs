// La 0.3.2 en Windows: pausa con la propia aplicación, interrupción, papelera, zoom y botones del widget.
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  fuera,
  di,
  ordena,
  comprueba,
  limpia,
  opciones,
  PREF,
  ejecutar,
  recuperar,
  VERSION,
} from './comun.mjs';
const vista = (w) => ordena(w, 'consultar_sesion');
const creadas = [];
const tirar = async (w) => {
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
};
await ejecutar(async () => {
  const antes = bd('select count(*) n from sesion')[0].n;
  abrir();
  let w = await conectar(false);
  await dormir(1200);
  comprueba(
    'migra y conserva las sesiones',
    bd('select count(*) n from sesion')[0].n === antes &&
      bd('pragma user_version')[0].user_version === VERSION,
    antes,
  );
  const { hoja: h, proyecto } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  // Pausa con la ventana principal delante
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', { proyecto, opciones: opciones([h]) });
  await dormir(300);
  await hoja.pedir('teclas|5|aa ');
  await dormir(300);
  await ordena(w, 'abrir_principal');
  let p = await conectar(true);
  await dormir(900);
  let v;
  await hoja.pedir('delante');
  await dormir(500);
  v = await vista(w);
  comprueba('al volver se reanuda', v.situacion === 'activa' && v.contando, v.situacion);
  await tirar(w);
  const a = bd('select max(id) id from sesion')[0].id;
  creadas.push(a);
  // Esperar a un clic y margen 0: tras iniciar en la propia aplicación arranca al entrar
  await ordena(w, 'abrir_principal');
  await dormir(500);
  await ordena(w, 'iniciar_a_mano', {
    proyecto,
    opciones: opciones([h], { margen_salida_s: 0, reanudar_al_volver: false }),
  });
  await dormir(700);
  v = await vista(w);
  const parada = v.situacion;
  await hoja.pedir('delante');
  await dormir(500);
  v = await vista(w);
  comprueba(
    'iniciada desde la aplicación, arranca al entrar',
    v.situacion === 'activa' && v.contando,
    parada + ' → ' + v.situacion,
  );
  await tirar(w);
  creadas.push(bd('select max(id) id from sesion')[0].id);
  // Papelera
  const total = async () =>
    (await ordena(w, 'listar_proyectos')).find((x) => x.id === proyecto)?.total;
  const t0 = await total();
  const av = bd('select avance from v_sesion where id=' + a)[0].avance;
  await ordena(w, 'borrar', { tipo: 'sesion', id: a });
  const t1 = await total();
  await ordena(w, 'recuperar', { tipo: 'sesion', id: a });
  comprueba(
    'borrar resta y recuperar devuelve',
    av > 0 && t1 === t0 - av && (await total()) === t0,
    [t0, av, t1],
  );
  await ordena(w, 'borrar', { tipo: 'proyecto', id: proyecto });
  const pap = await ordena(w, 'listar_papelera');
  const sin = await total();
  await ordena(w, 'recuperar', { tipo: 'proyecto', id: proyecto });
  comprueba(
    'un proyecto va y vuelve entero',
    sin === undefined && pap[0].tipo === 'proyecto' && (await total()) === t0,
    pap[0].sesiones + ' sesiones',
  );
  // Inicio, tema y zoom
  await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
  await dormir(300);
  await w.ev(`document.querySelector('[aria-label="Abrir la aplicación por el inicio"]').click()`);
  await dormir(700);
  comprueba(
    'el botón del widget lleva al inicio',
    await p.ev(`!!document.querySelector('app-sesiones')`),
  );
  const medida = (c) =>
    c.ev(`[innerWidth,innerHeight,outerWidth,outerHeight,+devicePixelRatio.toFixed(2)]`);
  const m0 = await medida(w);
  await ordena(w, 'guardar_preferencias', {
    preferencias: {
      ...PREF,
      zoom_widget: 150,
      zoom_principal: 150,
      tema_principal: 'oscuro',
      tema_widget: 'claro',
    },
  });
  await dormir(900);
  const m1 = await medida(w);
  comprueba(
    'el widget crece con el zoom y todo cabe',
    Math.abs(m1[0] - 280) <= 1 && Math.abs(m1[1] - m0[1]) <= 1 && m1[4] > m0[4] * 1.4,
    JSON.stringify([m0, m1]),
  );
  di('principal', await medida(p));
  comprueba(
    'cada ventana con su tema',
    (await w.ev(`!document.documentElement.classList.contains('dark')`)) &&
      (await p.ev(`document.documentElement.classList.contains('dark')`)),
  );
  await w.foto('n-widget.png');
  await p.foto('n-principal.png');
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  await dormir(300);
  // Interrumpir al cumplir la meta, con el widget quitado
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', {
    proyecto,
    opciones: opciones([h], { meta_palabras: 20, interrumpir: true }),
  });
  await dormir(300);
  ordena(w, 'quitar_widget').catch(() => {});
  await dormir(900);
  v = await vista(p);
  comprueba('quitar el widget no para la sesión', v.situacion === 'activa', v.situacion);
  await hoja.pedir('delante');
  await dormir(300);
  await hoja.pedir('teclas|30|aa ');
  w.cerrar();
  await dormir(800);
  w = await conectar(false);
  await dormir(1500);
  v = await vista(w);
  comprueba(
    'se para sola en la meta',
    v.cumplida && v.situacion === 'en_pausa' && v.pausa === 'manual' && v.avance === 20,
    JSON.stringify([v.situacion, v.avance]),
  );
  comprueba(
    'el widget vuelve con la noticia y el foco',
    /Meta cumplida/.test(await w.texto()),
    'foco: ' + (await w.ev('document.hasFocus()')),
  );
  await w.foto('n-noticia.png');
  await w.boton('Seguir');
  await dormir(300);
  w = await recuperar(w);
  await hoja.pedir('delante');
  await dormir(400);
  await hoja.pedir('teclas|5|aa ');
  await dormir(1200);
  v = await vista(w);
  comprueba(
    '«Seguir» continúa contando el extra',
    !v.cumplida && v.situacion === 'activa' && v.avance === 25,
    v.avance,
  );
  await tirar(w);
  creadas.push(bd('select max(id) id from sesion')[0].id);
  for (const id of creadas) {
    await ordena(w, 'borrar', { tipo: 'sesion', id });
    await ordena(w, 'eliminar', { tipo: 'sesion', id });
  }
  comprueba(
    'eliminar no deja restos',
    bd('select count(*) n from sesion')[0].n === antes &&
      bd('select count(*) n from registro_palabras where sesion_id in (' + creadas + ')')[0].n ===
        0,
  );
});
