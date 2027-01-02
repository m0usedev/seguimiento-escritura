// El panel con la base de verdad: que cuadre con las sesiones y que recuerde lo elegido al reabrir.
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  ordena,
  comprueba,
  limpia,
  opciones,
  PREF,
  ejecutar,
  matar,
  VERSION,
} from './comun.mjs';

const ahora = new Date();
const HOY = [ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate()]
  .map((parte) => String(parte).padStart(2, '0'))
  .join('-');
const SIN_FILTROS = { proyecto: null, plantilla: null, etiquetas: [] };
const NOMBRE = 'E2E panel';

await ejecutar(async () => {
  abrir();
  let w = await conectar(false);
  await dormir(1200);
  comprueba('migra a la última', bd('pragma user_version')[0].user_version === VERSION);
  comprueba('relaciones sanas', bd('pragma foreign_key_check').length === 0);
  const { hoja: h } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  const actual = (await ordena(w, 'consultar_sesion')).proyecto?.id;
  const filtrosDeAntes = await ordena(w, 'consultar_filtros');
  const proyectos = async () => ordena(w, 'listar_proyectos');
  /** Quita lo que haya dejado esta prueba, también si la vez anterior se cortó. */
  const recoger = async () => {
    for (const { id } of (await proyectos()).filter(({ nombre }) => nombre === NOMBRE)) {
      await ordena(w, 'borrar', { tipo: 'proyecto', id });
      await ordena(w, 'eliminar', { tipo: 'proyecto', id });
    }
    for (const { id } of (await ordena(w, 'listar_calendarios')).filter(
      ({ nombre }) => nombre === NOMBRE,
    )) {
      await ordena(w, 'borrar_tarjeta', { tarjeta: { clase: 'calendario', id } });
    }
  };
  await recoger();
  await ordena(w, 'guardar_filtros', { filtros: SIN_FILTROS });
  await ordena(w, 'crear_proyecto', {
    ficha: { nombre: NOMBRE, color: '#ea580c', palabras_iniciales: 0, etiquetas: [] },
    plantillas: [],
  });
  const proyecto = (await proyectos()).find(({ nombre }) => nombre === NOMBRE).id;
  const ficha = {
    nombre: NOMBRE,
    color: '#7c3aed',
    vista: 'mes',
    medidas: [{ medida: 'escritas', objetivo: null, umbrales: [1, 20, 40, 1000] }],
    combinacion: 'media',
    filtros: { ...SIN_FILTROS, proyecto },
    ancho: 2,
    alto: 1,
    datos: ['sesiones', 'escritas', 'proyectos'].map((dato) => ({ dato, campo: null })),
  };
  const calendario = await ordena(w, 'guardar_calendario', { id: null, ficha });

  // Una sesión escrita de verdad.
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', { proyecto, opciones: opciones([h]) });
  await dormir(400);
  await hoja.pedir('teclas|50|aa ');
  await dormir(1500);
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  const [sesion] = bd(
    `select id, escritas, avance, trabajado_s from v_sesion where proyecto_id = ${proyecto}`,
  );
  const filtros = { ...SIN_FILTROS, proyecto };
  const { total, sesiones } = await ordena(w, 'detalle_de_dias', { filtros, dias: [HOY] });
  comprueba(
    'los totales del día son los de la sesión',
    sesion.escritas > 0 &&
      total.escritas === sesion.escritas &&
      total.avance === sesion.avance &&
      total.segundos === sesion.trabajado_s &&
      sesiones.map(({ id }) => id).join() === String(sesion.id),
    JSON.stringify({ sesion, total }),
  );

  const totales = await ordena(w, 'totales_de_calendario', {
    ficha,
    filtros: SIN_FILTROS,
    desde: HOY,
    hasta: HOY,
  });
  comprueba(
    'los datos de la tarjeta también',
    totales.total.escritas === sesion.escritas &&
      totales.total.sesiones === 1 &&
      totales.proyectos.map(({ nombre }) => nombre).join() === NOMBRE,
    JSON.stringify(totales),
  );

  // En la ventana, que se abre por el panel.
  await ordena(w, 'abrir_principal');
  let p = await conectar(true);
  await dormir(1200);
  comprueba('se abre por el panel', await p.ev(`!!document.querySelector('app-panel')`));
  const suyo = `[...document.querySelectorAll('.tarjetas > li')].find(l=>l.textContent.includes('${NOMBRE}'))`;
  const deHoy = `${suyo}.querySelector('[data-dia="${HOY}"]')`;
  const rotulo = await p.ev(`${deHoy}.getAttribute('aria-label')`);
  comprueba('el calendario pinta lo escrito', /Nivel 3 de 4/.test(rotulo), rotulo);
  await p.ev(`${deHoy}.click()`);
  await dormir(700);
  const detalle = await p.ev(`document.querySelector('app-detalle-dias')?.textContent`);
  comprueba('al elegir hoy sale su sesión', detalle?.includes(NOMBRE));
  const datos = await p.ev(`${suyo}.querySelector('app-datos-de-tramo')?.textContent`);
  comprueba(
    'sus datos salen en su orden',
    /^\s*Sesiones.*Palabras escritas/s.test(datos ?? ''),
    datos,
  );
  await p.foto('panel-real.png');
  await p.ev(
    `${suyo}.querySelector('.esquina').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))`,
  );
  await dormir(500);

  // Lo que se elige se recuerda.
  await p.ev(
    `(()=>{const s=document.querySelector('app-panel > .barra select.de-proyecto');s.value='${proyecto}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await dormir(200);
  await p.ev(
    `[...document.querySelectorAll('app-barra-filtros button')].find(b=>b.textContent.trim()==='Aplicar filtros').click()`,
  );
  await p.ev(
    `[...${suyo}.querySelectorAll('button')].find(b=>b.textContent.trim()==='Año').click()`,
  );
  await dormir(900);
  const cuadros = await p.ev(`${suyo}.querySelectorAll('.cuadro').length`);
  comprueba('el año entero', cuadros >= 365, cuadros);
  p.cerrar();
  w.cerrar();
  await matar();
  abrir();
  w = await conectar(false);
  await dormir(1200);
  await ordena(w, 'abrir_principal');
  p = await conectar(true);
  await dormir(1200);
  comprueba(
    'al reabrir sigue el filtro',
    (await p.ev(`document.querySelector('app-panel > .barra select.de-proyecto').value`)) ===
      String(proyecto),
  );
  comprueba('y el tamaño', (await p.ev(`${suyo}.dataset.ancho`)) === '3');
  comprueba('y la vista', (await p.ev(`${suyo}.querySelectorAll('.cuadro').length`)) >= 365);

  // Lo que va a la papelera deja de contar.
  await ordena(w, 'borrar', { tipo: 'sesion', id: sesion.id });
  const sin = await ordena(w, 'detalle_de_dias', { filtros, dias: [HOY] });
  comprueba('una sesión borrada no cuenta', sin.total.escritas === 0 && !sin.sesiones.length);

  await ordena(w, 'borrar_tarjeta', { tarjeta: { clase: 'calendario', id: calendario } });
  await recoger();
  await ordena(w, 'guardar_filtros', { filtros: filtrosDeAntes });
  if (actual) await ordena(w, 'elegir_proyecto', { id: actual });
  comprueba('al acabar, relaciones sanas', bd('pragma foreign_key_check').length === 0);
});
