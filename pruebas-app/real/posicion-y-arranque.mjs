// Posición del widget, bloqueo, opacidad y arranque con Windows, en los monitores de verdad.
import {
  bd,
  dormir,
  abrir,
  conectar,
  ordena,
  comprueba,
  limpia,
  verVista,
  PREF,
  ejecutar,
  pid,
  proceso,
  matar,
  di,
  aqui,
  VERSION,
  exe,
} from './comun.mjs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const sitio = proceso(path.join(aqui, 'monitores.exe'), []);
await sitio.lista();
const NOMBRE = 'Seguimiento de escritura (desarrollo)',
  CLAVE = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const run = () => {
  try {
    return execFileSync('reg.exe', ['query', CLAVE, '/v', NOMBRE], {
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString();
  } catch {
    return null;
  }
};
await ejecutar(async () => {
  try {
    abrir();
    let w = await conectar(false);
    await dormir(1200);
    const donde = async () => JSON.parse(await sitio.pedir('donde|' + pid()));
    const mons = JSON.parse(await sitio.pedir('monitores|0'));
    comprueba(
      'migrada a la última y relaciones sanas',
      bd('pragma user_version')[0].user_version === VERSION &&
        bd('pragma foreign_key_check').length === 0,
    );
    await limpia(w);
    await ordena(w, 'guardar_preferencias', { preferencias: PREF });
    const v = await ordena(w, 'consultar_lugar_widget');
    comprueba(
      've los mismos monitores que Windows',
      v.monitores.length === mons.length &&
        v.monitores.every((m) =>
          mons.some(
            (x) => x.x === m.x && x.y === m.y && x.ancho === m.ancho && x.principal === m.principal,
          ),
        ),
      JSON.stringify(mons.map((m) => [m.ancho, m.alto, m.dpi])),
    );
    const LADOS = {
      arriba_izquierda: [0, 0],
      arriba: [1, 0],
      arriba_derecha: [2, 0],
      izquierda: [0, 1],
      centro: [1, 1],
      derecha: [2, 1],
      abajo_izquierda: [0, 2],
      abajo: [1, 2],
      abajo_derecha: [2, 2],
    };
    // El alto depende de lo que enseña el widget. En esta prueba no cambia
    const alto = await w.ev('innerHeight');
    const espera = (m, c, z = 1) => {
      const e = m.dpi / 96,
        an = Math.round(280 * z * e),
        al = Math.round(alto * z * e),
        g = Math.round(40 * e),
        f = (p, l, t, k) =>
          k === 0 ? p + g : k === 1 ? p + Math.trunc((l - t) / 2) : p + l - t - g;
      const [i, j] = LADOS[c];
      return { x: f(m.lx, m.lan, an, i), y: f(m.ly, m.lal, al, j), ancho: an, alto: al };
    };
    const casi = (a, b) =>
      a && ['x', 'y', 'ancho', 'alto'].every((k) => Math.abs(a[k] - b[k]) <= 2);
    const elige = async (c, id) => {
      const r = await ordena(w, 'elegir_lugar_widget', { cuadro: c, monitor: id });
      if (r !== 'hecho') di(r);
      await dormir(350);
      return donde();
    };
    let mal = [];
    for (const m of v.monitores) {
      const x = mons.find((x) => x.x === m.x && x.y === m.y);
      for (const c of Object.keys(LADOS)) {
        const d = await elige(c, m.id);
        if (!casi(d, espera(x, c))) mal.push([m.ancho, c, d, espera(x, c)]);
      }
    }
    comprueba(
      `los ${9 * mons.length} cuadros, con la escala de cada monitor`,
      !mal.length,
      JSON.stringify(mal.slice(0, 3)),
    );
    const pr = v.monitores.find((m) => m.principal),
      px = mons.find((m) => m.principal),
      otro = v.monitores.find((m) => !m.principal) ?? pr,
      ox = mons.find((x) => x.x === otro.x && x.y === otro.y);
    // El zoom no lo separa de su esquina
    await elige('abajo_derecha', otro.id);
    await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, zoom_widget: 150 } });
    await dormir(500);
    let d = await donde();
    comprueba(
      'al 150 % sigue en su esquina',
      casi(d, espera(ox, 'abajo_derecha', 1.5)),
      JSON.stringify([d, espera(ox, 'abajo_derecha', 1.5)]),
    );
    await ordena(w, 'guardar_preferencias', { preferencias: PREF });
    // Arrastrar: se coge por el texto del estado
    await elige('centro', otro.id);
    await ordena(w, 'fijar_widget', { fijado: true });
    await dormir(300);
    const agarre = async () => {
      const [x, y] = JSON.parse(
        await w.ev(
          `(r=>JSON.stringify([(r.x+60)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio]))(document.querySelector('.estado').getBoundingClientRect())`,
        ),
      );
      return Math.round(x) + '|' + Math.round(y);
    };
    const arrastra = async (x, y) => {
      const a = await donde();
      const r = await sitio.pedir(`arrastra|${pid()}|${await agarre()}|${x}|${y}`);
      await dormir(500);
      const b = await donde();
      return { r, a, b, movido: [b.x - a.x, b.y - a.y] };
    };
    let m = await arrastra(-150, -90);
    comprueba(
      'se arrastra',
      Math.abs(m.movido[0] + 150) < 8 && Math.abs(m.movido[1] + 90) < 8,
      JSON.stringify([m.r, m.movido]),
    );
    const fila = () => bd('select * from widget')[0];
    comprueba(
      'se apunta dónde, sin cambiar el cuadro',
      fila().cuadro === 'centro' &&
        fila().ultimo_x === m.b.x - ox.x &&
        fila().ultimo_y === m.b.y - ox.y,
      JSON.stringify([fila().ultimo_x, fila().ultimo_y]),
    );
    await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, opacidad_widget: 60 } });
    await dormir(400);
    comprueba('cambiar un ajuste no lo mueve', casi(await donde(), m.b));
    comprueba(
      'la opacidad se ve al momento',
      (await w.ev(`getComputedStyle(document.querySelector('main')).opacity`)) === '0.6',
    );
    await ordena(w, 'quitar_widget');
    await dormir(1200);
    w.cerrar();
    abrir.name;
    await ordena2('mostrar');
    w = await conectar(false);
    await dormir(1200);
    await verVista(w);
    comprueba(
      'al quitarlo y mostrarlo sigue donde se soltó',
      casi(await donde(), m.b),
      JSON.stringify([await donde(), m.b]),
    );
    // Bloqueado
    await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, bloquear_widget: true } });
    await dormir(400);
    let q = await arrastra(120, 60);
    comprueba(
      'bloqueado no se mueve',
      q.r === 'ok' && q.movido.join() === '0,0',
      JSON.stringify([q.r, q.movido]),
    );
    await ordena(w, 'guardar_preferencias', { preferencias: PREF });
    await dormir(300);
    // Volver a abrir: el cuadro
    w.cerrar();
    await matar();
    abrir();
    w = await conectar(false);
    await dormir(1200);
    await verVista(w);
    comprueba(
      'al volver a abrir, en su cuadro',
      casi(await donde(), espera(ox, 'centro')),
      JSON.stringify(await donde()),
    );
    // Donde lo dejé
    let e = await elige('donde_lo_deje', otro.id);
    comprueba('al elegir «Donde lo dejé» no se mueve', casi(e, espera(ox, 'centro')));
    q = await arrastra(-200, 70);
    w.cerrar();
    await matar();
    abrir();
    w = await conectar(false);
    await dormir(1200);
    await verVista(w);
    comprueba(
      '«Donde lo dejé» vuelve al último sitio',
      casi(await donde(), q.b) && q.movido[0] < -150,
      JSON.stringify([await donde(), q.b]),
    );
    e = await elige('arriba_izquierda', '\\\\?\\DISPLAY#NOEXISTE');
    comprueba(
      'sin su monitor, en el principal',
      casi(e, espera(px, 'arriba_izquierda')),
      JSON.stringify(e),
    );
    // Arranque
    comprueba(
      'el arranque viene apagado',
      (await ordena(w, 'consultar_arranque')) === false ||
        ((await ordena(w, 'consultar_arranque')) === 'hecho' && !run()),
      run(),
    );
    await ordena(w, 'cambiar_arranque', { arrancar: true });
    const r1 = run();
    await ordena(w, 'cambiar_arranque', { arrancar: false });
    comprueba(
      'se apunta con el nombre de la aplicación y se quita',
      /"[A-Z]:\\.*seguimiento-escritura\.exe"/i.test(r1 ?? '') && !run(),
      (r1 ?? 'nada').trim().split('\n').at(-1).trim(),
    );
    await ordena(w, 'fijar_widget', { fijado: false });
    await elige('arriba_izquierda', null);
  } finally {
    try {
      execFileSync('reg.exe', ['delete', CLAVE, '/v', NOMBRE, '/f'], { stdio: 'ignore' });
    } catch {}
    sitio.p.kill();
  }
});
async function ordena2() {
  const { spawn } = await import('node:child_process');
  spawn(exe, { stdio: 'ignore' });
  const p = await conectar(true);
  await dormir(600);
  await ordena(p, 'mostrar_widget');
  await ordena(p, 'usar_widget');
  p.cerrar();
  await dormir(900);
}
