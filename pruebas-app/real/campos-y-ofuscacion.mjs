// La 0.3.3 en Windows: migración, campos propios y ofuscación compartida.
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
  VERSION,
} from './comun.mjs';
const vista = (c) => ordena(c, 'consultar_sesion');
await ejecutar(async () => {
  const foto = () =>
    JSON.stringify(
      bd('select id,proyecto_id,trabajado_s,escritas,borradas,avance from v_sesion order by id'),
    );
  const v0 = bd('pragma user_version')[0].user_version,
    antes = foto();
  abrir();
  const w = await conectar(false);
  await dormir(1200);
  comprueba(
    'migra y las sesiones siguen igual',
    bd('pragma user_version')[0].user_version === VERSION && foto() === antes,
    `desde la ${v0}, ${JSON.parse(antes).length} sesiones`,
  );
  const { hoja: h } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  for (const [l, t, n] of [
    ['listar_proyectos', 'proyecto', 'E2E 33'],
    ['listar_etiquetas', 'etiqueta', 'e2e-uno'],
    ['listar_etiquetas', 'etiqueta', 'e2e-dos'],
  ])
    for (const x of (await ordena(w, l)).filter((x) => x.nombre === n)) {
      await ordena(w, 'borrar', { tipo: t, id: x.id });
      await ordena(w, 'eliminar', { tipo: t, id: x.id });
    }
  const actual = (await vista(w)).proyecto?.id;
  await ordena(w, 'crear_proyecto', {
    ficha: { nombre: 'E2E 33', color: '#ea580c', palabras_iniciales: 0, etiquetas: [] },
    plantillas: [],
  });
  const pr = (await ordena(w, 'listar_proyectos')).find((p) => p.nombre === 'E2E 33').id;
  const uno = await ordena(w, 'crear_etiqueta', { nombre: 'e2e-uno', proyecto: null }),
    dos = await ordena(w, 'crear_etiqueta', { nombre: 'e2e-dos', proyecto: pr });
  await ordena(w, 'crear_campo', { proyecto: pr, ficha: { nombre: 'Páginas', etiquetas: [uno] } });
  const campo = async () => (await ordena(w, 'listar_campos')).find((c) => c.proyecto_id === pr);
  const c = (await campo()).id;
  // Empieza ofuscada, y el ojo vale para las dos
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(900);
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', {
    proyecto: pr,
    opciones: opciones([h], { ofuscar: true, meta_palabras: 40 }),
  });
  await dormir(400);
  const ojos = async () =>
    [
      await w.ev(`!!document.querySelector('.cifras.ofuscado')`),
      await p.ev(`!!document.querySelector('.dato.ofuscado')`),
    ].join();
  comprueba('empieza ofuscada en las dos', (await ojos()) === 'true,true');
  await hoja.pedir('teclas|10|aa ');
  await dormir(1200);
  await w.foto('n33-ofuscada.png');
  await p.foto('n33-principal.png');
  comprueba('sigue contando', (await vista(w)).avance === 10, (await vista(w)).avance);
  await w.ev(`document.querySelector('.ojo').click()`);
  await dormir(300);
  comprueba('el ojo del widget enseña en las dos', (await ojos()) === 'false,false');
  await p.ev(`document.querySelector('[aria-label="Ofuscar los datos de la sesión"]').click()`);
  await dormir(300);
  comprueba('el de la principal ofusca en las dos', (await ojos()) === 'true,true');
  await hoja.pedir('delante');
  await dormir(300);
  await hoja.pedir('teclas|29|aa ');
  for (let i = 0; i < 30 && (await vista(w)).avance < 39; i++) await dormir(100);
  await dormir(300);
  const casi = [(await vista(w)).avance, await ojos()].join();
  await hoja.pedir('teclas|1|aa ');
  await dormir(900);
  comprueba(
    'al cumplir la meta se enseña en las dos',
    casi === '39,true,true' && (await vista(w)).avance === 40 && (await ojos()) === 'false,false',
    casi,
  );
  await w.foto('n33-meta.png');
  await w.ev(`document.querySelector('.ojo').click()`);
  await hoja.pedir('teclas|3|aa ');
  await dormir(600);
  comprueba('después se puede volver a ofuscar', (await ojos()) === 'true,true');
  // El resumen: sin ofuscar, y el campo sale con su etiqueta
  await ordena(w, 'abrir_resumen');
  await dormir(2500);
  const s = (await vista(w)).numero;
  comprueba(
    'al finalizar se quita',
    (await ojos()) === 'false,false' && !(await vista(w)).ofuscada,
  );
  const sale = () => p.ev(`document.querySelectorAll('[name^=campo_]').length`),
    marca = (n) =>
      p.ev(
        `(async()=>{const b=document.querySelector('[role=combobox]');b.focus();b.value='${n}';b.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,200));b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()`,
      );
  const n0 = await sale();
  await marca('e2e-dos');
  await dormir(200);
  const n1 = await sale();
  await marca('e2e-uno');
  await dormir(200);
  comprueba('el campo solo sale con su etiqueta', [n0, n1, await sale()].join() === '0,0,1');
  await p.ev(`document.querySelector('[name^=campo_]').value='6'`);
  await p.foto('n33-resumen.png');
  // Seguir escribiendo y volver a finalizar conserva lo apuntado
  await p.boton('Seguir escribiendo');
  await dormir(600);
  comprueba('al reabrir con la meta cumplida, a la vista', !(await vista(w)).ofuscada);
  await ordena(w, 'abrir_resumen');
  await dormir(500);
  comprueba(
    'se conserva al reabrir',
    JSON.stringify((await ordena(w, 'consultar_ficha', { id: s })).campos) ===
      JSON.stringify([{ campo: c, valor: 6 }]),
  );
  await dormir(2000);
  await p.boton('Guardar y cerrar');
  await dormir(1200);
  let t = await campo();
  comprueba(
    'total por etiqueta',
    t.total === 6 && t.por_etiqueta[0].total === 6 && t.resto === 0,
    JSON.stringify(t.por_etiqueta),
  );
  await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(900);
  comprueba('el proyecto lo enseña', /Páginas\s*e2e-uno: 6/.test(await p.texto()));
  await p.foto('n33-proyecto.png');
  await ordena(w, 'borrar', { tipo: 'campo', id: c });
  const fuera = await campo();
  await ordena(w, 'recuperar', { tipo: 'campo', id: c });
  comprueba('el campo va a la papelera y vuelve', !fuera && (await campo()).total === 6);
  for (const [tipo, id] of [
    ['proyecto', pr],
    ['etiqueta', uno],
  ]) {
    await ordena(w, 'borrar', { tipo, id });
    await ordena(w, 'eliminar', { tipo, id });
  }
  if (actual) await ordena(w, 'elegir_proyecto', { id: actual });
  comprueba(
    'no quedan restos',
    foto() === antes &&
      ['campo', 'sesion_campo', 'campo_etiqueta'].every(
        (x) => bd('select count(*) n from ' + x)[0].n === 0,
      ),
  );
});
