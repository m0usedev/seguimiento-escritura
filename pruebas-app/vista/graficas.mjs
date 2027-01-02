// Las gráficas del panel: que se dibujen de verdad con ECharts en todos sus tipos, con una y con
// varias medidas, mezcladas con los calendarios. Que sigan las fechas y los días elegidos, que al
// pulsar un elemento salga lo suyo, su formulario y que quepan en la ventana más pequeña.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
const ok = (nombre, bien, detalle = '') => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, detalle);
};
const HOY = '2027-01-02';

/** Baja hasta una gráfica y espera a que ECharts llegue y termine de dibujar. */
async function ver(v, id) {
  await v.ev(`document.querySelector('[data-tarjeta="grafica-${id}"]').scrollIntoView()`);
  for (let i = 0; i < 40; i++) {
    if (await v.ev(`!!document.querySelector('[data-tarjeta="grafica-${id}"] svg path')`)) break;
    await dormir(50);
  }
  await dormir(800);
}
const nada = async (v, que) => {
  const sobra = await v.ev(
    `(()=>{const m=document.querySelector('main');return m.scrollWidth-m.clientWidth})()`,
  );
  ok(`${que}: nada se sale a lo ancho`, sobra <= 0, sobra);
};
const sinErrores = (v, que) => ok(`${que}: sin errores`, !v.errores.length, v.errores.join(' / '));
/** Elige en un desplegable o escribe en un campo. */
const poner = (v, selector, valor, suceso = 'change') =>
  v.ev(
    `(()=>{const c=document.querySelector('${selector}');c.value=${JSON.stringify(valor)};c.dispatchEvent(new Event('${suceso}',{bubbles:true}))})()`,
  );
const pedidas = (v) => v.ev(`LLAMADAS.filter(l=>l[0]==='serie_de_grafica').length`);
const suya = (id) => `document.querySelector('[data-tarjeta="grafica-${id}"]')`;
/** Pulsa de verdad un punto de una gráfica, dicho en partes de su ancho y de su alto. */
async function pulsarEn(v, id, ancho, alto) {
  const { x, y } = await v.ev(
    `(()=>{const r=${suya(id)}.querySelector('.lienzo').getBoundingClientRect();return{x:r.x+r.width*${ancho},y:r.y+r.height*${alto}}})()`,
  );
  await v.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (const type of ['mousePressed', 'mouseReleased']) {
    await v.cdp('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
  }
  await dormir(500);
}
const ultima = (v) => v.ev(`LLAMADAS.filter(l=>l[0]==='serie_de_grafica').at(-1)[1]`);

/** Las de fábrica, y lo que se hace con ellas. */
async function usar(oscuro) {
  const que = oscuro ? 'oscuro' : 'claro';
  const v = await abrir({
    ancho: 1200,
    alto: 840,
    oscuro,
    simulado: simulado({ fecha: HOY }),
  });
  await dormir(500);
  await ver(v, 1);
  await v.foto(`graficas-${que}`);
  await ver(v, 3);
  await v.foto(`graficas-${que}-abajo`);
  const colores = await v.ev(
    `[...document.querySelectorAll('[data-tarjeta="grafica-1"] svg path')].map(p=>p.getAttribute('fill')?.toLowerCase())`,
  );
  const suyo = oscuro ? '#0fa596' : '#0d9488';
  ok(`${que}: las barras llevan el color del tema`, colores.includes(suyo), [...new Set(colores)]);
  if (oscuro) {
    sinErrores(v, que);
    return v.cerrar();
  }

  // El globo, con el ratón encima.
  await ver(v, 1);
  const donde = await v.ev(
    `(()=>{const r=document.querySelector('[data-tarjeta="grafica-1"] .lienzo').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,
  );
  await v.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...donde });
  await dormir(400);
  const globo = await v.ev(
    `document.querySelector('[data-tarjeta="grafica-1"] .lienzo').textContent`,
  );
  ok('el globo dice la cifra y el día', /palabras?.* de 202[67]/.test(globo), globo.slice(-60));
  await v.foto('graficas-globo');

  await v.ev(
    `[...document.querySelectorAll('[data-tarjeta="grafica-1"] button')].find(b=>b.textContent.includes('tabla')).click()`,
  );
  await dormir(200);
  const filas = await v.ev(
    `document.querySelectorAll('[data-tarjeta="grafica-1"] tbody tr').length`,
  );
  ok('la tabla tiene una fila por día', filas === 30, filas);
  await v.foto('graficas-tabla');

  // Un elemento, pulsando en lo alto de su columna, donde no hay barra.
  await v.pulsar('Ver la gráfica');
  await ver(v, 1);
  await pulsarEn(v, 1, 0.5, 0.15);
  const clave = await v.ev(`LLAMADAS.filter(l=>l[0]==='elemento_de_grafica').at(-1)?.[1].clave`);
  ok('al pulsar una columna se pide lo de ese día', /^202[67]-/.test(clave), clave);
  const quedan = await v.ev(
    `[...${suya(1)}.querySelectorAll('tbody tr')].map(t=>t.textContent.trim())`,
  );
  ok('queda su fila, con sus sesiones y lo añadido a mano', quedan.length === 6, quedan.length);
  await v.foto('graficas-elemento');
  await v.pulsar('Ver la gráfica');

  // Las fechas y los días elegidos.
  await poner(v, '.de-fechas', 'ultimos7');
  await dormir(200);
  await v.pulsar('Aplicar filtros');
  await dormir(300);
  ok('siguen el filtro de fechas', (await ultima(v)).fechas.periodo === 'ultimos7');
  const dia = `document.querySelector('app-calendario-panel [data-dia="2027-01-01"]')`;
  await v.ev(`${dia}.scrollIntoView({block:'center'})`);
  const punto = await v.ev(
    `(()=>{const r=${dia}.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,
  );
  for (const type of ['mousePressed', 'mouseReleased']) {
    await v.cdp('Input.dispatchMouseEvent', {
      type,
      ...punto,
      button: 'left',
      clickCount: 1,
    });
  }
  const desde = Date.now();
  let dias = '';
  while (!dias && Date.now() - desde < 3000) {
    await dormir(50);
    dias = (await ultima(v)).dias.join();
  }
  ok('los días elegidos mandan', dias === '2027-01-01', `${dias}, a los ${Date.now() - desde} ms`);
  await v.ev(`document.querySelector('app-filtro-fechas').scrollIntoView({block:'center'})`);
  await v.foto('graficas-dias');
  sinErrores(v, 'usar');
  await v.cerrar();
}

/** Crear una, cambiándolo todo. */
async function configurar() {
  const v = await abrir({
    ancho: 1200,
    alto: 840,
    simulado: simulado({ fecha: HOY }),
  });
  await dormir(500);
  await v.pulsar('Nueva tarjeta');
  await dormir(300);
  await v.foto('graficas-nueva');
  await v.ev(`document.querySelectorAll('app-nueva-tarjeta .globo button')[1].click()`);
  await dormir(1000);
  await v.foto('graficas-formulario');
  await poner(v, 'form [name=forma_0]', 'area');
  await poner(v, 'form [name=calculo_0]', 'acumulado');
  await poner(v, 'form [name=nombre]', 'Todo lo escrito', 'input');
  await dormir(1200);
  ok('al acumular se ve al momento', (await ultima(v)).ficha.medidas[0].calculo === 'acumulado');
  await v.foto('graficas-formulario-area');
  await v.pulsar('Añadir otra medida');
  await v.pulsar('Añadir otra medida');
  await dormir(1200);
  ok('con tres medidas', (await ultima(v)).ficha.medidas.length === 3);
  await nada(v, 'configurando tres medidas');
  await v.foto('graficas-formulario-varias');
  const antes = await pedidas(v);
  await v.pulsar('Guardar gráfica');
  await dormir(900);
  const suya = await v.ev(`LLAMADAS.find(l=>l[0]==='guardar_grafica')[1]`);
  ok('se guarda', suya.id === null && suya.ficha.nombre === 'Todo lo escrito');
  ok('y se vuelve a leer poco', (await pedidas(v)) - antes <= 1, (await pedidas(v)) - antes);
  sinErrores(v, 'configurar');
  await v.cerrar();
}

/** Una de cada tipo, con lo que más cuesta dibujar. */
const DE_TODO = [
  {
    nombre: 'Por proyecto',
    medida: 'escritas',
    agrupacion: 'proyecto',
    ancho: 2,
  },
  {
    nombre: 'Por etiqueta',
    medida: 'tiempo',
    agrupacion: 'etiqueta',
    ancho: 2,
  },
  {
    nombre: 'Avance',
    medida: 'avance',
    agrupacion: 'dia',
    ancho: 2,
    conNegativos: true,
  },
  {
    nombre: 'Ritmo',
    medida: 'ritmo',
    agrupacion: 'dia',
    medidas: [{ medida: 'ritmo', forma: 'lineas' }],
    ancho: 2,
  },
  {
    nombre: 'Área',
    medidas: [{ medida: 'escritas', forma: 'area', calculo: 'acumulado' }],
    agrupacion: 'mes',
  },
  {
    nombre: 'Tabla',
    medida: 'sesiones',
    agrupacion: 'dia_semana',
    tipo: 'tabla',
  },
  {
    nombre: 'Total',
    medida: 'escritas',
    agrupacion: 'dia',
    tipo: 'cifra',
    ancho: 1,
  },
  {
    nombre: 'Horas',
    medida: 'tiempo',
    agrupacion: 'dia',
    tipo: 'cifra',
    ancho: 1,
  },
];

/** Con varias medidas, y lo que más cuesta de ellas. */
const LINEA = { medida: 'tiempo', forma: 'lineas' };
const DE_VARIAS = [
  {
    nombre: 'Palabras y tiempo',
    medidas: [{ medida: 'escritas' }, LINEA],
    ancho: 3,
  },
  {
    nombre: 'Las cuatro',
    medidas: [
      { medida: 'escritas' },
      LINEA,
      { medida: 'sesiones', forma: 'area' },
      { medida: 'ritmo', forma: 'lineas' },
    ],
    ancho: 3,
    alto: 2,
  },
  {
    nombre: 'Con negativos',
    medidas: [{ medida: 'avance' }, LINEA],
    conNegativos: true,
  },
  {
    nombre: 'Relación',
    tipo: 'dispersion',
    medidas: [{ medida: 'tiempo' }, { medida: 'escritas' }],
  },
  {
    nombre: 'Por proyecto',
    medidas: [{ medida: 'escritas' }, { medida: 'tiempo' }],
    agrupacion: 'proyecto',
    alto: 2,
  },
  {
    nombre: 'Tabla de tres',
    tipo: 'tabla',
    medidas: [{ medida: 'escritas' }, { medida: 'tiempo' }, { medida: 'ritmo' }],
  },
].map((una) => ({ agrupacion: 'dia', ancho: 2, ...una }));

async function varias(oscuro) {
  const que = oscuro ? 'varias-oscuro' : 'varias';
  const op = { fecha: HOY, graficas: DE_VARIAS };
  const v = await abrir({
    ancho: 1200,
    alto: 900,
    oscuro,
    simulado: simulado(op),
  });
  await dormir(500);
  for (const id of [1, 2, 3, 5]) {
    await ver(v, id);
    await v.foto(`graficas-${que}-${id}`);
  }
  if (!oscuro) {
    await ver(v, 4);
    const puntos = await v.ev(`${suya(4)}.querySelectorAll('svg path').length`);
    ok('la dispersión pinta puntos', puntos > 5, puntos);
    const leyenda = await v.ev(`${suya(2)}.querySelectorAll('.totales .muestra').length`);
    ok('cada medida sale en la leyenda', leyenda === 4, leyenda);
  }
  await nada(v, que);
  sinErrores(v, que);
  await v.cerrar();
}

/** La circular y el mapa de calor: dibujo, pulsar y tabla. */
const CIRCULAR_Y_MAPA = [
  { nombre: 'Por proyecto', tipo: 'circular', medida: 'escritas', agrupacion: 'proyecto' },
  { nombre: 'Muchos', tipo: 'circular', medida: 'tiempo', agrupacion: 'proyecto', muchas: true },
  { nombre: 'Mapa', tipo: 'mapa_calor', medida: 'escritas', agrupacion: 'hora', ancho: 3 },
  {
    nombre: 'Mapa con su color',
    tipo: 'mapa_calor',
    medidas: [{ medida: 'ritmo', color: '#aa3366' }],
    agrupacion: 'hora',
  },
  { nombre: 'Estrecha', tipo: 'circular', medida: 'escritas', agrupacion: 'plantilla', ancho: 1 },
];

async function circularYMapa(oscuro) {
  const que = oscuro ? 'circular-oscuro' : 'circular';
  const op = { fecha: HOY, graficas: CIRCULAR_Y_MAPA };
  const v = await abrir({ ancho: 1200, alto: 900, oscuro, simulado: simulado(op) });
  await dormir(500);
  for (const id of [1, 3, 5]) {
    await ver(v, id);
    await v.foto(`graficas-${que}-${id}`);
  }
  await nada(v, que);
  if (!oscuro) {
    const nombres = await v.ev(
      `[...${suya(2)}.querySelectorAll('.leyenda .nombre')].map(n=>n.textContent)`,
    );
    ok('seis partes, con las demás en «Otros»', nombres.length === 6, nombres.join(', '));
    const pedida = `LLAMADAS.filter(l=>l[0]==='elemento_de_grafica').at(-1)?.[1].clave`;
    // La primera parte empieza arriba y va hacia la derecha.
    await ver(v, 1);
    const radio = await v.ev(
      `(()=>{const r=${suya(1)}.querySelector('.lienzo').getBoundingClientRect();return Math.min(r.width,r.height)*.41/r.width})()`,
    );
    await pulsarEn(v, 1, 0.5 + radio, 0.5);
    ok('al pulsar una parte se pide la suya', (await v.ev(pedida)) === '1', await v.ev(pedida));
    await v.foto('graficas-circular-elemento');
    // Un cuadro del mapa con algo: el primero que no tiene el fondo de vacío.
    await ver(v, 3);
    const cuadro = await v.ev(
      `(()=>{const r=${suya(3)}.querySelector('.lienzo').getBoundingClientRect();const p=[...${suya(3)}.querySelectorAll('svg path')].find(p=>p.getAttribute('fill')==='rgb(11,95,88)');const c=p.getBoundingClientRect();return{x:(c.x+c.width/2-r.x)/r.width,y:(c.y+c.height/2-r.y)/r.height}})()`,
    );
    await pulsarEn(v, 3, cuadro.x, cuadro.y);
    const clave = await v.ev(pedida);
    ok('al pulsar un cuadro se pide su día y su hora', /^[0-6]-\d+$/.test(clave), clave);
    await v.foto('graficas-mapa-elemento');
  }
  sinErrores(v, que);
  await v.cerrar();
}

async function tipos() {
  const op = { fecha: HOY, graficas: DE_TODO, fechas: { periodo: 'todo' } };
  const v = await abrir({ ancho: 1200, alto: 900, simulado: simulado(op) });
  await dormir(500);
  for (const id of [1, 3, 5]) {
    await ver(v, id);
    await v.foto(`graficas-tipos-${id}`);
  }
  const aviso = await v.ev(
    `document.querySelector('[data-tarjeta="grafica-2"] app-lienzo').textContent`,
  );
  ok('avisa de las etiquetas que no caben', /Hay \d+ más/.test(aviso));
  await nada(v, 'todos los tipos');
  sinErrores(v, 'tipos');
  await v.cerrar();
}

async function pequena() {
  const op = {
    fecha: HOY,
    graficas: [...DE_TODO.slice(0, 3), DE_VARIAS[1], ...CIRCULAR_Y_MAPA.slice(1, 3)],
    fechas: { periodo: 'entre', desde: '2026-12-01', hasta: HOY },
  };
  const v = await abrir({ ancho: 600, alto: 440, simulado: simulado(op) });
  await dormir(500);
  await nada(v, 'pequeña');
  await v.foto('graficas-pequena-filtros');
  for (const id of [1, 4, 5, 6]) {
    await ver(v, id);
    await v.foto(`graficas-pequena-${id}`);
  }
  await v.ev(`${suya(4)}.querySelector('app-botones-tarjeta button').click()`);
  await dormir(900);
  await nada(v, 'pequeña, configurando');
  await v.foto('graficas-pequena-formulario');
  sinErrores(v, 'pequeña');
  await v.cerrar();
}

/** Sin datos, con la sesión ofuscada y con fallo. */
async function raras() {
  const ofuscada = simulado({
    fecha: HOY,
    sesion: { situacion: 'activa', ofuscada: true },
  });
  const v = await abrir({ ancho: 1200, alto: 840, simulado: ofuscada });
  await dormir(500);
  await ver(v, 1);
  const tapada = await v.ev(
    `document.querySelector('[data-tarjeta="grafica-1"] .dentro').classList.contains('ofuscado')`,
  );
  ok('con la sesión ofuscada, lo de hoy no se lee', tapada);
  await v.foto('graficas-ofuscada');
  await v.cerrar();

  const rota = simulado({ fecha: HOY, fallan: ['serie_de_grafica'] });
  const f = await abrir({ ancho: 1200, alto: 840, simulado: rota });
  await dormir(700);
  const texto = await f.ev(`document.querySelector('.tarjetas').textContent`);
  ok('si no se puede leer, lo dice', texto.includes('No se ha podido leer'));
  await f.cerrar();
}

// Sin decir nada se pasan todas, de dos en dos. Con un nombre, solo esa parte.
const PARTES = {
  usar: () => Promise.all([usar(false), configurar()]),
  tipos: () => Promise.all([usar(true), tipos()]),
  varias: () => Promise.all([varias(false), varias(true)]),
  circular: () => Promise.all([circularYMapa(false), circularYMapa(true)]),
  pequena: () => Promise.all([pequena(), raras()]),
};
const pedida = process.argv[2];
if (pedida && !PARTES[pedida]) throw new Error(`No hay parte «${pedida}»`);
for (const parte of pedida ? [pedida] : Object.keys(PARTES)) await PARTES[parte]();
console.log(mal ? `${mal} mal` : 'Todo bien');
process.exit(mal ? 1 : 0);
