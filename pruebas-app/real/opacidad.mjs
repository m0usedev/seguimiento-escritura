// Otra opacidad con el ratón encima del widget.
import {
  dormir,
  abrir,
  conectar,
  ordena,
  comprueba,
  limpia,
  PREF,
  ejecutar,
  pid,
  proceso,
  medir,
  di,
  aqui,
} from './comun.mjs';
import path from 'node:path';
const sitio = proceso(path.join(aqui, 'monitores.exe'), []);
await sitio.lista();
await ejecutar(async () => {
  try {
    abrir();
    const w = await conectar(false);
    await dormir(1200);
    await limpia(w);
    const op = () => w.ev(`getComputedStyle(document.querySelector('main')).opacity`),
      raton = async (x, y) => {
        const r = await sitio.pedir(`raton|${pid()}|${x}|${y}`);
        await dormir(500);
        return r;
      },
      pon = async (p) => {
        await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, ...p } });
        await dormir(500);
      };
    await ordena(w, 'elegir_lugar_widget', { cuadro: 'centro', monitor: null });
    await ordena(w, 'fijar_widget', { fijado: true });
    await dormir(400);
    await raton(-60, -60);
    await pon({ opacidad_widget: 50 });
    const a = [await op()];
    const r1 = await raton(90, 90);
    a.push(await op());
    comprueba('apagada: con el ratón no cambia', r1 === 'encima' && a.join() === '0.5,0.5', a);
    await raton(-60, -60);
    await pon({ opacidad_widget: 50, cambiar_opacidad_encima: true, opacidad_widget_encima: 100 });
    const f = await op();
    await raton(90, 90);
    const d = await op();
    await w.foto('n52-encima.png');
    await raton(-60, -60);
    const g = await op();
    comprueba('50 % fuera, 100 % encima y 50 % al salir', [f, d, g].join() === '0.5,1,0.5', [
      f,
      d,
      g,
    ]);
    await raton(90, 90);
    await pon({ opacidad_widget: 50, cambiar_opacidad_encima: true, opacidad_widget_encima: 80 });
    comprueba('cambiarla se ve al momento', (await op()) === '0.8', await op());
    await raton(90, 60);
    const s = await w.ev(
      `(()=>{const s=document.querySelector('select.proyecto');s.focus();s.showPicker?.();return s.matches(':open')})()`,
    );
    const enLaLista = await raton(90, 120);
    comprueba('con el desplegable abierto no se apaga', (await op()) === '0.8', [
      s,
      enLaLista,
      await op(),
      await w.ev(`[...document.querySelectorAll(':hover')].map(x=>x.tagName).join('>')`),
    ]);
    await raton(-60, -60);
    await pon({});
    const e = [await op()];
    await raton(90, 90);
    e.push(await op());
    comprueba('de fábrica, opaco siempre', e.join() === '1,1', e);
    await raton(-60, -60);
    await pon({ opacidad_widget: 50, cambiar_opacidad_encima: true });
    for (let i = 0; i < 4; i++) {
      await raton(90, 90);
      await raton(-60, -60);
    }
    await dormir(1500);
    di((await medir('sesion', 10)).slice(0, 170));
    await pon({});
    await ordena(w, 'fijar_widget', { fijado: false });
    await ordena(w, 'elegir_lugar_widget', { cuadro: 'arriba_izquierda', monitor: null });
  } finally {
    sitio.p.kill();
  }
});
