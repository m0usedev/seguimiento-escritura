// Los días pasados dicen lo que tocaba, y devolver un objetivo lo resta del otro día.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';
setTimeout(() => {
  console.log('SIN RESPUESTA');
  process.exit(1);
}, 45000);
let mal = 0;
const ok = (t, b, x = '') => {
  if (!b) mal++;
  console.log(b ? 'bien' : 'MAL ', t, x);
};
/** Un miércoles con días de escritura antes y después. */
const HOY = '2026-12-16';
const D = 'app-detalle-dias';
await Promise.all(
  [
    ['c', { ancho: 1200, alto: 1000 }],
    ['o', { ancho: 600, alto: 900, oscuro: true }],
  ].map(async ([n, o]) => {
    const v = await abrir({ ...o, simulado: simulado({ fecha: HOY }) });
    await dormir(400);
    await v.pulsar('Objetivos');
    await dormir(1200);
    const mes = HOY.slice(0, 8),
      texto = () => v.ev(`document.querySelector('${D}').textContent`);
    const ir = async (d) => {
      await v.ev(`document.querySelector('[data-dia="${mes + d}"]').click()`);
      await dormir(700);
    };
    ok(
      n + ' hay días pasados sin hacer',
      (await v.ev(`document.querySelectorAll('app-mes .letra.sin-hacer').length`)) > 0,
      await v.ev(`document.querySelectorAll('app-mes .letra.sin-hacer').length`),
    );
    const d = await v.ev(
      `document.querySelector('app-mes .letra.sin-hacer').closest('[data-dia]').dataset.dia.slice(8)`,
    );
    await ir(d);
    ok(n + ' el detalle lo dice', /Tocaban? /.test(await texto()), await texto());
    await v.foto('sin-' + n + '-1');
    // Llevar con el teclado del 16 al 23 y devolver desde el 16
    await ir('16');
    await v.ev(`document.querySelector('${D} .fila').focus()`);
    const t = (type, key, vk, m) =>
      v.cdp('Input.dispatchKeyEvent', {
        type,
        key,
        code: key,
        windowsVirtualKeyCode: vk,
        modifiers: m,
      });
    await t('keyDown', 'Control', 17, 2);
    await t('keyDown', 'ArrowDown', 40, 2);
    await t('keyUp', 'ArrowDown', 40, 2);
    await t('keyUp', 'Control', 17, 0);
    await dormir(900);
    ok(n + ' se suma', /Trabajo de 2 días/.test(await texto()));
    await ir('16');
    await v
      .pulsar('Devolver')
      .catch(async () =>
        v.ev(
          `[...document.querySelectorAll('${D} button')].find(b=>b.textContent.trim()==='Devolver').click()`,
        ),
      );
    await dormir(800);
    ok(
      n + ' vuelve, y se puede deshacer',
      await v.ev(`document.body.textContent.includes('Objetivo devuelto a ese día.')`),
    );
    await v.foto('sin-' + n + '-2');
    await ir('23');
    ok(n + ' y se resta del otro', !/Trabajo de 2 días/.test(await texto()));
    ok(
      n + ' nada se sale ni hay errores',
      !v.errores.length &&
        (await v.ev(
          `[...document.querySelectorAll('main, app-calendario-objetivos section, app-calendario-objetivos .tarjeta')].every(e=>e.scrollWidth<=e.clientWidth)`,
        )),
      v.errores,
    );
    await v.ev(
      `(()=>{const s=document.querySelector('#alcance');s.value='1';s.dispatchEvent(new Event('change'))})()`,
    );
    await dormir(900);
    await v.ev(`document.querySelector('app-mes').scrollIntoView()`);
    await dormir(200);
    await v.foto('sin-' + n + '-3');
    await v.cerrar();
  }),
);
console.log(mal ? mal + ' MAL' : 'TODO BIEN');
process.exit();
