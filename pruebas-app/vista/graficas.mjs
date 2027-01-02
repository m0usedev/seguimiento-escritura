// Las gráficas del panel: que se dibujen de verdad con ECharts en todos sus tipos, que sigan las
// fechas y los días elegidos, su formulario y que quepan en la ventana más pequeña.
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
  await v.ev(`document.querySelector('.graficas [data-tarjeta="${id}"]').scrollIntoView()`);
  for (let i = 0; i < 40; i++) {
    if (await v.ev(`!!document.querySelector('.graficas [data-tarjeta="${id}"] svg path')`)) break;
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
    `[...document.querySelectorAll('.graficas [data-tarjeta="1"] svg path')].map(p=>p.getAttribute('fill')?.toLowerCase())`,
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
    `(()=>{const r=document.querySelector('.graficas [data-tarjeta="1"] .lienzo').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,
  );
  await v.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...donde });
  await dormir(400);
  const globo = await v.ev(
    `document.querySelector('.graficas [data-tarjeta="1"] .lienzo').textContent`,
  );
  ok('el globo dice la cifra y el día', /palabras?.* de 202[67]/.test(globo), globo.slice(-60));
  await v.foto('graficas-globo');

  await v.ev(
    `[...document.querySelectorAll('.graficas [data-tarjeta="1"] button')].find(b=>b.textContent.includes('tabla')).click()`,
  );
  await dormir(200);
  const filas = await v.ev(
    `document.querySelectorAll('.graficas [data-tarjeta="1"] tbody tr').length`,
  );
  ok('la tabla tiene una fila por día', filas === 30, filas);
  await v.foto('graficas-tabla');

  // Las fechas y los días elegidos.
  await poner(v, '.de-fechas', 'ultimos7');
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
  await dormir(500);
  ok('los días elegidos mandan', (await ultima(v)).dias.join() === '2027-01-01');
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
  await v.pulsar('Nueva gráfica');
  await dormir(1000);
  await v.foto('graficas-formulario');
  await poner(v, 'form [name=tipo]', 'area');
  await poner(v, 'form [name=calculo]', 'acumulado');
  await poner(v, 'form [name=nombre]', 'Todo lo escrito', 'input');
  await dormir(1200);
  ok('al acumular se ve al momento', (await ultima(v)).ficha.calculo === 'acumulado');
  await v.foto('graficas-formulario-area');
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
    tipo: 'lineas',
    ancho: 2,
  },
  {
    nombre: 'Área',
    medida: 'escritas',
    agrupacion: 'mes',
    tipo: 'area',
    calculo: 'acumulado',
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

async function tipos() {
  const op = { fecha: HOY, graficas: DE_TODO, fechas: { periodo: 'todo' } };
  const v = await abrir({ ancho: 1200, alto: 900, simulado: simulado(op) });
  await dormir(500);
  for (const id of [1, 3, 5]) {
    await ver(v, id);
    await v.foto(`graficas-tipos-${id}`);
  }
  const aviso = await v.ev(
    `document.querySelector('.graficas [data-tarjeta="2"] app-lienzo').textContent`,
  );
  ok('avisa de las etiquetas que no caben', /Hay \d+ más/.test(aviso));
  await nada(v, 'todos los tipos');
  sinErrores(v, 'tipos');
  await v.cerrar();
}

async function pequena() {
  const op = {
    fecha: HOY,
    graficas: DE_TODO.slice(0, 4),
    fechas: { periodo: 'entre', desde: '2026-12-01', hasta: HOY },
  };
  const v = await abrir({ ancho: 600, alto: 440, simulado: simulado(op) });
  await dormir(500);
  await nada(v, 'pequeña');
  await v.foto('graficas-pequena-filtros');
  for (const id of [1, 3]) {
    await ver(v, id);
    await v.foto(`graficas-pequena-${id}`);
  }
  await v.ev(
    `document.querySelector('.graficas [data-tarjeta="1"] app-botones-tarjeta button').click()`,
  );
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
    `document.querySelector('.graficas [data-tarjeta="1"] .dentro').classList.contains('ofuscado')`,
  );
  ok('con la sesión ofuscada, lo de hoy no se lee', tapada);
  await v.foto('graficas-ofuscada');
  await v.cerrar();

  const rota = simulado({ fecha: HOY, fallan: ['serie_de_grafica'] });
  const f = await abrir({ ancho: 1200, alto: 840, simulado: rota });
  await dormir(700);
  const texto = await f.ev(`document.querySelector('.graficas').textContent`);
  ok('si no se puede leer, lo dice', texto.includes('No se ha podido leer'));
  await f.cerrar();
}

await Promise.all([usar(false), configurar()]);
await Promise.all([usar(true), tipos()]);
await Promise.all([pequena(), raras()]);
console.log(mal ? `${mal} mal` : 'Todo bien');
process.exit(mal ? 1 : 0);
