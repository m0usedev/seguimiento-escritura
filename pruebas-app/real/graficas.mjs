// Las gráficas con la base de verdad: que cuadren con la sesión, con una y con varias medidas, que
// se dibujen, que al pulsar un elemento salga su sesión y que se recuerden.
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
const ULTIMOS = { periodo: 'ultimos30', desde: null, hasta: null };
const NOMBRE = 'E2E graficas';
const mide = (medida, mas = {}) => ({
  medida,
  campo: null,
  calculo: 'suma',
  forma: 'barras',
  color: null,
  ...mas,
});

await ejecutar(async () => {
  abrir();
  let w = await conectar(false);
  await dormir(1200);
  comprueba('migra a la última', bd('pragma user_version')[0].user_version === VERSION);
  const { hoja: h } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  const actual = (await ordena(w, 'consultar_sesion')).proyecto?.id;
  const filtrosDeAntes = await ordena(w, 'consultar_filtros');
  const fechasDeAntes = await ordena(w, 'consultar_fechas');
  const proyectos = async () => ordena(w, 'listar_proyectos');
  /** Quita lo que haya dejado esta prueba, también si la vez anterior se cortó. */
  const recoger = async () => {
    for (const { id } of (await proyectos()).filter(({ nombre }) => nombre === NOMBRE)) {
      await ordena(w, 'borrar', { tipo: 'proyecto', id });
      await ordena(w, 'eliminar', { tipo: 'proyecto', id });
    }
    const suyas = (await ordena(w, 'listar_graficas')).filter(({ nombre }) => nombre === NOMBRE);
    for (const { id } of suyas)
      await ordena(w, 'borrar_tarjeta', { tarjeta: { clase: 'grafica', id } });
  };
  await recoger();
  await ordena(w, 'guardar_filtros', { filtros: SIN_FILTROS });
  await ordena(w, 'guardar_fechas', { fechas: ULTIMOS });
  await ordena(w, 'crear_proyecto', {
    ficha: {
      nombre: NOMBRE,
      color: '#ea580c',
      palabras_iniciales: 0,
      etiquetas: [],
    },
    plantillas: [],
  });
  const proyecto = (await proyectos()).find(({ nombre }) => nombre === NOMBRE).id;
  const ficha = {
    nombre: NOMBRE,
    tipo: 'ejes',
    medidas: [mide('escritas', { color: '#7c3aed' }), mide('tiempo', { forma: 'lineas' })],
    agrupacion: 'dia',
    filtros: { ...SIN_FILTROS, proyecto },
    desvinculada: false,
    ancho: 2,
    alto: 1,
  };
  const grafica = await ordena(w, 'guardar_grafica', { id: null, ficha });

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
    `select id, escritas, trabajado_s from v_sesion where proyecto_id = ${proyecto}`,
  );

  // Cada agrupación reparte lo mismo.
  const serie = (cambios, dias = []) =>
    ordena(w, 'serie_de_grafica', {
      ficha: { ...ficha, ...cambios },
      filtros: SIN_FILTROS,
      fechas: ULTIMOS,
      dias,
    });
  const suma = ({ puntos }) => puntos.reduce((total, { valores }) => total + (valores[0] ?? 0), 0);
  for (const agrupacion of ['dia', 'semana', 'mes', 'hora', 'proyecto', 'aplicacion']) {
    const suya = await serie({ agrupacion, medidas: [mide('escritas')] });
    comprueba(
      `por ${agrupacion}, lo de la sesión`,
      sesion.escritas > 0 && suya.totales[0] === sesion.escritas && suma(suya) === sesion.escritas,
      `${suya.totales[0]} y ${suma(suya)} de ${sesion.escritas}`,
    );
  }
  const [palabras, tiempo] = (await serie({})).totales;
  comprueba(
    'las dos medidas a la vez',
    palabras === sesion.escritas && tiempo === sesion.trabajado_s,
    `${palabras} y ${tiempo}`,
  );

  // En la ventana.
  await ordena(w, 'abrir_principal');
  let p = await conectar(true);
  await dormir(1200);
  const suya = `document.querySelector('[data-tarjeta="grafica-${grafica}"]')`;
  /** Baja hasta ella y espera a que llegue ECharts. */
  const verla = async () => {
    await p.ev(`${suya}.scrollIntoView()`);
    for (let i = 0; i < 40 && !(await p.ev(`!!${suya}.querySelector('svg path')`)); i++) {
      await dormir(100);
    }
    await dormir(800);
  };
  await verla();
  const pintado = await p.ev(
    `[...${suya}.querySelectorAll('svg path')].some(t=>t.getAttribute('fill')?.toLowerCase()==='#7c3aed')`,
  );
  comprueba('se dibuja en la aplicación, con su color', pintado);
  const total = await p.ev(`${suya}.querySelector('.totales').textContent`);
  comprueba('con la cifra de la sesión', total.includes(String(sesion.escritas)), total);
  await p.foto('graficas-real.png');
  // Desde la tabla, que es como se llega con el teclado. El clic en el dibujo se mira en `vista/`.
  await p.ev(
    `[...${suya}.querySelectorAll('button')].find(b=>b.textContent.includes('Ver en tabla')).click()`,
  );
  await dormir(300);
  await p.ev(
    `[...${suya}.querySelectorAll('tbody tr')].find(t=>t.querySelector('td').textContent.trim()==='${sesion.escritas}').querySelector('button').click()`,
  );
  await dormir(600);
  const sesiones = await p.ev(`${suya}.querySelectorAll('.cuando').length`);
  comprueba('al pulsar el día sale su sesión', sesiones === 1, sesiones);
  await p.foto('graficas-real-elemento.png');
  await p.ev(
    `${suya}.querySelector('.esquina').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))`,
  );
  await p.ev(
    `(()=>{const s=document.querySelector('select.de-fechas');s.value='ultimos7';s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await dormir(200);
  await p.ev(
    `[...document.querySelectorAll('app-barra-filtros button')].find(b=>b.textContent.trim()==='Aplicar filtros').click()`,
  );
  await dormir(700);

  // Lo elegido se recuerda.
  p.cerrar();
  w.cerrar();
  await matar();
  abrir();
  w = await conectar(false);
  await dormir(1200);
  await ordena(w, 'abrir_principal');
  p = await conectar(true);
  await dormir(1200);
  const fechas = await p.ev(`document.querySelector('select.de-fechas').value`);
  comprueba('al reabrir siguen las fechas', fechas === 'ultimos7', fechas);
  comprueba('y el tamaño', (await p.ev(`${suya}.dataset.ancho`)) === '3');
  await verla();
  comprueba('y se vuelve a dibujar', await p.ev(`!!${suya}.querySelector('svg path')`));

  // Lo que va a la papelera deja de contar.
  await ordena(w, 'borrar', { tipo: 'sesion', id: sesion.id });
  comprueba('una sesión borrada no cuenta', !(await serie({}, [HOY])).totales[0]);

  await recoger();
  await ordena(w, 'guardar_filtros', { filtros: filtrosDeAntes });
  await ordena(w, 'guardar_fechas', { fechas: fechasDeAntes });
  if (actual) await ordena(w, 'elegir_proyecto', { id: actual });
  comprueba('al acabar, relaciones sanas', bd('pragma foreign_key_check').length === 0);
});
