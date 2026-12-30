// Plantillas por proyecto, en la aplicación real.
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  ordena,
  comprueba,
  limpia,
  opciones,
  PREF,
  ejecutar,
  VERSION,
} from './comun.mjs';
await ejecutar(async () => {
  const v0 = bd('pragma user_version')[0].user_version,
    sesiones = () =>
      JSON.stringify(
        bd(
          'select v.id,v.proyecto_id,s.plantilla_id,v.avance from v_sesion v join sesion s on s.id=v.id order by v.id',
        ),
      );
  const antes = sesiones();
  const gen0 = bd(
      'select id from plantilla where proyecto_id is null and borrado_en is null',
    ).length,
    fijas0 = bd('select id from plantilla where proyecto_id is not null').length,
    pr0 = bd('select id from proyecto').length,
    el0 = +bd("select valor v from ajuste where clave='plantilla_actual'")[0]?.v;
  abrir();
  const w = await conectar(false);
  await dormir(1200);
  const vista = () => ordena(w, 'consultar_sesion'),
    lista = () => ordena(w, 'listar_plantillas');
  if (v0 === 7) {
    const copias = bd('select * from plantilla where origen_id is not null');
    comprueba(
      'migra: cada proyecto con su copia y las fijas intactas',
      bd('pragma user_version')[0].user_version === VERSION &&
        copias.length === gen0 * pr0 &&
        bd('select id from plantilla where proyecto_id is not null and origen_id is null')
          .length === fijas0,
      [gen0, pr0, copias.length, fijas0],
    );
    const v = await vista();
    comprueba(
      'la elegida pasa a ser la del proyecto',
      copias.some(
        (c) => c.id === v.plantilla?.id && c.origen_id === el0 && c.proyecto_id === v.proyecto.id,
      ),
      JSON.stringify(v.plantilla),
    );
  }
  comprueba(
    'sesiones intactas y relaciones sanas',
    sesiones() === antes && bd('pragma foreign_key_check').length === 0,
    JSON.parse(antes).length,
  );
  const { hoja: h } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  const actual = (await vista()).proyecto?.id;
  const quita = async (tipo, id) => {
    await ordena(w, 'borrar', { tipo, id });
    await ordena(w, 'eliminar', { tipo, id });
  };
  for (const x of (await ordena(w, 'listar_proyectos')).filter((x) => /^E2E 41/.test(x.nombre)))
    await quita('proyecto', x.id);
  for (const x of (await lista()).filter((x) => /^E2E 41/.test(x.nombre)))
    await quita('plantilla', x.id);
  const n0 = (await lista()).length;
  // Una general y dos proyectos: uno la coge al crearlo desde la pantalla y otro después
  await ordena(w, 'guardar_general', {
    id: null,
    proyectos: [],
    ficha: {
      nombre: 'E2E 41 G',
      proyecto_id: null,
      ...opciones([h], { meta_palabras: 300, sonido: 'Alarm01' }),
    },
  });
  const g = (await lista()).find((x) => x.nombre === 'E2E 41 G').id;
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(1000);
  const pon = (n, v) => p.ev(`document.querySelector('[name=${n}]').value=${JSON.stringify(v)}`);
  await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(700);
  await p.boton('Nuevo proyecto');
  await dormir(400);
  await pon('nombre', 'E2E 41 A');
  comprueba(
    'una general nueva no llega a ningún proyecto',
    (await lista()).every((x) => x.origen_id !== g),
  );
  comprueba(
    'un proyecto nuevo sale sin plantillas puestas',
    (await p.ev(`document.querySelectorAll('input[name=plantillas]').length`)) === 0,
  );
  const ofrece = await p.ev(
    `(async()=>{const b=[...document.querySelectorAll('[role=combobox]')].at(-1);b.focus();b.value='e2e 41';b.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,200));const o=[...document.querySelectorAll('[role=option]')].map(x=>x.textContent.trim()).join('|');b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,300));return o})()`,
  );
  comprueba('el buscador la encuentra y no ofrece crear', ofrece === 'E2E 41 G', ofrece);
  await p.foto('n40-nuevo.png');
  await p.boton('Guardar proyecto');
  await dormir(700);
  await ordena(w, 'crear_proyecto', {
    ficha: { nombre: 'E2E 41 B', color: '#ea580c', palabras_iniciales: 0, etiquetas: [] },
    plantillas: [],
  });
  const id = async (n) => (await ordena(w, 'listar_proyectos')).find((x) => x.nombre === n).id,
    a = await id('E2E 41 A'),
    b = await id('E2E 41 B');
  const de = async (x) => (await lista()).filter((y) => y.proyecto_id === x);
  comprueba(
    'A tiene solo la marcada y B ninguna',
    (await de(a)).map((x) => x.origen_id).join() === String(g) && (await de(b)).length === 0,
  );
  await ordena(w, 'elegir_proyecto', { id: b });
  await ordena(w, 'anadir_plantilla', { proyecto: b, general: g });
  const ga = (await de(a))[0].id,
    gb = (await de(b))[0].id;
  comprueba(
    'la primera que recibe el proyecto en uso queda elegida',
    (await vista()).plantilla?.id === gb,
  );
  await ordena(w, 'elegir_proyecto', { id: a });
  comprueba('al cambiar de proyecto sigue la misma', (await vista()).plantilla?.id === ga);
  // Editar en el proyecto no toca nada más
  await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
  await dormir(300);
  await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(700);
  const abre = () =>
    p.ev(
      `(()=>{const li=[...document.querySelectorAll('app-proyectos li.tarjeta')].find(l=>l.textContent.includes('E2E 41 A'));[...li.querySelectorAll('button')].find(b=>b.textContent.trim()==='Plantillas').click()})()`,
    );
  await abre();
  await dormir(500);
  await p.foto('n40-proyecto.png');
  await p.ev(`document.querySelector('app-plantillas-proyecto li button').click()`);
  await dormir(400);
  await pon('meta_palabras', '800');
  await p.boton('Guardar plantilla');
  await dormir(600);
  const metas = async () => {
    const l = await lista();
    return [g, ga, gb]
      .map((i) => {
        const x = l.find((y) => y.id === i);
        return x.meta_palabras + '/' + x.volumen;
      })
      .join(' ');
  };
  comprueba('editar en A solo cambia A', (await metas()) === '300/3 800/3 300/3', await metas());
  // Editar la general, con las dos respuestas
  const general = async (meta, vol, boton) => {
    await p.ev(`document.querySelector('[data-apartado=sesiones]').click()`);
    await dormir(500);
    await p.ev(`document.querySelector('[hlmTabsTrigger=plantillas]').click()`);
    await dormir(500);
    await p.ev(
      `[...document.querySelectorAll('app-plantillas li')].find(l=>l.textContent.includes('E2E 41 G')).querySelector('button').click()`,
    );
    await dormir(400);
    await pon('meta_palabras', meta);
    await pon('volumen', vol);
    await p.boton('Guardar plantilla');
    await dormir(500);
    const t = await p.ev(
      `document.querySelector('[role=alertdialog]')?.innerText.replace(/\\s+/g,' ')`,
    );
    await p.foto('n40-pregunta.png');
    await p.boton(boton);
    await dormir(700);
    return t;
  };
  const t = await general('400', '5', 'Aplicar a los proyectos');
  comprueba(
    'pregunta con los proyectos y los cambios',
    /«E2E 41 G» también está en E2E 41 A y E2E 41 B\. Has cambiado: meta de palabras y volumen\./.test(
      t,
    ),
    t,
  );
  comprueba('aplica y respeta lo de A', (await metas()) === '400/5 800/5 400/5', await metas());
  await general('450', '7', 'Solo en la general');
  comprueba('solo en la general', (await metas()) === '450/7 800/5 400/5', await metas());
  // El desplegable del widget y el de la aplicación
  await ordena(w, 'guardar_plantilla', {
    id: null,
    ficha: { nombre: 'E2E 41 propia', proyecto_id: a, ...opciones([h]) },
  });
  await dormir(400);
  const ops = async (c, s) =>
    await c.ev(
      `[...document.querySelectorAll('${s} option')].map(o=>o.textContent.trim()).join('|')`,
    );
  const enW = await ops(w, 'select.plantilla'),
    enP = await ops(p, 'app-barra-sesion select.plantilla');
  comprueba(
    'los dos enseñan solo las de A',
    /E2E 41 propia/.test(enW) && enW.split('|').length === 3 && enP.split('|').length === 3,
    enW + ' · ' + enP,
  );
  await p.ev(
    `(()=>{const s=document.querySelector('app-barra-sesion select.proyecto');s.value='${b}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await dormir(500);
  comprueba(
    'el proyecto se cambia en la barra y el widget lo enseña',
    (await vista()).proyecto.id === b &&
      /E2E 41 B/.test(await w.ev(`document.querySelector('select.proyecto button').textContent`)),
  );
  comprueba('y al pasar a B, las de B', (await ops(w, 'select.plantilla')).split('|').length === 2);
  comprueba(
    'una general no se puede elegir',
    /^FALLO/.test(await ordena(w, 'elegir_plantilla', { id: g })),
  );
  // Botones de editar: desde el widget con la aplicación en otro apartado, y desde la barra
  await ordena(w, 'elegir_plantilla', { id: ga });
  await dormir(300);
  const abierto = () =>
      p.ev(
        `[document.querySelector('app-proyectos input[name=iniciales]')?.closest('li').querySelector('[name=nombre]').value,document.querySelector('app-plantillas-proyecto input[name=nombre]')?.value].join('/')`,
      ),
    otro = async () => {
      await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
      await dormir(300);
    };
  await otro();
  await w.boton('Editar proyecto');
  await dormir(900);
  comprueba('widget: editar proyecto', (await abierto()) === 'E2E 41 A/', await abierto());
  await w.foto('n40-widget.png');
  await otro();
  await w.boton('Editar plantilla');
  await dormir(900);
  comprueba('widget: editar plantilla', (await abierto()) === '/E2E 41 G', await abierto());
  const lapiz = (q) =>
    p.ev(`document.querySelector('app-barra-sesion [aria-label="Editar ${q}"]').click()`);
  await lapiz('proyecto');
  await dormir(600);
  comprueba('barra: editar proyecto', (await abierto()) === 'E2E 41 A/', await abierto());
  await otro();
  await lapiz('plantilla');
  await dormir(900);
  comprueba('barra: editar plantilla', (await abierto()) === '/E2E 41 G', await abierto());
  // Iniciar con la de A usa su meta
  await ordena(w, 'elegir_plantilla', { id: ga });
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_sesion');
  await dormir(500);
  const s = await vista();
  comprueba('la sesión usa lo de su proyecto', s.proyecto.id === a && s.meta_palabras === 800);
  comprueba(
    'con sesión no se puede cambiar en la barra',
    await p.ev(
      `!document.querySelector('app-barra-sesion select.proyecto')&&document.querySelector('app-barra-sesion').textContent.includes('E2E 41 A')`,
    ),
  );
  await w.foto('n40-sesion.png');
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  await quita('sesion', s.numero);
  // Papelera
  await ordena(w, 'borrar', { tipo: 'plantilla', id: g });
  comprueba(
    'borrar la general no quita las de los proyectos',
    (await de(a)).length === 2 && (await de(b)).length === 1,
  );
  await ordena(w, 'recuperar', { tipo: 'plantilla', id: g });
  for (const x of [a, b]) await quita('proyecto', x);
  await quita('plantilla', g);
  if (actual) await ordena(w, 'elegir_proyecto', { id: actual });
  comprueba(
    'no quedan restos',
    (await lista()).length === n0 &&
      sesiones() === antes &&
      bd('pragma foreign_key_check').length === 0,
  );
});
