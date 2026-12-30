// Etiquetas por proyecto y tinta que fluye, en la aplicación real.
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
await ejecutar(async () => {
  const uniones = () =>
      JSON.stringify(
        ['proyecto', 'plantilla', 'sesion', 'campo'].map((t) =>
          bd(`select * from ${t}_etiqueta order by 1,2`),
        ),
      ),
    foto = () => JSON.stringify(bd('select id,proyecto_id,avance from v_sesion order by id'));
  const v0 = bd('pragma user_version')[0].user_version,
    antes = foto(),
    u0 = uniones();
  abrir();
  const w = await conectar(false);
  await dormir(1200);
  comprueba(
    'migra sin perder etiquetas puestas',
    bd('pragma user_version')[0].user_version === VERSION && foto() === antes && uniones() === u0,
    `desde la ${v0}, ${JSON.parse(antes).length} sesiones, uniones ${JSON.parse(u0).map((x) => x.length)}`,
  );
  comprueba('relaciones sanas', bd('pragma foreign_key_check').length === 0);
  const { hoja: h } = await limpia(w);
  await ordena(w, 'guardar_preferencias', { preferencias: PREF });
  const actual = (await ordena(w, 'consultar_sesion')).proyecto?.id;
  const ps = async () => await ordena(w, 'listar_proyectos');
  for (const x of (await ps()).filter((x) => /^E2E 34/.test(x.nombre))) {
    await ordena(w, 'borrar', { tipo: 'proyecto', id: x.id });
    await ordena(w, 'eliminar', { tipo: 'proyecto', id: x.id });
  }
  for (const n of ['E2E 34 A', 'E2E 34 B'])
    await ordena(w, 'crear_proyecto', {
      ficha: { nombre: n, color: '#ea580c', palabras_iniciales: 0, etiquetas: [] },
      plantillas: [],
    });
  const [A, B] = ['A', 'B'].map((x) => 'E2E 34 ' + x);
  const a = (await ps()).find((p) => p.nombre === A).id,
    b = (await ps()).find((p) => p.nombre === B).id;
  const enB = await ordena(w, 'crear_etiqueta', { nombre: 'e2e-1', proyecto: b });
  await ordena(w, 'elegir_proyecto', { id: a });
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(900);
  // Crear desde el campo, solo para A
  await p.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(700);
  await p.ev(
    `(()=>{const li=[...document.querySelectorAll('app-proyectos li')].find(l=>l.textContent.includes('${A}'));[...li.querySelectorAll('button')].find(b=>b.textContent.trim()==='Campos').click()})()`,
  );
  await dormir(400);
  const teclea = (n, t = 'Enter') =>
    p.ev(
      `(async()=>{const b=document.querySelector('[role=combobox]');b.focus();b.value='${n}';b.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,200));const o=[...document.querySelectorAll('[role=option]')].map(x=>x.textContent.trim()).join('|');b.dispatchEvent(new KeyboardEvent('keydown',{key:'${t}',bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,500));return o})()`,
    );
  const ofrece = await teclea('e2e-1');
  comprueba(
    'la de otro proyecto no sale y se ofrece crear la propia',
    ofrece === 'Solo para este proyecto|Para todos los proyectos',
    ofrece,
  );
  const suya = (await ordena(w, 'listar_etiquetas')).find(
    (e) => e.nombre === 'e2e-1' && e.proyecto_id === a,
  );
  comprueba('se crea solo para A', !!suya && suya.id !== enB);
  await p.foto('n34-campo.png');
  await p.ev(
    `(()=>{const i=document.querySelector('app-campos-propios [name=nombre]');i.value='Páginas'})()`,
  );
  await p.boton('Añadir campo');
  await dormir(500);
  const campo = (await ordena(w, 'listar_campos')).find((c) => c.proyecto_id === a);
  comprueba('el campo la lleva', campo?.etiquetas.join() === String(suya.id));
  const no = await ordena(w, 'crear_etiqueta', { nombre: 'e2e-1', proyecto: null });
  comprueba(
    'una general no puede llamarse igual',
    /^FALLO Ya hay una etiqueta en «E2E 34/.test(no),
    no,
  );
  // Sesión ofuscada: la tinta fluye al contar y para en pausa
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', {
    proyecto: a,
    opciones: opciones([h], { ofuscar: true, etiquetas: [suya.id, enB] }),
  });
  await dormir(500);
  const s = (await ordena(w, 'consultar_sesion')).numero;
  comprueba(
    'la sesión no guarda la de B',
    JSON.stringify(bd('select etiqueta_id e from sesion_etiqueta where sesion_id=' + s)) ===
      JSON.stringify([{ e: suya.id }]),
  );
  await hoja.pedir('teclas|3|aa ');
  await dormir(900);
  const q = await w.ev(
    `getComputedStyle(document.querySelector('.cifras.ofuscado')).filter+' '+document.getAnimations().filter(x=>x.effect.getTiming().iterations===Infinity).length`,
  );
  comprueba('desenfoque quieto, nada en bucle', q === 'blur(8px) 0', q);
  await w.foto('n34-quieto.png');
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: {
      nota: '',
      etiquetas: [suya.id],
      total: null,
      campos: [{ campo: campo.id, valor: 4 }],
    },
  });
  await dormir(500);
  // Cambiarla de proyecto y moverla de sitio
  const m = await ordena(w, 'editar_sesion', {
    id: s,
    proyecto: b,
    cierre: { nota: '', etiquetas: [suya.id], total: null, campos: [] },
  });
  comprueba(
    'al pasar a B la pierde',
    bd('select count(*) n from sesion_etiqueta where sesion_id=' + s)[0].n === 0,
    m,
  );
  const gen = await ordena(w, 'crear_etiqueta', { nombre: 'e2e-general', proyecto: null });
  await ordena(w, 'editar_sesion', {
    id: s,
    proyecto: b,
    cierre: { nota: '', etiquetas: [gen], total: null, campos: [] },
  });
  const f = await ordena(w, 'editar_etiqueta', { id: gen, nombre: 'e2e-general', proyecto: a });
  comprueba(
    'no se mueve si se usa fuera, y dice dónde',
    f ===
      'FALLO No puede ser solo de ese proyecto, porque también está en: sesiones de «E2E 34 B».',
    f,
  );
  comprueba(
    'sí al proyecto donde se usa',
    (await ordena(w, 'editar_etiqueta', { id: gen, nombre: 'e2e-general', proyecto: b })) ===
      'hecho',
  );
  // Papelera
  await ordena(w, 'borrar', { tipo: 'proyecto', id: a });
  const sin = (await ordena(w, 'listar_etiquetas')).some((e) => e.id === suya.id);
  await ordena(w, 'recuperar', { tipo: 'proyecto', id: a });
  comprueba(
    'va y vuelve con su proyecto',
    !sin && (await ordena(w, 'listar_etiquetas')).some((e) => e.id === suya.id),
  );
  await ordena(w, 'borrar', { tipo: 'sesion', id: s });
  await ordena(w, 'eliminar', { tipo: 'sesion', id: s });
  for (const id of [a, b]) {
    await ordena(w, 'borrar', { tipo: 'proyecto', id });
    await ordena(w, 'eliminar', { tipo: 'proyecto', id });
  }
  if (actual) await ordena(w, 'elegir_proyecto', { id: actual });
  comprueba(
    'no quedan restos',
    foto() === antes &&
      uniones() === u0 &&
      bd("select count(*) n from etiqueta where nombre like 'e2e-%'")[0].n === 0,
  );
});
