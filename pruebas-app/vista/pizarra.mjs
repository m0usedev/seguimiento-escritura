// La pizarra del widget: que todo quepa en cada ancho, y mover con el ratón paneles, grupos y
// pestañas.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
const comprueba = (nombre, bien, dato) => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, bien ? '' : JSON.stringify(dato));
};
const objetivo = (id) => ({ tipo: 'objetivo', objetivo: id });
const CALENDARIO = { tipo: 'calendario' };
const SESION = { tipo: 'sesion' };
const grupo = (...paneles) => ({ nombre: null, en_fila: false, paneles });
const fila = (...paneles) => ({ ...grupo(...paneles), en_fila: true });
const pagina = (nombre, ...columnas) => ({ nombre, columnas });

/** Abre el widget con una pizarra. La ventana mide lo que pide, como la de verdad. */
async function widget(pizarra, { oscuro = false, alto = 720, sesion = {} } = {}) {
  const v = await abrir({
    ancho: pizarra.ancho,
    alto,
    oscuro,
    simulado: simulado({
      ventana: 'widget',
      pizarra,
      sesion,
      pref: { tema_widget: oscuro ? 'oscuro' : 'claro' },
    }),
    url: '/index.html',
  });
  await dormir(1300);
  const pulsar = (nombre) =>
    v.ev(
      `void [...document.querySelectorAll('button')].find((b) => [b.textContent.trim(), b.getAttribute('aria-label')].includes(${JSON.stringify(nombre)})).click()`,
    );
  /** Cómo queda guardada: los tipos de cada pestaña, con los números de los objetivos. */
  const puesto = () =>
    v.ev(`(async()=>{const p=await window.__TAURI_INTERNALS__.invoke('consultar_pizarra');
      return p.ancho+' '+p.paginas.map(h=>h.nombre+': '+h.columnas.map(c=>c.map(g=>(g.en_fila?'-':'')+g.paneles.map(x=>x.objetivo??x.tipo[0]).join('')).join(' ')).join('|')).join(' / ')})()`);
  const caja = (selector) =>
    v.ev(
      `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left,y:r.top,ancho:r.width,alto:r.height}})()`,
    );
  const raton = (type, [x, y]) =>
    v.cdp('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
    });
  const coger = async (selector, hasta) => {
    const { x, y, ancho, alto: a } = await caja(selector);
    const desde = [x + ancho / 2, y + a / 2];
    await raton('mousePressed', desde);
    await raton('mouseMoved', [desde[0] + 8, desde[1] + 8]);
    await raton('mouseMoved', hasta);
    await dormir(80);
  };
  const soltar = async (donde) => {
    await raton('mouseReleased', donde);
    await dormir(450);
  };
  const etiqueta = () => v.ev(`document.querySelector('.etiqueta')?.textContent.trim() ?? null`);
  return { ...v, pulsar, puesto, caja, coger, soltar, etiqueta, raton };
}

/** Lo que se sale de la ventana o de su sitio, y los botones demasiado pequeños. Los iconos del final
 * sobresalen 8 px adrede, para que su dibujo quede en el borde. */
const FALLOS = `(()=>{const s=[];for(const e of document.querySelectorAll('main button,main select,main input,.panel,.grupo,.columna')){if(!e.checkVisibility()||e.matches('select > button'))continue;
  const r=e.getBoundingClientRect(),n=e.getAttribute('aria-label')||e.className||e.localName;if(r.right>innerWidth+.5||r.left<-.5)s.push('se sale '+n);
  if(e.matches('button,select,input')&&r.height<28)s.push('bajo '+n+' '+r.height);}
  const c=document.querySelector('.contenido');if(c.scrollWidth>c.clientWidth+8)s.push('ancho');return s})()`;

/** Cada ancho, a la vista y editando. */
async function cabe(nombre, pizarra, opciones) {
  const v = await widget(pizarra, opciones);
  comprueba(`${nombre}: cabe`, !(await v.ev(FALLOS)).length, await v.ev(FALLOS));
  const columnas = await v.ev(
    `new Set([...document.querySelectorAll('.columna')].map((c) => c.getBoundingClientRect().top)).size`,
  );
  comprueba(`${nombre}: las columnas van de lado`, columnas <= 1, columnas);
  await v.foto(`pizarra-${nombre}`);
  await v.pulsar('Editar el widget');
  await dormir(500);
  comprueba(`${nombre}: cabe al editar`, !(await v.ev(FALLOS)).length, await v.ev(FALLOS));
  await v.foto(`pizarra-${nombre}-editar`);
  comprueba(`${nombre}: sin errores`, !v.errores.length, v.errores);
  await v.cerrar();
}

/** Juntar, poner al lado, llevar a otra pestaña y dejarlo con Escape. */
async function arrastrar() {
  const v = await widget(
    {
      ancho: 280,
      paginas: [
        pagina('Uno', [grupo(objetivo(1)), grupo(objetivo(2))]),
        pagina('Dos', [grupo(SESION)]),
      ],
    },
    // Alta, para que la bandeja se vea entera
    { alto: 1000 },
  );
  await v.pulsar('Editar el widget');
  await dormir(500);
  const grupos = '.columna .grupo';
  const asa = `${grupos}:nth-child(2) .asa`;
  const primero = await v.caja(`${grupos}:nth-child(1)`);
  const medio = [primero.x + primero.ancho / 2 + 10, primero.y + primero.alto / 2 + 20];

  await v.coger(asa, medio);
  comprueba('en medio se junta', /Juntar con/.test(await v.etiqueta()), await v.etiqueta());
  await v.foto('pizarra-arrastrar');
  await v.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await v.soltar(medio);
  comprueba('con Escape no cambia nada', (await v.puesto()) === '280 Uno: 1 2 / Dos: s');

  await v.coger(asa, medio);
  await v.soltar(medio);
  comprueba(
    'al soltar queda junto',
    (await v.puesto()) === '280 Uno: 12 / Dos: s',
    await v.puesto(),
  );

  // El segundo del grupo, al borde derecho: sale y estrena columna
  const junto = await v.caja(grupos);
  const borde = [junto.x + junto.ancho - 3, junto.y + junto.alto / 2];
  await v.coger('.panel:nth-child(2) .asa', borde);
  comprueba(
    'en el borde queda aparte',
    /a la derecha/.test(await v.etiqueta()),
    await v.etiqueta(),
  );
  await v.soltar(borde);
  comprueba('y el widget crece', (await v.puesto()) === '440 Uno: 1|2 / Dos: s', await v.puesto());

  // Esperando sobre la otra pestaña, se abre
  const pestana = await v.caja('nav button:nth-of-type(2)');
  const sobre = [pestana.x + pestana.ancho / 2, pestana.y + pestana.alto / 2];
  await v.coger('.asa', sobre);
  await dormir(800);
  const abierta = await v.ev(`document.querySelector('nav [aria-current]').textContent.trim()`);
  comprueba('al esperar se abre la pestaña', abierta === 'Dos', abierta);
  await v.soltar(sobre);
  comprueba('y se queda en ella', (await v.puesto()) === '280 Uno: 2 / Dos: s 1', await v.puesto());

  // De la bandeja, y el orden de las pestañas
  const hueco = await v.caja(grupos);
  const debajo = [hueco.x + hueco.ancho / 2, hueco.y + 3];
  const ficha = await v.ev(
    `[...document.querySelectorAll('.fichas button')].findIndex((b) => b.textContent.includes('Calendario')) + 1`,
  );
  await v.coger(`.fichas button:nth-child(${ficha})`, debajo);
  await v.soltar(debajo);
  comprueba(
    'la bandeja se arrastra',
    (await v.puesto()) === '280 Uno: 2 / Dos: c s 1',
    await v.puesto(),
  );
  const una = await v.caja('nav button:nth-of-type(1)');
  const antes = [una.x + 6, una.y + 10];
  await v.coger('nav button:nth-of-type(2)', antes);
  await v.soltar(antes);
  comprueba(
    'las pestañas se ordenan',
    (await v.puesto()).startsWith('280 Dos: c s 1 / Uno'),
    await v.puesto(),
  );
  comprueba('sin errores', !v.errores.length, v.errores);
  await v.cerrar();
}

/** Tirar del borde, y empezar una sesión desde un objetivo. */
async function bordeYSesion() {
  const v = await widget({
    ancho: 440,
    paginas: [
      pagina('Objetivos', [grupo(objetivo(1))], [grupo(CALENDARIO)]),
      pagina('Sesión', [grupo(SESION)]),
    ],
  });
  const borde = [437, 300];
  await v.raton('mousePressed', borde);
  await v.raton('mouseMoved', [580, 300]);
  await dormir(100);
  const marcado = await v.ev(`document.querySelector('.anchos .puesto')?.textContent`);
  comprueba('al tirar se ven los anchos', marcado === '600', marcado);
  await v.foto('pizarra-ancho');
  await v.soltar([580, 300]);
  comprueba(
    'y se queda en el más cercano',
    (await v.puesto()).startsWith('600 '),
    await v.puesto(),
  );
  await v.ev(`void document.querySelector('.empezar').click()`);
  await dormir(600);
  const abierta = await v.ev(`document.querySelector('nav [aria-current]').textContent.trim()`);
  comprueba('empezar abre la pestaña de la sesión', abierta.startsWith('Sesión'), abierta);
  await v.ev(`void document.querySelector('nav button').click()`);
  await dormir(500);
  const punto = await v.ev(`!!document.querySelector('nav button:nth-of-type(2) .contando')`);
  comprueba('y su punto dice que cuenta', punto);
  await v.cerrar();
}

const DE_FABRICA = [
  pagina('Objetivos', [grupo(objetivo(1)), grupo(objetivo(2)), grupo(CALENDARIO)]),
  pagina('Sesión', [grupo(SESION)]),
];
await Promise.all([
  cabe('280', { ancho: 280, paginas: DE_FABRICA }),
  cabe(
    '440',
    { ancho: 440, paginas: [pagina('Todo', [grupo(SESION)], [grupo(objetivo(1), CALENDARIO)])] },
    { oscuro: true },
  ),
  arrastrar(),
]);
await Promise.all([
  cabe(
    '840',
    {
      ancho: 840,
      paginas: [
        pagina(
          'Todo',
          [grupo(SESION), fila(objetivo(1), objetivo(2))],
          [grupo(CALENDARIO)],
          [grupo(objetivo(4))],
        ),
        pagina('Una con un nombre muy largo', []),
        pagina('Otra', []),
      ],
    },
    {
      oscuro: true,
      sesion: {
        situacion: 'activa',
        contando: true,
        trabajado_s: 600,
        avance: 320,
        meta_palabras: 500,
      },
    },
  ),
  cabe('en-blanco', { ancho: 280, paginas: [pagina('Mía')] }, { alto: 300 }),
  bordeYSesion(),
]);
process.exit(mal ? 1 : 0);
