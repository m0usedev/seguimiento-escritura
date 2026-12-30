// Los calendarios con el ratón de verdad: Mayús, letras, y una sola animación. Guarda y devuelve la base de desarrollo.
import {
  bd,
  dormir,
  abrir,
  conectar,
  di,
  ordena,
  comprueba,
  limpia,
  PREF,
  ejecutar,
  matar,
  carpeta,
  aqui,
} from './comun.mjs';
import fs from 'node:fs';
import path from 'node:path';
const guardada = path.join(aqui, 'base-de-antes'),
  ARCH = ['datos.sqlite', 'datos.sqlite-wal', 'datos.sqlite-shm'];
fs.mkdirSync(guardada, { recursive: true });
for (const a of ARCH) {
  const o = path.join(carpeta, a);
  if (fs.existsSync(o)) fs.copyFileSync(o, path.join(guardada, a));
  else fs.rmSync(path.join(guardada, a), { force: true });
}
const devolver = () => {
  for (const a of ARCH) {
    fs.rmSync(path.join(carpeta, a), { force: true });
    const g = path.join(guardada, a);
    if (fs.existsSync(g)) fs.copyFileSync(g, path.join(carpeta, a));
  }
};
const f = new Date(),
  dia = (n) => {
    const d = new Date(f);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
const ficha = (x) => ({
  nombre: 'E2E',
  color: null,
  medida: 'avance',
  campo: null,
  proyecto: null,
  plantilla: null,
  aplicacion: null,
  etiquetas: [],
  meta: 500,
  periodo: 'diario',
  desde: dia(-1),
  plazos: [],
  semana: Array(7).fill(true),
  minutos_sesion: 30,
  ritmo_a_mano: null,
  formato: 'ambos',
  ...x,
});
await ejecutar(async () => {
  try {
    abrir();
    const w = await conectar(false);
    await dormir(1200);
    await limpia(w);
    await ordena(w, 'guardar_preferencias', { preferencias: PREF });
    for (const n of ['Uno', 'Dos', 'Tres'])
      await ordena(w, 'guardar_objetivo', { id: null, ficha: ficha({ nombre: 'E2E ' + n }) });
    await ordena(w, 'abrir_principal');
    const p = await conectar(true);
    await dormir(900);
    await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
    await dormir(900);
    const clic = async (sel, mod = 0, alto = 0.85) => {
      const [x, y] = await p.ev(
        `(()=>{const e=${sel};e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height*${alto}]})()`,
      );
      await dormir(150);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
        await p.orden('Input.dispatchMouseEvent', {
          type,
          x,
          y,
          button: type === 'mouseMoved' ? 'none' : 'left',
          clickCount: 1,
          modifiers: mod,
        });
      await dormir(600);
    };
    const d = (c, n) => `document.querySelector('${c} [data-dia="${n}"]')`,
      mes =
        f.getMonth() === 11
          ? `${f.getFullYear() + 1}-01`
          : `${f.getFullYear()}-${String(f.getMonth() + 2).padStart(2, '0')}`;
    const libres = (c) =>
      p.ev(
        `[...document.querySelectorAll('${c} [aria-pressed=true]')].map(e=>e.dataset.dia.slice(8)).join()`,
      );
    await ordena(w, 'guardar_objetivo', {
      id: null,
      ficha: ficha({
        nombre: 'E2E fecha',
        meta: 5000,
        periodo: 'unico',
        plazos: [{ tipo: 'fecha', valor: dia(60) }],
        semana: [true, true, true, true, true, false, false],
      }),
    });
    const raton = async (
      sel,
      mod,
      { alto = 0.12, ancho = 0.6, tiembla = 0, espera = 600 } = {},
    ) => {
      const [x, y] = await p.ev(
        `(()=>{const r=${sel}.getBoundingClientRect();return [r.x+r.width*${ancho},r.y+r.height*${alto}]})()`,
      );
      const e = (type, x, y, mas = {}) =>
        p.orden('Input.dispatchMouseEvent', {
          type,
          x,
          y,
          button: type === 'mouseMoved' && !mas.buttons ? 'none' : 'left',
          clickCount: 1,
          modifiers: mod,
          ...mas,
        });
      await e('mouseMoved', x, y);
      await e('mousePressed', x, y);
      if (tiembla) {
        for (let k = 1; k <= tiembla; k++) {
          await e('mouseMoved', x + k, y, { buttons: 1 });
          await dormir(12);
        }
      }
      await dormir(70);
      await e('mouseReleased', x + tiembla, y);
      await dormir(espera);
    };
    for (const [nombre, boton, c] of [
      ['uno', 'Calendario', 'app-calendario-objetivos'],
      ['todos', 'Calendario', 'app-calendario-objetivos'],
    ]) {
      await p.boton(boton);
      await dormir(900);
      if (nombre === 'uno') {
        await p.ev(`document.querySelector('${c} [data-pasar="1"]').click()`);
        await dormir(900);
      }
      const casos = {
        'temblor de 3': { tiembla: 3 },
        'temblor de 5': { tiembla: 5 },
        'temblor de 8': { tiembla: 8 },
        deprisa: { espera: 90 },
      };
      for (const [caso, o] of Object.entries(casos)) {
        await p.ev(`${d(c, mes + '-05')}.scrollIntoView({block:'center'})`);
        await dormir(150);
        await raton(d(c, mes + '-05'), 0, o);
        await raton(d(c, mes + '-07'), 8, o);
        await dormir(700);
        const b = await libres(c),
          sel = await p.ev('getSelection().toString().length');
        await p.ev(`document.querySelector('app-detalle-dias button.libre').click()`);
        await dormir(700);
        const L = (await ordena(w, 'calendario_de_todos', { mes: mes + '-01' }))
          .map((o) =>
            o.dias
              .filter((x) => x.libre)
              .map((x) => x.dia.slice(8) + x.libre[0])
              .join(),
          )
          .join('/');
        const bien = nombre === 'uno' ? /^05e,06e,07e\/+$/ : /^(05t,06t,07t\/?)+$/;
        comprueba(`${nombre}, ${caso}`, b === '05,06,07' && bien.test(L), [
          b,
          L,
          'seleccionado ' + sel,
        ]);
        await ordena(w, 'marcar_libres', {
          objetivo: null,
          desde: mes + '-01',
          hasta: mes + '-28',
          libre: false,
        });
        for (const x of await ordena(w, 'listar_objetivos'))
          await ordena(w, 'marcar_libres', {
            objetivo: x.id,
            desde: mes + '-01',
            hasta: mes + '-28',
            libre: false,
          });
        await p.ev(`window.dispatchEvent(new Event('focus'))`);
        await dormir(600);
      }
    }
  } finally {
    await matar();
    devolver();
    di('base devuelta, versión', bd('pragma user_version')[0].user_version);
  }
});
