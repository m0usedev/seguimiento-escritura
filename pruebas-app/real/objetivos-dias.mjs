// Llevar trabajo a otro día, también a uno pasado, devolverlo, quitarlo y deshacer.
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
  VERSION,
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
    for (const n of ['Uno'])
      await ordena(w, 'guardar_objetivo', { id: null, ficha: ficha({ nombre: 'E2E ' + n }) });
    await ordena(w, 'abrir_principal');
    const p = await conectar(true);
    await dormir(900);
    await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
    await dormir(900);
    const id = (await ordena(w, 'listar_objetivos')).find((o) => o.nombre === 'E2E Uno').id,
      [ayer, hoy, man] = [dia(-1), dia(0), dia(1)];
    comprueba('migra a la última', bd('pragma user_version')[0].user_version === VERSION);
    /** Lleva el calendario al mes de un día: el 1, «ayer» es de otro mes, y el último, «mañana». */
    const aSuMes = async (n) => {
      const visto = await p.ev(
        `document.querySelector('app-calendario-objetivos [data-dia]').dataset.dia`,
      );
      if (visto.slice(0, 7) === n.slice(0, 7)) return;
      const hacia = n < visto ? 'Mes anterior' : 'Mes siguiente';
      await p.ev(
        `document.querySelector('app-calendario-objetivos button[aria-label="${hacia}"]').click()`,
      );
      await dormir(900);
    };
    const letra = async (n) => {
      await aSuMes(n);
      return p.ev(
        `(()=>{const c=document.querySelector('app-calendario-objetivos [data-dia="${n}"]');if(!c)return 'otro mes';const l=c.querySelector('.letra');return l?(l.classList.contains('sin-hacer')?'sin hacer':'toca')+(l.querySelector('ng-icon')?'+':''):''})()`,
      );
    };
    const elige = async (n) => {
      await aSuMes(n);
      await p.ev(`document.querySelector('app-calendario-objetivos [data-dia="${n}"]').click()`);
      await dormir(600);
    };
    const boton = async (t) => {
      await p.ev(
        `[...document.querySelectorAll('app-detalle-dias button')].find(b=>b.textContent.trim()==='${t}'||b.ariaLabel?.startsWith('${t}')).click()`,
      );
      await dormir(800);
    };
    const relee = async () => {
      await p.ev(`window.dispatchEvent(new Event('focus'))`);
      await dormir(700);
    };
    const jor = async () => {
      const o = {};
      for (const m of new Set([ayer, hoy, man].map((x) => x.slice(0, 7) + '-01')))
        for (const x of await ordena(w, 'calendario_objetivo', { id, mes: m }))
          o[x.dia] = x.jornadas;
      return [ayer, hoy, man].map((x) => o[x]).join();
    };
    await ordena(w, 'marcar_libres', { objetivo: id, desde: ayer, hasta: ayer, libre: true });
    await relee();
    comprueba('ayer libre', (await letra(ayer)) === '' && (await letra(hoy)) === 'toca', [
      await letra(ayer),
      await letra(hoy),
    ]);
    await ordena(w, 'mover_dia', { objetivo: null, uno: hoy, otro: ayer });
    await relee();
    comprueba(
      'hoy llevado a ayer se ve en ayer',
      (await letra(ayer)) === 'sin hacer' && (await letra(hoy)) === '',
      [await letra(ayer), await letra(hoy)],
    );
    await elige(hoy);
    await boton('Devolver');
    comprueba(
      'devolver los deja como estaban',
      (await letra(ayer)) === '' && (await letra(hoy)) === 'toca' && (await jor()) === '0,1,1',
      [await letra(ayer), await letra(hoy), await jor()],
    );
    await ordena(w, 'mover_objetivo', { objetivo: id, uno: hoy, otro: man });
    await relee();
    comprueba('juntos', (await jor()) === '0,0,2', await jor());
    await elige(hoy);
    await boton('Devolver');
    comprueba('devolver resta del otro', (await jor()) === '0,1,1', await jor());
    await ordena(w, 'mover_objetivo', { objetivo: id, uno: hoy, otro: man });
    await relee();
    await elige(man);
    await boton('Quitar «');
    const q = await jor();
    await p.ev(
      `[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()==='Deshacer')[0].click()`,
    );
    await dormir(800);
    comprueba('quitar y deshacer', q === '0,0,0' && (await jor()) === '0,0,2', [q, await jor()]);
    await elige(man);
    await boton('Quitar «');
    await boton('Devolver');
    comprueba('quitar y devolver', (await jor()) === '0,0,2', await jor());
    comprueba('relaciones sanas', !bd('pragma foreign_key_check').length);
  } finally {
    await matar();
    devolver();
    di('base devuelta, versión', bd('pragma user_version')[0].user_version);
  }
});
