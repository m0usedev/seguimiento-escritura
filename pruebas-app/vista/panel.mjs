// El panel: los calendarios en sus tres vistas, elegir días con el ratón y el teclado, los
// filtros y la configuración. También que quepa en la ventana más pequeña.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
const ok = (nombre, bien, detalle = '') => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, detalle);
};
// El día que es para la prueba, y un mes que ya ha pasado entero.
const HOY = '2027-01-02';
const MES = '2026-10';
const dia = (numero) => `${MES}-${String(numero).padStart(2, '0')}`;
const CTRL = 2;
const MAYUS = 8;

const elegidos = (v, calendario = 0) =>
  v.ev(
    `[...document.querySelectorAll('app-calendario-panel')[${calendario}].querySelectorAll('[data-dia][aria-pressed=true]')].map(d=>d.dataset.dia)`,
  );
const centro = (v, fecha, calendario = 0) =>
  v.ev(
    `(()=>{const d=document.querySelectorAll('app-calendario-panel')[${calendario}].querySelector('[data-dia="${fecha}"]');d.scrollIntoView({block:'nearest'});const r=d.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,
  );
const raton = (v, type, { x, y }, mas = {}) =>
  v.cdp('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
    ...mas,
  });
async function clic(v, fecha, modifiers = 0) {
  const donde = await centro(v, fecha);
  await raton(v, 'mousePressed', donde, { modifiers });
  await raton(v, 'mouseReleased', donde, { modifiers, buttons: 0 });
  await dormir(60);
}
async function arrastrar(v, desde, hasta) {
  await raton(v, 'mousePressed', await centro(v, dia(desde)));
  const paso = desde < hasta ? 1 : -1;
  for (let uno = desde; uno !== hasta + paso; uno += paso) {
    await raton(v, 'mouseMoved', await centro(v, dia(uno)));
  }
  await raton(v, 'mouseReleased', await centro(v, dia(hasta)), { buttons: 0 });
  await dormir(300);
}
const tecla = async (v, key, vk, modifiers = 0) => {
  const datos = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: vk, modifiers };
  await v.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...datos });
  await v.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...datos });
  await dormir(60);
};
/** Va hacia atrás hasta octubre de 2026. */
async function irAlMes(v, calendario = 0) {
  for (let i = 0; i < 60; i++) {
    const esta = await v.ev(
      `(()=>{const c=document.querySelectorAll('app-calendario-panel')[${calendario}];if(c.querySelector('[data-dia="${dia(1)}"]'))return true;c.querySelector('[data-pasar="-1"]').click();return false})()`,
    );
    if (esta) break;
    await dormir(40);
  }
  await dormir(700);
}
const nada = async (v, que) => {
  const sobra = await v.ev(
    `(()=>{const m=document.querySelector('main');return m.scrollWidth-m.clientWidth})()`,
  );
  ok(`${que}: nada se sale a lo ancho`, sobra <= 0, sobra);
};

async function elegir() {
  const v = await abrir({ ancho: 1200, alto: 840, simulado: simulado({ fecha: HOY }) });
  await dormir(500);
  const abierto = `!!document.querySelector('app-panel')&&document.querySelector('[data-apartado=panel]').getAttribute('aria-current')`;
  ok('es lo primero que se ve', !!(await v.ev(abierto)));
  const altos = await v.ev(
    `[...document.querySelectorAll('.tarjetas>li:has(app-calendario-panel)')].map(l=>Math.round(l.getBoundingClientRect().top))`,
  );
  ok('dos calendarios, uno al lado del otro', altos.length === 2 && altos[0] === altos[1], altos);
  await irAlMes(v, 0);
  await irAlMes(v, 1);

  await clic(v, dia(7));
  ok('un clic elige un día', (await elegidos(v)).join() === dia(7));
  ok('en los dos calendarios', (await elegidos(v, 1)).join() === dia(7));
  await clic(v, dia(7));
  ok('otro clic lo quita', !(await elegidos(v)).length);

  await arrastrar(v, 6, 9);
  ok('arrastrar elige un rango', (await elegidos(v)).length === 4, await elegidos(v));
  await clic(v, dia(20), CTRL);
  ok('con Ctrl se suma uno suelto', (await elegidos(v)).length === 5);
  await dormir(400);
  const pedidos = await v.ev(`LLAMADAS.filter(l=>l[0]==='detalle_de_dias').length`);
  ok('el detalle no se pide con cada día', pedidos <= 4, pedidos);
  await arrastrar(v, 15, 12);
  ok('y también hacia atrás', (await elegidos(v)).join() === [12, 13, 14, 15].map(dia).join());
  await clic(v, dia(17), MAYUS);
  ok('con Mayús se alarga', (await elegidos(v)).join() === [15, 16, 17].map(dia).join());

  await v.ev(`document.querySelector('app-calendario-panel [data-dia="${dia(17)}"]').focus()`);
  await tecla(v, 'ArrowRight', 39, MAYUS);
  ok('Mayús y flecha', (await elegidos(v)).length === 4, await elegidos(v));
  await tecla(v, 'ArrowDown', 40);
  await tecla(v, ' ', 32, CTRL);
  ok('Ctrl y Espacio, una sola vez', (await elegidos(v)).length === 5, await elegidos(v));
  const frase = await v.ev(`document.querySelector('app-calendario-panel .frase').textContent`);
  ok('con el teclado también se leen las cifras', /Nivel \d de 4/.test(frase), frase);
  await dormir(300);
  await v.foto('panel-elegidos');
  await v.ev(`document.querySelector('app-detalle-dias').scrollIntoView()`);
  await v.pulsar('Ver detalle');
  await dormir(500);
  await v.foto('panel-detalle');
  await tecla(v, 'Escape', 27);
  await dormir(200);
  ok('Escape quita la selección', !(await elegidos(v)).length);
  await clic(v, dia(7));
  await dormir(400);
  await v.pulsar('Quitar selección');
  await dormir(100);
  ok('se quita la selección', !(await v.ev(`!!document.querySelector('app-detalle-dias')`)));
  ok('elegir: sin errores', !v.errores.length, v.errores.join(' / '));
  await v.cerrar();
}

async function vistas(oscuro) {
  const tema = oscuro ? 'oscuro' : 'claro';
  const v = await abrir({ ancho: 1200, alto: 900, oscuro, simulado: simulado({ fecha: HOY }) });
  await dormir(500);
  const niveles = await v.ev(
    `[...document.querySelector('.leyenda').querySelectorAll('span')].map(s=>getComputedStyle(s).backgroundColor)`,
  );
  ok(
    `${tema}: los cinco niveles se distinguen`,
    new Set(niveles).size === 5 && !niveles.includes('rgba(0, 0, 0, 0)'),
    niveles.join(' '),
  );
  await irAlMes(v);
  await v.foto(`panel-mes-${tema}`);
  await v.pulsar('Semana');
  await v.pulsar('Año', 1);
  await dormir(700);
  for (const sentido of ['Semana anterior', 'Año anterior']) await v.pulsar(sentido);
  await dormir(300);
  await v.foto(`panel-semana-y-ano-${tema}`);
  const cuadros = await v.ev(`document.querySelectorAll('.anio .cuadro').length`);
  ok(`${tema}: el año entero`, cuadros === 365, cuadros);
  const guardadas = await v.ev(
    `LLAMADAS.filter(l=>l[0]==='cambiar_vista_de_calendario').map(l=>l[1].vista).join()`,
  );
  ok(`${tema}: la vista se recuerda`, guardadas === 'semana,anio', guardadas);
  // En el año, la flecha de la derecha va a la semana siguiente.
  await v.ev(`document.querySelector('.cuadro[data-dia="2026-03-10"]').focus()`);
  await tecla(v, 'ArrowRight', 39);
  const foco = await v.ev(`document.activeElement.dataset.dia`);
  ok(`${tema}: las flechas en el año`, foco === '2026-03-17', foco);
  await nada(v, tema);
  ok(`${tema}: sin errores`, !v.errores.length, v.errores.join(' / '));
  await v.cerrar();
}

async function configurar() {
  const v = await abrir({ ancho: 1200, alto: 1100, simulado: simulado({ fecha: HOY }) });
  await dormir(500);
  await irAlMes(v);
  const colores = () =>
    v.ev(
      `[...document.querySelector('app-calendario-panel').querySelectorAll('.cuadro')].map(t=>t.style.getPropertyValue('--fondo')).join()`,
    );
  const antes = await colores();
  await v.pulsar('Configurar «Palabras»');
  await dormir(400);
  await v.ev(
    `(()=>{const c=document.querySelector('form [name=escritas_4]');c.value=600;c.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  await dormir(400);
  ok('cambiar un umbral repinta sin guardar', (await colores()) !== antes);
  await v.ev(`document.querySelector('form [name=mide_tiempo]').click()`);
  await v.ev(`document.querySelector('form [name=con_color]').click()`);
  await dormir(500);
  await v.foto('panel-configurar');
  ok('con color propio se mezcla', /color-mix/.test(await colores()));
  const sin = await v.ev(`LLAMADAS.filter(l=>l[0]==='guardar_calendario').length`);
  ok('nada se ha guardado todavía', sin === 0);
  // Ordenar los datos: el último, arrastrado al principio, es el primero que sale.
  const asas = await v.ev(
    `(()=>{const a=[...document.querySelectorAll('app-elegir-datos .asa')];a[0].scrollIntoView({block:'center'});const c=b=>{const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}};return[c(a[0]),c(a.at(-1))]})()`,
  );
  await llevar(v, asas[1], 0, asas[0].y - asas[1].y, false);
  await v.foto('panel-ordenando-datos');
  await raton(v, 'mouseReleased', asas[0], { buttons: 0 });
  await dormir(700);
  const primero = await v.ev(
    `document.querySelector('app-calendario-panel .dato .nombre').textContent`,
  );
  ok('los datos se ordenan arrastrando', /^Mejor día/.test(primero), primero);
  await v.foto('panel-datos-ordenados');
  await v.pulsar('Guardar calendario');
  await dormir(400);
  ok('se cierra al guardar', !(await v.ev(`!!document.querySelector('app-panel form')`)));
  await v.pulsar('Borrar «Tiempo»');
  await dormir(500);
  ok('se borra', (await v.ev(`document.querySelectorAll('app-calendario-panel').length`)) === 1);
  await v.pulsar('Deshacer');
  await dormir(500);
  ok(
    'y se deshace',
    (await v.ev(`document.querySelectorAll('app-calendario-panel').length`)) === 2,
  );
  ok('configurar: sin errores', !v.errores.length, v.errores.join(' / '));
  await v.cerrar();
}

async function pequena() {
  const v = await abrir({ ancho: 600, alto: 440, simulado: simulado({ fecha: HOY }) });
  await dormir(500);
  await nada(v, 'mes');
  await v.ev(`document.querySelector('app-calendario-panel').scrollIntoView()`);
  await v.foto('panel-pequena');
  await v.pulsar('Año');
  await dormir(500);
  await nada(v, 'año');
  const ve = await v.ev(
    `(()=>{const c=document.querySelector('.anio'),d=c.querySelector('[aria-current]');if(!d)return true;const a=c.getBoundingClientRect(),b=d.getBoundingClientRect();return b.left>=a.left-1&&b.right<=a.right+1})()`,
  );
  ok('el año se abre por hoy', ve);
  await v.pulsar('Configurar «Palabras»');
  await dormir(500);
  await nada(v, 'formulario');
  await v.foto('panel-pequena-configurar');
  ok('pequeña: sin errores', !v.errores.length, v.errores.join(' / '));
  await v.cerrar();
}

async function vacio() {
  const v = await abrir({ simulado: simulado({ vacio: true }) });
  await dormir(500);
  const texto = await v.ev(`document.querySelector('app-panel .vacio')?.textContent`);
  ok('sin calendarios se explica', /Crea un calendario/.test(texto ?? ''));
  await v.cerrar();
}

const MEDIDAS = `[...document.querySelectorAll('.tarjetas>li:has(app-calendario-panel)')].map(l=>{const r=l.getBoundingClientRect();return[l.dataset.ancho,l.dataset.alto,Math.round(r.width),Math.round(r.height)].join()}).join(' ')`;
const NOMBRES = `[...document.querySelectorAll('.tarjetas app-calendario-panel h2')].map(h=>h.textContent.trim()).join()`;
/** Dónde está algo de una tarjeta, llevado antes a la vista. */
const donde = (v, selector, tarjeta = 'calendario-1') =>
  v.ev(
    `(()=>{const d=document.querySelector('[data-tarjeta="${tarjeta}"] ${selector}');d.scrollIntoView({block:'nearest'});const r=d.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,
  );
async function llevar(v, desde, x, y, soltar = true) {
  await raton(v, 'mousePressed', desde);
  for (let paso = 1; paso <= 10; paso++) {
    await raton(v, 'mouseMoved', { x: desde.x + (x * paso) / 10, y: desde.y + (y * paso) / 10 });
    await dormir(20);
  }
  if (!soltar) return;
  await raton(v, 'mouseReleased', { x: desde.x + x, y: desde.y + y }, { buttons: 0 });
  await dormir(450);
}

/** Estirar con el ratón desde cada borde, moverlas y ocultar las que no casan con el filtro. */
async function colocar() {
  const sin = { proyecto: null, plantilla: null, etiquetas: [] };
  const v = await abrir({ ancho: 1200, alto: 1000, simulado: simulado({ fecha: HOY }) });
  await dormir(500);
  // El primer clic da el foco a la ventana, y entonces se lee todo otra vez.
  const nadie = { x: 500, y: 118 };
  await raton(v, 'mousePressed', nadie);
  await raton(v, 'mouseReleased', nadie, { buttons: 0 });
  await dormir(300);
  const llamadas = (orden) => v.ev(`LLAMADAS.filter(l=>l[0]==='${orden}').length`);
  const dias = await llamadas('dias_de_calendario');
  await llevar(v, await donde(v, '.esquina'), 300, 160, false);
  await v.foto('panel-estirando');
  await raton(v, 'mouseReleased', { x: 1, y: 1 }, { buttons: 0 });
  await dormir(450);
  ok(
    'la esquina cambia las dos medidas',
    (await v.ev(MEDIDAS)).startsWith('3,2,'),
    await v.ev(MEDIDAS),
  );
  await llevar(v, await donde(v, '.lado'), -900, 0);
  ok('el borde, solo el ancho', (await v.ev(MEDIDAS)).startsWith('1,2,'), await v.ev(MEDIDAS));
  await llevar(v, await donde(v, '.tirador.pie'), 0, -200);
  ok('y el de abajo, solo el alto', (await v.ev(MEDIDAS)).startsWith('1,1,'), await v.ev(MEDIDAS));
  ok('se guarda al soltar', (await llamadas('cambiar_tamano_de_tarjeta')) === 3);
  ok('sin volver a leer los días', (await llamadas('dias_de_calendario')) === dias);

  await v.ev(`document.querySelector('[data-tarjeta="calendario-1"] .esquina').focus()`);
  await tecla(v, 'ArrowRight', 39);
  ok('también con las flechas', (await v.ev(MEDIDAS)).startsWith('2,1,'));
  await dormir(400);
  const [una, otra] = [await donde(v, 'h2', 'calendario-1'), await donde(v, 'h2', 'calendario-2')];
  await llevar(v, una, otra.x - una.x, 30, false);
  await v.foto('panel-moviendo');
  await raton(v, 'mouseReleased', otra, { buttons: 0 });
  await dormir(450);
  ok(
    'se cambia de sitio con el ratón',
    (await v.ev(NOMBRES)) === 'Tiempo,Palabras',
    await v.ev(NOMBRES),
  );
  ok('y se guarda una vez', (await llamadas('ordenar_tarjetas')) === 1);
  await v.ev(`document.querySelector('[data-tarjeta="calendario-1"] .asa').focus()`);
  await tecla(v, 'ArrowLeft', 37);
  await dormir(400);
  ok('y con las flechas', (await v.ev(NOMBRES)) === 'Palabras,Tiempo', await v.ev(NOMBRES));
  ok('sin perder el foco', await v.ev(`document.activeElement.classList.contains('asa')`));
  ok('colocar: sin errores', !v.errores.length, v.errores.join(' / '));
  await v.cerrar();

  // Todos los tamaños en las tres vistas: nada se sale de su tarjeta ni se pisa.
  const medida = [{ medida: 'escritas', objetivo: null, umbrales: [1, 250, 500, 1000] }];
  const datos = ['escritas', 'tiempo', 'media', 'mejor', 'sesiones', 'proyectos', 'etiquetas'].map(
    (dato) => ({ dato, campo: null }),
  );
  const calendarios = ['semana', 'mes', 'anio'].flatMap((vista, a) =>
    [1, 2, 3].flatMap((ancho) =>
      [1, 2, 3].map((alto) => ({
        id: a * 9 + ancho * 3 + alto,
        nombre: `${vista} ${ancho}×${alto}`,
        color: a === 1 ? '#7c3aed' : null,
        vista,
        medidas: medida,
        combinacion: 'media',
        filtros: sin,
        ancho,
        alto,
        datos,
      })),
    ),
  );
  for (const ancho of [1200, 800]) {
    const t = await abrir({
      ancho,
      alto: 5200,
      oscuro: ancho === 800,
      simulado: simulado({ fecha: HOY, calendarios }),
    });
    await dormir(1200);
    const fuera = await t.ev(
      `[...document.querySelectorAll('.tarjetas>li:has(app-calendario-panel)')].filter(l=>{const c=l.querySelector('.cuerpo').getBoundingClientRect(),d=l.querySelector('.dias').getBoundingClientRect(),t=l.querySelector('app-datos-de-tramo')?.getBoundingClientRect(),r=l.getBoundingClientRect(),p=l.querySelector('.frase').getBoundingClientRect();return d.bottom>c.bottom+1||d.right>c.right+1||p.bottom>r.bottom||(t&&t.top<d.bottom-1&&t.left<d.right-1)}).map(l=>l.querySelector('h2').textContent.trim()).join(', ')`,
    );
    ok(`${ancho}: los 27 tamaños caben en su tarjeta`, !fuera, fuera);
    const resumen = await t.ev(
      `[...document.querySelectorAll('.tarjetas>li:has(app-calendario-panel)')].map(l=>l.querySelector('h2').textContent.trim()+':'+l.querySelector('.reparto').style.getPropertyValue('--lado')+'/'+[...l.querySelectorAll('.dato')].filter(d=>d.style.display!=='none').length).join(' ')`,
    );
    console.log(resumen);
    await nada(t, `${ancho}, todos los tamaños`);
    await t.foto(`panel-tamanos-${ancho}`);
    await t.cerrar();
  }

  const casado = (id, nombre, filtros) => ({
    ...calendarios[9],
    id,
    nombre,
    filtros: { ...sin, ...filtros },
  });
  const f = await abrir({
    ancho: 1200,
    alto: 900,
    simulado: simulado({
      fecha: HOY,
      calendarios: [casado(1, 'General', {}), casado(2, 'De otro', { proyecto: 99 })],
    }),
  });
  await dormir(500);
  await f.ev(
    `(()=>{const s=document.querySelector('select.de-proyecto');s.selectedIndex=1;s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await dormir(200);
  ok('sin aplicar, el filtro no cambia nada', (await f.ev(NOMBRES)) === 'General,De otro');
  await f.foto('panel-filtro-sin-aplicar');
  await f.pulsar('Aplicar filtros');
  await dormir(400);
  ok('lo casado con otro proyecto desaparece', (await f.ev(NOMBRES)) === 'General');
  const aviso = await f.ev(`document.querySelector('.aviso')?.textContent`);
  ok('y se dice cuál', /«De otro»/.test(aviso ?? ''), aviso);
  await f.cerrar();
}

await Promise.all([elegir(), vistas(false), vistas(true)]);
await Promise.all([configurar(), pequena(), vacio()]);
await colocar();
process.exit(mal ? 1 : 0);
