// Arrastrar un objetivo a otro día, la ✕, deshacer, devolver y el teclado.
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
/** Un jueves: lo que se mueve es de un día que todavía no ha llegado. */
const HOY = '2026-12-10';
const D = 'app-detalle-dias';
await Promise.all(
  [
    ['c', { ancho: 1200, alto: 1000 }],
    ['o', { ancho: 600, alto: 440, oscuro: true }],
  ].map(async ([n, o]) => {
    const v = await abrir({ ...o, simulado: simulado({ fecha: HOY }) });
    await dormir(400);
    await v.pulsar('Objetivos');
    await dormir(1200);
    const cen = (s) =>
      v.ev(
        `(()=>{const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
      );
    const raton = (type, [x, y], b = 'left') =>
      v.cdp('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: b,
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
      });
    const hoy = HOY;
    const dia = (n) => hoy.slice(0, 8) + String(n).padStart(2, '0');
    await v.ev(`document.querySelector('[data-dia="${dia(16)}"]').click()`);
    await dormir(900);
    const cuantas = () => v.ev(`document.querySelectorAll('${D} .fila').length`);
    const antes = await cuantas();
    await v.ev(
      `document.querySelector('app-detalle-dias').scrollIntoView({block:'start',behavior:'instant'})`,
    );
    await dormir(200);
    await v.foto('dia-' + n + '-1');
    // En la ventana pequeña hay que tener el mes a la vista para soltar
    const de = await cen(D + ' .fila');
    await raton('mousePressed', de);
    // Si el día no está a la vista, se espera en el borde a que aparezca
    const pie = await v.ev(`document.querySelector('main').getBoundingClientRect().top+20`);
    let a = await cen(`[data-dia="${dia(23)}"]`);
    if (a[1] < pie + 60) {
      for (let i = 1; i <= 6; i++) {
        await raton('mouseMoved', [de[0], de[1] + ((pie - de[1]) * i) / 6]);
        await dormir(20);
      }
      for (let i = 0; i < 60 && (a = await cen(`[data-dia="${dia(23)}"]`))[1] < pie + 80; i++)
        await dormir(20);
      de[1] = pie;
    }
    for (let i = 1; i <= 8; i++) {
      // La página puede seguir deslizándose un poco: el día se busca en cada paso
      a = await cen(`[data-dia="${dia(23)}"]`);
      await raton('mouseMoved', [
        de[0] + ((a[0] - de[0]) * i) / 8,
        de[1] + ((a[1] - de[1]) * i) / 8,
      ]);
      await dormir(20);
    }
    await v.foto('dia-' + n + '-2');
    ok(
      n + ' la copia sigue al ratón y señala el día',
      (await v.ev(
        `!!document.querySelector('.viajando')&&document.querySelector('.destino')?.dataset.dia`,
      )) === dia(23),
    );
    await raton('mouseReleased', a);
    await dormir(900);
    ok(
      n + ' se lleva el objetivo',
      (await v.ev(`JSON.stringify(globalThis.MOV)`)) ===
        JSON.stringify([{ objetivo: 1, uno: dia(16), otro: dia(23) }]),
      await v.ev(`JSON.stringify(globalThis.MOV)`),
    );
    ok(
      n + ' ya no está en el día',
      (await cuantas()) === antes - 1 &&
        /Quitados de este día/.test(await v.ev(`document.querySelector('${D}').textContent`)),
    );
    await v.foto('dia-' + n + '-3');
    await v.pulsar('Deshacer');
    await dormir(700);
    ok(n + ' deshacer lo devuelve', (await cuantas()) === antes);
    await v.ev(`document.querySelector('${D} .objetivo button:last-child').click()`);
    await dormir(700);
    ok(n + ' la ✕ lo quita', (await cuantas()) === antes - 1);
    await v.pulsar('Devolver');
    await dormir(700).catch(() => {});
    ok(n + ' devolver lo devuelve', (await cuantas()) === antes);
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
    await t('keyDown', 'ArrowDown', 40, 2);
    await dormir(600);
    await t('keyUp', 'ArrowDown', 40, 2);
    await v.foto('dia-' + n + '-4');
    ok(
      n + ' con Ctrl se señala el día',
      (await v.ev(`document.querySelector('.destino')?.dataset.dia`)) === dia(30),
    );
    await t('keyUp', 'Control', 17, 0);
    await dormir(900);
    ok(
      n + ' y al soltar se lleva, con el foco en el día',
      (await v.ev(`MOV.at(-1).otro+document.activeElement.dataset.dia`)) === dia(30) + dia(30),
    );
    ok(
      n + ' suma el trabajo',
      /Trabajo de 2 días/.test(await v.ev(`document.querySelector('${D}').textContent`)),
      await v.ev(`document.querySelector('${D}').textContent`),
    );
    await v.foto('dia-' + n + '-5');
    ok(
      n + ' la ayuda está plegada',
      await v.ev(`!document.querySelector('app-calendario-objetivos details').open`),
    );
    await v.ev(`document.querySelector('app-calendario-objetivos summary').click()`);
    await dormir(500);
    await v.ev(
      `document.querySelector('app-calendario-objetivos details').scrollIntoView({block:'center'})`,
    );
    await dormir(500);
    await v.foto('dia-' + n + '-6');
    ok(
      n + ' nada se sale ni hay errores',
      !v.errores.length &&
        (await v.ev(
          `[...document.querySelectorAll('main, app-calendario-objetivos section, app-calendario-objetivos .tarjeta')].every(e=>e.scrollWidth<=e.clientWidth)`,
        )),
      v.errores,
    );
    await v.cerrar();
  }),
);
console.log(mal ? mal + ' MAL' : 'TODO BIEN');
process.exit();
