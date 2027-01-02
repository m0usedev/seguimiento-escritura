// Objetivos en la aplicación real: migración, avance en directo, medianoche, días libres, papelera y consumo con dos años de datos.
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  di,
  ordena,
  comprueba,
  limpia,
  opciones,
  PREF,
  ejecutar,
  matar,
  medir,
  carpeta,
  aqui,
  VERSION,
} from './comun.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const guardada = path.join(aqui, 'base-de-antes');
const ARCH = ['datos.sqlite', 'datos.sqlite-wal', 'datos.sqlite-shm'];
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
const escribe = (f) => {
  const d = new DatabaseSync(path.join(carpeta, 'datos.sqlite'));
  try {
    d.exec('begin');
    f(d);
    d.exec('commit');
  } finally {
    d.close();
  }
};
const dia = (n) => {
  const f = new Date();
  f.setDate(f.getDate() + n);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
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
    const foto = () =>
        JSON.stringify(bd('select id,proyecto_id,avance,trabajado_s from v_sesion order by id')),
      v0 = bd('pragma user_version')[0].user_version,
      antes = foto();
    abrir();
    let w = await conectar(false);
    await dormir(1200);
    comprueba(
      'migra de la ' + v0 + ' a la última con todo igual',
      bd('pragma user_version')[0].user_version === VERSION &&
        foto() === antes &&
        !bd('pragma foreign_key_check').length,
    );
    await limpia(w);
    await ordena(w, 'guardar_preferencias', {
      preferencias: { ...PREF, reducir_movimiento_principal: true },
    });
    w.cerrar();
    await matar();
    // Un proyecto limpio con la sesión de 23:30 a 00:30 de ayer a hoy
    let P;
    escribe((d) => {
      P = Number(
        d
          .prepare(
            "insert into proyecto(nombre,color,creado_en) values('E2E 60','#7c3aed',datetime('now'))",
          )
          .run().lastInsertRowid,
      );
      const utc = (x) => d.prepare("select strftime('%Y-%m-%dT%H:%M:%SZ',?,'utc') v").get(x).v;
      const a = utc(dia(-1) + ' 23:30:00'),
        m = utc(dia(0) + ' 00:10:00'),
        b = utc(dia(0) + ' 00:30:00');
      const s = d
        .prepare(
          "insert into sesion(proyecto_id,estado,inicio,fin,dia_inicio,dia_fin,ultima_senal) values(?,'finalizada',?,?,?,?,?)",
        )
        .run(P, a, b, dia(-1), dia(0), b).lastInsertRowid;
      const r = d.prepare(
        "insert into registro_palabras(proyecto_id,sesion_id,momento,dia,escritas,borradas,origen) values(?,?,?,?,?,0,'teclado')",
      );
      r.run(P, s, a, dia(-1), 600);
      r.run(P, s, m, dia(0), 200);
    });
    abrir();
    w = await conectar(false);
    await dormir(1200);
    const { hoja: h } = await limpia(w);
    const actual = (await ordena(w, 'consultar_sesion')).proyecto?.id;
    await ordena(w, 'elegir_proyecto', { id: P });
    await ordena(w, 'abrir_principal');
    const p = await conectar(true);
    await dormir(900);
    await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
    await dormir(600);
    // Crear desde la interfaz
    const texto = async () => await p.texto();
    const pon = (n, v) =>
      p.ev(
        `(()=>{const e=document.querySelector('app-formulario-objetivo [name=${n}]');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}))})()`,
      );
    await p.boton('Nuevo objetivo');
    await dormir(500);
    await pon('nombre', 'E2E diario');
    await pon('desde', dia(-3));
    await dormir(500);
    comprueba(
      'el plan se ve antes de guardar',
      /Así queda el plan.*500 palabras/.test(await texto()),
    );
    await p.foto('n60-nuevo.png');
    await p.boton('Guardar objetivo');
    await dormir(700);
    let o = (await ordena(p, 'listar_objetivos')).find((x) => x.nombre === 'E2E diario');
    const de = async (n) => {
      const c = await ordena(p, 'calendario_objetivo', { id: o.id, mes: n });
      return c.find((x) => x.dia === n);
    };
    const [y, t] = [await de(dia(-1)), await de(dia(0))];
    comprueba('23:30 a 00:30: 800 ayer y 0 hoy', y.hecho === 800 && y.cumplido && t.hecho === 0, [
      y.hecho,
      t.hecho,
    ]);
    await p.boton('Calendario');
    await dormir(700);
    await p.ev(`document.querySelector('app-compartidas input').click()`);
    await dormir(700);
    const [y2, t2] = [await de(dia(-1)), await de(dia(0))];
    comprueba(
      'marcada en el calendario: 800 y 200',
      y2.hecho === 800 && t2.hecho === 200 && /200 de 500 palabras/.test(await texto()),
      [y2.hecho, t2.hecho],
    );
    await p.foto('n60-calendario.png');
    // Avanza sola mientras se escribe
    await hoja.pedir('delante');
    await ordena(w, 'iniciar_a_mano', { proyecto: P, opciones: opciones([h]) });
    await dormir(500);
    await hoja.pedir('teclas|12|aa ');
    await dormir(11500);
    comprueba(
      'la barra avanza sola al escribir',
      /212 de 500 palabras/.test(await texto()),
      (await texto()).match(/\d+ de 500 palabras/)?.[0],
    );
    await ordena(w, 'ofuscar_sesion', { ofuscar: true });
    await dormir(400);
    comprueba(
      'ofuscar la sesión no tapa los objetivos',
      await p.ev(
        `!!document.querySelector('app-barra-objetivo')&&!document.querySelector('app-objetivos .ofuscado')`,
      ),
    );
    await ordena(w, 'ofuscar_sesion', { ofuscar: false });
    await ordena(w, 'abrir_resumen');
    await ordena(w, 'cerrar_resumen', {
      cierre: { nota: '', etiquetas: [], total: null, campos: [] },
    });
    await dormir(500);
    // El ejemplo del documento: 57.700 palabras, de lunes a viernes, a 600 por hora. El año que
    // viene, para que siempre esté por empezar
    const siguiente = new Date().getFullYear() + 1;
    const s = await ordena(p, 'probar_objetivo', {
      id: null,
      ficha: ficha({
        medida: 'escritas',
        proyecto: P,
        meta: 57700,
        periodo: 'unico',
        desde: `${siguiente}-01-01`,
        plazos: [{ tipo: 'fecha', valor: `${siguiente}-06-30` }],
        semana: [true, true, true, true, true, false, false],
        ritmo_a_mano: 600,
      }),
    });
    comprueba(
      'un plan de verdad llega entero',
      Math.abs(s.plazos?.[0]?.reparto?.sesiones - 57700 / (s.habitual.por_hora / 2)) < 0.01 &&
        s.estado === 'por_empezar',
      [s.plazos?.[0]?.queda, s.plazos?.[0]?.reparto?.sesiones],
    );
    comprueba(
      'con dos sesiones ya usa su ritmo y no el puesto a mano',
      s.habitual.a_mano === false && s.habitual.por_hora !== 600,
      Math.round(s.habitual.por_hora),
    );
    // Días libres por la interfaz, y papelera
    await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
    await dormir(500);
    await p.ev(`document.querySelector('[data-dia="${dia(0)}"]').click()`);
    await dormir(300);
    await p.ev(`document.querySelector('app-detalle-dias button.libre').click()`);
    await dormir(600);
    comprueba('hoy libre: no toca escribir', /Hoy no toca escribir/.test(await texto()));
    await p.ev(`document.querySelector('app-detalle-dias button.libre').click()`);
    await dormir(500);
    // El calendario dice qué toca, y en el de todos se mueve un día arrastrándolo
    {
      await ordena(p, 'guardar_objetivo', {
        id: null,
        ficha: ficha({
          nombre: 'E2E páginas',
          proyecto: P,
          meta: 1000,
          periodo: 'unico',
          desde: dia(0),
          plazos: [{ tipo: 'fecha', valor: dia(40) }],
          semana: [true, true, true, true, true, false, false],
        }),
      });
      const otro = (await ordena(p, 'listar_objetivos')).find((x) => x.nombre === 'E2E páginas').id;
      await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
      await dormir(400);
      await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
      await dormir(700);
      const f = new Date();
      const mes1 = `${f.getMonth() === 11 ? f.getFullYear() + 1 : f.getFullYear()}-${String(((f.getMonth() + 1) % 12) + 1).padStart(2, '0')}-01`;
      await p.ev(`document.querySelector('app-calendario-objetivos [data-pasar="1"]').click()`);
      await dormir(900);
      const dias = async () =>
        (await ordena(p, 'calendario_de_todos', { mes: mes1 })).find((x) => x.objetivo === otro)
          ?.dias ?? [];
      const c = await dias();
      const tocan = c.filter((x) => x.previsto);
      comprueba(
        'dice qué toca cada día de entre semana',
        tocan.length > 5 &&
          tocan.every((x) => ![0, 6].includes(new Date(x.dia + 'T12:00').getDay())) &&
          (await p.ev(
            `document.querySelector('app-calendario-objetivos [data-dia="${tocan[0].dia}"]').classList.contains('toca')`,
          )),
        [tocan.length, tocan[0]?.previsto],
      );
      await p.foto('n60-todos.png');
      const uno = tocan.find((x) => new Date(x.dia + 'T12:00').getDay() === 3).dia,
        sab = c.find((x) => x.dia > uno && new Date(x.dia + 'T12:00').getDay() === 6).dia;
      await p.ev(
        `(()=>{const s=document.querySelector('app-calendario-objetivos select');s.value='${otro}';s.dispatchEvent(new Event('change'))})()`,
      );
      await dormir(200);
      await p.ev(
        `(()=>{const g=d=>{const e=document.querySelector('app-calendario-objetivos [data-dia="'+d+'"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [e,r.x+r.width/2,r.y+r.height/2]};g('${sab}');const [a,x,y]=g('${uno}'),r=document.querySelector('app-calendario-objetivos [data-dia="${sab}"]').getBoundingClientRect();const e=(n,o,X,Y)=>o.dispatchEvent(new PointerEvent(n,{bubbles:true,button:0,clientX:X,clientY:Y}));e('pointerdown',a,x,y);e('pointermove',window,x+20,y);e('pointermove',window,r.x+r.width/2,r.y+r.height/2);e('pointerup',window,r.x+r.width/2,r.y+r.height/2)})()`,
      );
      await dormir(900);
      const d = await dias(),
        D = (x) => d.find((y) => y.dia === x);
      comprueba(
        'arrastrar un miércoles al sábado los cambia',
        D(uno).libre === 'este' && !D(uno).previsto && D(sab).extra && D(sab).previsto > 0,
        [D(uno).libre, D(sab).extra],
      );
      const en = (await ordena(p, 'calendario_de_todos', { mes: mes1 }))
        .find((x) => x.objetivo === o.id)
        .dias.find((x) => x.dia === uno);
      comprueba('y el otro objetivo sigue igual', !en.libre && !en.extra);
      await ordena(p, 'mover_dia', { objetivo: otro, uno: sab, otro: uno });
      comprueba('y vuelve a su sitio', JSON.stringify(await dias()) === JSON.stringify(c));
      await ordena(p, 'borrar', { tipo: 'objetivo', id: otro });
      await ordena(p, 'eliminar', { tipo: 'objetivo', id: otro });
      await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
      await dormir(400);
      await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
      await dormir(600);
    }
    // Cambiar lo que ya ha pasado: entre dos días, quitarlo de uno y deshacer
    {
      await ordena(p, 'guardar_objetivo', {
        id: null,
        ficha: ficha({
          nombre: 'E2E pasado',
          proyecto: P,
          meta: 5000,
          periodo: 'unico',
          desde: dia(-3),
          plazos: [{ tipo: 'fecha', valor: dia(20) }],
        }),
      });
      const id = (await ordena(p, 'listar_objetivos')).find((x) => x.nombre === 'E2E pasado').id;
      const en = async (n) =>
          (await ordena(p, 'calendario_objetivo', { id, mes: n })).find((x) => x.dia === n),
        ses = foto();
      const ver = async () => [(await en(dia(-1))).hecho, (await en(dia(0))).hecho];
      const v = await ordena(p, 'mover_dia', { objetivo: id, uno: dia(0), otro: dia(-1) });
      comprueba(
        'dos días pasados se cambian con lo hecho',
        JSON.stringify(await ver()) === '[212,600]' && foto() === ses,
        await ver(),
      );
      await ordena(p, 'deshacer_dias', { vuelta: v });
      comprueba('y se deshace', JSON.stringify(await ver()) === '[600,212]', await ver());
      await ordena(p, 'mover_dia', { objetivo: id, uno: dia(1), otro: dia(-1) });
      comprueba(
        'lo de mañana se suma a ayer',
        (await en(dia(-1))).jornadas === 2 &&
          (await en(dia(1))).jornadas === 0 &&
          (await ver())[0] === 600,
      );
      comprueba(
        'uno de dos días que cuenta en los dos no se mueve',
        /FALLO.*Desmárcala/.test(
          await ordena(p, 'quitar_del_dia', { objetivo: o.id, dia: dia(0) }),
        ),
      );
      await p.ev(`window.dispatchEvent(new Event('focus'))`);
      await dormir(500);
      await p.ev(
        `(()=>{const s=document.querySelector('app-calendario-objetivos select');s.value='';s.dispatchEvent(new Event('change'))})()`,
      );
      await dormir(500);
      if (!(await p.ev(`!!document.querySelector('[data-dia="${dia(-1)}"]')`))) {
        await p.ev(`document.querySelector('app-calendario-objetivos [data-pasar="-1"]').click()`);
        await dormir(900);
      }
      await p.ev(`document.querySelector('[data-dia="${dia(-1)}"]').click()`);
      await dormir(500);
      await p.foto('n60-detalle.png');
      await p.ev(
        `document.querySelector('[aria-label="Quitar «E2E pasado» de este día"]').click()`,
      );
      await dormir(700);
      comprueba(
        'la ✕ lo quita de ese día y se puede devolver',
        (await ver())[0] === 0 && /Quitados de este día/i.test(await texto()),
      );
      await p.boton('Deshacer');
      await dormir(700);
      comprueba(
        'deshacer desde el aviso',
        (await ver())[0] === 600 && (await en(dia(-1))).jornadas === 2,
      );
      await ordena(p, 'borrar', { tipo: 'objetivo', id });
      await ordena(p, 'eliminar', { tipo: 'objetivo', id });
      await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
      await dormir(400);
      await p.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
      await dormir(600);
    }
    await p.boton('Borrar');
    await dormir(500);
    const b = (await ordena(p, 'listar_papelera')).find((x) => x.tipo === 'objetivo');
    comprueba(
      'va a la papelera',
      b?.nombre === 'E2E diario' && !(await ordena(p, 'listar_objetivos')).length,
    );
    await p.boton('Deshacer');
    await dormir(500);
    comprueba(
      'y vuelve con lo marcado',
      (await de(dia(0))).hecho === 212,
      (await de(dia(0))).hecho,
    );
    p.cerrar();
    w.cerrar();
    await matar();
    // Dos años de sesiones diarias, para medir
    escribe((d) => {
      const is = d.prepare(
          "insert into sesion(proyecto_id,estado,inicio,fin,dia_inicio,dia_fin,ultima_senal) values(?,'finalizada',?,?,?,?,?)",
        ),
        ir = d.prepare(
          "insert into registro_palabras(proyecto_id,sesion_id,momento,dia,escritas,borradas,origen) values(?,?,?,?,?,1,'teclado')",
        );
      for (let i = 2; i < 732; i++)
        for (const hh of ['10', '17']) {
          const D = dia(-i),
            t = (m) => `${D}T${hh}:${String(m).padStart(2, '0')}:00Z`;
          const n = is.run(P, t(0), t(45), D, D, t(45)).lastInsertRowid;
          for (let m = 0; m < 45; m++) ir.run(P, n, t(m), D, 14);
        }
    });
    di('filas', bd('select count(*) n from registro_palabras')[0].n);
    abrir();
    w = await conectar(false);
    await dormir(1200);
    await limpia(w);
    await ordena(w, 'elegir_proyecto', { id: P });
    for (const x of [
      {
        nombre: 'E2E total',
        medida: 'total',
        proyecto: P,
        meta: 2e6,
        periodo: 'unico',
        desde: dia(-700),
        plazos: [
          { tipo: 'fecha', valor: dia(300) },
          { tipo: 'horas', valor: 2000 },
        ],
      },
      { nombre: 'E2E tiempo', medida: 'tiempo', meta: 600, periodo: 'semanal', desde: dia(-700) },
      { nombre: 'E2E días', medida: 'dias', meta: 20, periodo: 'mensual', desde: dia(-700) },
    ])
      await ordena(w, 'guardar_objetivo', { id: null, ficha: ficha(x) });
    const t1 = await w.ev(
      `(async()=>{const r=[];for(let i=0;i<5;i++){const a=performance.now();await window.__TAURI_INTERNALS__.invoke('listar_objetivos');r.push(Math.round(performance.now()-a))}return r})()`,
    );
    comprueba('cuatro objetivos con dos años de datos, en ms', Math.max(...t1) < 300, t1);
    await ordena(w, 'abrir_principal');
    const q = await conectar(true);
    await dormir(900);
    await q.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
    await dormir(800);
    await q.boton('Ver plan');
    await dormir(500);
    await q.foto('n60-dos-anos.png');
    await hoja.pedir('delante');
    await ordena(w, 'iniciar_a_mano', { proyecto: P, opciones: opciones([h]) });
    await dormir(500);
    const m = medir('sesion', 20);
    for (let i = 0; i < 9; i++) {
      await hoja.pedir('teclas|8|aa ');
      await dormir(1200);
    }
    di('con Objetivos abierto', (await m).slice(0, 220));
  } finally {
    await matar();
    devolver();
    di('base de desarrollo devuelta, versión', bd('pragma user_version')[0].user_version);
  }
});
