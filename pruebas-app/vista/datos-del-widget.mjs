// Elegir qué datos de un objetivo enseña el widget: el lápiz lo pide desde el widget
// al editarlo, y el panel se abre en su tarjeta, cabe y se ve igual en el widget.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
const comprueba = (nombre, bien, dato) => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, bien ? '' : JSON.stringify(dato));
};
const LAPICES = `[...document.querySelectorAll('[aria-label^="Elegir qué datos"]')]`;

/** En el widget: los lápices y cómo quedan los datos en las barras. */
async function enElWidget(oscuro) {
  const nombre = oscuro ? 'widget oscuro' : 'widget claro';
  const pref = { tema_widget: oscuro ? 'oscuro' : 'claro' };
  const v = await abrir({
    ancho: 280,
    alto: 640,
    escala: 1.5,
    oscuro,
    simulado: simulado({ ventana: 'widget', barras: [1, 2, null], pref }),
    url: '/index.html',
  });
  await dormir(1500);
  await v.ev(`void document.querySelector('[aria-label="Editar el widget"]').click()`);
  await dormir(700);
  const r =
    await v.ev(`(()=>{const l=${LAPICES}.map(x=>x.getBoundingClientRect());return {cuantos:l.length,mide:l.every(x=>x.width===32&&x.height===32),cabe:l.every(x=>x.right<=innerWidth-8),
    filas:document.querySelectorAll('app-pagina .panel').length}})()`);
  comprueba(
    `${nombre}: un lápiz por objetivo, y el calendario sin él`,
    r.cuantos === r.filas - 1 && r.mide && r.cabe,
    r,
  );
  await v.foto(`datos-elegir-${oscuro ? 'oscuro' : 'claro'}`);
  await v.ev(`void ${LAPICES}[0].click()`);
  await dormir(200);
  const pedido = await v.ev(`LLAMADAS.find(([c])=>c==='editar')?.[1].edicion`);
  comprueba(`${nombre}: lo pide a la aplicación`, pedido?.tipo === 'objetivo_en_widget', pedido);
  // Con muchos datos, cada uno en su línea y sin salirse.
  await v.ev(`window.__TAURI_INTERNALS__.invoke('elegir_datos_del_widget',{id:1,datos:[
    ['tiempo','semanas'],['fin','larga'],['progreso','ambos'],['gastado','cantidad'],['prevision','diferencia'],['ventaja','cantidad'],['necesario','por_dia'],['habitual','por_hora']].map(([dato,formato])=>({dato,formato}))})`);
  await v.ev(`void document.querySelector('[aria-label="Editar el widget"]').click()`);
  await dormir(800);
  const lineas = await v.ev(
    `(()=>{const d=document.querySelector('.datos');return {n:d.children.length,sale:d.scrollWidth>d.clientWidth}})()`,
  );
  comprueba(`${nombre}: los datos salen y caben`, lineas.n >= 7 && !lineas.sale, lineas);
  const hueco = await v.ev(
    `(()=>{const o=document.querySelector('.datos').parentElement;return o.querySelector('.botones').getBoundingClientRect().top-o.querySelector('app-barra-objetivo').getBoundingClientRect().bottom})()`,
  );
  comprueba(`${nombre}: los botones van junto a la barra`, hueco >= 0 && hueco <= 4, hueco);
  await v.foto(`datos-barras-${oscuro ? 'oscuro' : 'claro'}`);
  await v.cerrar();
}

/** En la ventana principal, recién pedido desde el widget: el panel de su tarjeta. */
async function enLaAplicacion(ancho, oscuro) {
  const nombre = `aplicación de ${ancho}`;
  const pedida = { tipo: 'objetivo_en_widget', id: 1 };
  const v = await abrir({ ancho, alto: 900, oscuro, simulado: simulado({ pedida }) });
  await dormir(2800);
  const r =
    await v.ev(`(()=>{const p=document.querySelector('[data-tarjeta="1"] app-datos-del-widget'),t=document.activeElement;if(!p)return null;
    const c=p.getBoundingClientRect(),s=[...p.querySelectorAll('select')].map(x=>x.getBoundingClientRect());
    return {foco:t.dataset.tarjeta,filas:p.querySelectorAll('li').length,cabe:s.every(x=>x.right<=c.right+1&&x.width>=120),cortados:[...p.querySelectorAll('.como-queda,label span')].filter(x=>x.clientHeight<16||x.scrollWidth>x.clientWidth).map(x=>x.textContent.trim()),altos:[...new Set([...p.querySelectorAll('li')].map(x=>x.offsetHeight))].length}})()`);
  comprueba(
    `${nombre}: el panel se abre en su tarjeta`,
    r?.foco === '1' && r.filas === 10 && r.cabe && r.altos === 1 && r.cortados.length === 0,
    r,
  );
  await v.foto(`datos-panel-${ancho}`);
  await v.ev(`void document.querySelector('[data-dato=tiempo] input').click()`);
  await dormir(800);
  const guardado = await v.ev(
    `LLAMADAS.filter(([c])=>c==='elegir_datos_del_widget').at(-1)?.[1].datos.map(d=>d.dato).join()`,
  );
  comprueba(`${nombre}: marcar uno lo guarda`, guardado === 'progreso,hoy,tiempo', guardado);
  await v.cerrar();
}
await Promise.all([
  enElWidget(false),
  enElWidget(true),
  enLaAplicacion(600, false),
  enLaAplicacion(800, false),
  enLaAplicacion(1300, true),
]);
process.exit(mal ? 1 : 0);
