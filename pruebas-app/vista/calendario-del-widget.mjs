// El calendario pequeño del widget: que quepa a lo ancho, que abra el detalle y que no deje huecos
// debajo de ningún mes.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

/** Un miércoles con algo que escribir, y antes de la fecha límite de la novela. */
const HOY = '2026-12-16';

let mal = 0;
const comprueba = (nombre, bien, dato) => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, bien ? '' : JSON.stringify(dato));
};

/** Abre el widget con una barra y el calendario, y lo recorre. */
async function probar(nombre, oscuro, escala) {
  const op = { ventana: 'widget', barras: [1, null], sesion: {} };
  const v = await abrir({
    ancho: 280,
    alto: 640,
    escala,
    oscuro,
    simulado: simulado({ fecha: HOY, ...op }),
    url: '/index.html',
  });
  await dormir(1500);
  // Un día libre para todos, otro para uno solo y el tema, que en el widget no es el de Windows.
  await v.ev(`(async()=>{const I=window.__TAURI_INTERNALS__.invoke,d=[...document.querySelectorAll('.dia')].at(-3).dataset.dia,e=[...document.querySelectorAll('.dia')].at(-4).dataset.dia;
    await I('marcar_libres',{objetivo:null,desde:d,hasta:d,libre:true});for(const o of [1,2,3,4,5,6,7])await I('marcar_libres',{objetivo:o,desde:e,hasta:e,libre:true});
    const p=await I('consultar_preferencias');await I('guardar_preferencias',{preferencias:{...p,tema_widget:'${oscuro ? 'oscuro' : 'claro'}'}});window.emitir('objetivos')})()`);
  await dormir(500);
  const mide = () =>
    v.ev(`(()=>{const c=document.querySelector('app-calendario-pequeno'),d=[...c.querySelectorAll('.dia')].map(x=>x.getBoundingClientRect()),r=c.getBoundingClientRect();
      return {hueco:c.querySelector('.rejilla').getBoundingClientRect().bottom-Math.max(...d.map(x=>x.bottom)),dias:d.length,ancho:Math.min(...d.map(x=>x.width)),altoDia:Math.min(...d.map(x=>x.height)),sale:Math.max(...d.map(x=>x.right))-r.right,tocan:c.querySelectorAll('[data-marca=toca]').length}})()`);
  const antes = await mide();
  const marcas = await v.ev(
    `[...document.querySelectorAll('.dia')].slice(-4, -2).map((x) => x.dataset.marca).join()`,
  );
  comprueba(`${nombre}: la taza y el paraguas`, marcas === 'este,todos', marcas);
  comprueba(
    `${nombre}: los días miden 32 px y caben`,
    antes.ancho >= 32 && antes.altoDia >= 32 && antes.sale <= 0.5,
    antes,
  );
  await v.foto(`calendario-${nombre}`);
  const cortadas = await v.ev(
    `[...document.querySelectorAll('.leyenda li')].filter((x) => x.scrollWidth > x.clientWidth).length`,
  );
  comprueba(`${nombre}: la leyenda cabe`, cortadas === 0, cortadas);
  await v.ev(`void document.querySelector('.dia[aria-current]').click()`);
  await dormir(500);
  comprueba(
    `${nombre}: sale el detalle de hoy`,
    (await v.ev(`document.querySelectorAll('.detalle .fila').length`)) > 0,
  );
  const fila = await v.ev(`getComputedStyle(document.querySelector('.del-dia')).overflow`);
  comprueba(`${nombre}: no se corta el borde del foco`, fila === 'visible', fila);
  for (const vista of ['Sesión', 'Objetivos']) {
    await v.ev(
      `void [...document.querySelectorAll('nav button')].find((b) => b.textContent.includes('${vista}')).click()`,
    );
    await dormir(600);
    const sobra = await v.ev(
      `(()=>{const h=document.querySelector('header'),b=[...h.querySelectorAll('.icono')].map(x=>x.getBoundingClientRect());return [b.length,Math.min(...b.map(x=>x.width)),b.at(-1).right<=innerWidth-8,b[0].left>=0]})()`,
    );
    comprueba(
      `${nombre}: la cabecera de ${vista} cabe`,
      sobra[1] === 32 && sobra[2] && sobra[3],
      sobra,
    );
    await v.foto(`cabecera-${nombre}-${vista === 'Sesión' ? 'sesion' : 'objetivos'}`);
  }
  await v.foto(`calendario-${nombre}-detalle`);
  for (let i = 0; i < 3; i++) {
    await v.ev(`void document.querySelector('[aria-label="Mes siguiente"]').click()`);
    await dormir(600);
    const ahora = await mide();
    comprueba(`${nombre}: sin huecos ${i + 1} meses después`, Math.abs(ahora.hueco) < 1, ahora);
  }
  // La fecha límite de la novela inventada es el 30 de junio de 2027.
  for (
    let i = 0;
    i < 24 &&
    (await v.ev(`document.querySelector('app-calendario-pequeno h2').textContent`)) !==
      'junio de 2027';
    i++
  ) {
    const hacia =
      (await v.ev(`document.querySelector('.dia').dataset.dia`)) < '2027-06'
        ? 'siguiente'
        : 'anterior';
    await v.ev(`void document.querySelector('[aria-label="Mes ${hacia}"]').click()`);
    await dormir(200);
  }
  await dormir(500);
  const limite = await v.ev(
    `document.querySelector('[data-dia="2027-06-30"]')?.dataset.marca ?? null`,
  );
  comprueba(`${nombre}: la fecha límite lleva su bandera`, limite === 'limite', limite);
  await v.foto(`calendario-${nombre}-limite`);
  await v.cerrar();
}
await Promise.all([probar('claro', false, 1), probar('oscuro', true, 1.5)]);
process.exitCode = mal ? 1 : 0;
