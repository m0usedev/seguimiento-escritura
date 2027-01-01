// Con la ventana recién abierta desde el widget, baja hasta el objetivo pedido aunque el calendario
// tarde en llegar.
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
const LENTO = { calendario_de_todos: 400 };
await Promise.all([
  probar('estrecha', 800, {}),
  probar('estrecha, calendario lento', 800, LENTO),
  probar('ancha, calendario lento', 1300, LENTO),
  probar('estrecha, sin poder leer el calendario', 800, {}, ['calendario_de_todos']),
]);
process.exit(mal ? 1 : 0);
