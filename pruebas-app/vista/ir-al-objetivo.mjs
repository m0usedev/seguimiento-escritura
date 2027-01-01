// Con la ventana recién abierta desde el widget, baja hasta el objetivo o el día pedidos aunque el
// calendario tarde en llegar.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
/** Abre la ventana con un objetivo ya pedido y mira dónde queda su tarjeta. */
async function probar(nombre, ancho, tardan, fallan = []) {
  const pedida = { tipo: 'objetivo', id: 4 };
  const v = await abrir({ ancho, alto: 600, simulado: simulado({ pedida, tardan, fallan }) });
  await dormir(2800);
  const arriba = await v.ev(
    `Math.round(document.querySelector('[data-tarjeta="4"]').getBoundingClientRect().top-document.querySelector('main').getBoundingClientRect().top)`,
  );
  const bien = arriba >= 0 && arriba <= 40;
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, `a ${arriba} px del borde`);
  await v.foto(`ir-${ancho}.png`);
  await v.cerrar();
}
/** Lo mismo con un día del mes que viene: tiene que quedar elegido, con su detalle a la vista. */
async function probarDia(nombre, ancho, tardan) {
  const hoy = new Date();
  const dia = new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth() + 1, 15))
    .toISOString()
    .slice(0, 10);
  const pedida = { tipo: 'dia', id: dia };
  const v = await abrir({ ancho, alto: 700, simulado: simulado({ pedida, tardan }) });
  await dormir(2800);
  const r =
    await v.ev(`(()=>{const d=document.querySelector('[data-dia="${dia}"]'),m=document.querySelector('main').getBoundingClientRect(),a=d?.getBoundingClientRect(),b=document.querySelector('app-detalle-dias')?.getBoundingClientRect();
    return {elegido:d?.getAttribute('aria-pressed'),foco:document.activeElement===d,dia:a&&a.top>=m.top&&a.bottom<=m.bottom,detalle:b&&b.top<m.bottom-40}})()`);
  const bien = r.elegido === 'true' && r.foco && r.dia && r.detalle;
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, JSON.stringify(r));
  await v.foto(`ir-dia-${ancho}`);
  await v.cerrar();
}
const LENTO = { calendario_de_todos: 400 };
await Promise.all([
  probar('estrecha', 800, {}),
  probar('estrecha, calendario lento', 800, LENTO),
  probar('ancha, calendario lento', 1300, LENTO),
  probarDia('un día, estrecha, calendario lento', 800, LENTO),
  probarDia('un día, ancha', 1300, {}),
  probar('estrecha, sin poder leer el calendario', 800, {}, ['calendario_de_todos']),
]);
process.exit(mal ? 1 : 0);
