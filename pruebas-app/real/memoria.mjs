// Memoria y CPU en sesión, mirando cada vista del widget, los objetivos con el calendario tres logros a la vez y el panel. Con OFUSCAR=1, con los datos ofuscados.
// Con SOLO_PANEL=1 no mide el widget ni los logros.
import {
  dormir,
  conectar,
  hoja,
  di,
  ordena,
  medir,
  limpia,
  opciones,
  PREF,
  ejecutar,
  verVista,
  abrir,
} from './comun.mjs';
await ejecutar(async () => {
  abrir();
  const w = await conectar(false);
  await dormir(1500);
  const { hoja: h, proyecto } = await limpia(w);
  await ordena(w, 'guardar_preferencias', {
    preferencias: { ...PREF, volumen_widget: 2 },
  });
  await dormir(1500);
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', {
    proyecto,
    opciones: opciones([h], {
      meta_palabras: 150,
      ofuscar: !!process.env.OFUSCAR,
    }),
  });
  await dormir(400);
  const puestos = (await ordena(w, 'elementos_para_elegir'))
    .filter((uno) => uno.elegido)
    .map((uno) => uno.id);
  const sinCalendario = puestos.filter((id) => id !== null);
  await ordena(w, 'elegir_elementos_del_widget', { elementos: sinCalendario });
  const vistas = process.env.SOLO_PANEL ? [] : ['Sesión', 'Objetivos', 'Calendario', 'Logros'];
  for (const vista of vistas) {
    if (vista === 'Calendario') {
      await ordena(w, 'elegir_elementos_del_widget', {
        elementos: [...sinCalendario, null],
      });
    } else if (vista === 'Logros') {
      await ordena(w, 'guardar_preferencias', {
        preferencias: {
          ...PREF,
          volumen_widget: 2,
          palabras_por_hito: 10,
          segundos_logro: 30,
        },
      });
    } else await verVista(w, vista);
    await hoja.pedir('teclas|' + (process.env.OFUSCAR ? 50 : 70) + '|aa ');
    await dormir(4000);
    di(
      vista,
      process.env.OFUSCAR ? 'ofuscada' : 'normal',
      (await w.ev("document.getAnimations().filter(a=>a.playState==='running').length")) +
        ' animaciones',
      (await medir('sesion', 12)).slice(0, 160),
    );
  }
  await ordena(w, 'elegir_elementos_del_widget', { elementos: puestos });
  // Con la ventana principal en el panel: primero por meses y después con los años a la vista.
  await ordena(w, 'abrir_principal');
  const p = await conectar(true);
  await dormir(4000);
  const mide = async (que) =>
    di(
      que,
      (await p.ev('document.getAnimations().length')) + ' animaciones',
      await medir('principal', 12),
    );
  await mide('Panel');
  await p.ev(
    `[...document.querySelectorAll('app-calendario-panel button')].filter(b=>b.textContent.trim()==='Año').forEach(b=>b.click())`,
  );
  await dormir(3000);
  await mide('Panel, años');
  await p.ev(
    `[...document.querySelectorAll('app-calendario-panel button')].filter(b=>b.textContent.trim()==='Mes').forEach(b=>b.click())`,
  );
  // Las gráficas: ECharts no se carga hasta que están a la vista.
  await p.ev(`document.querySelector('app-graficas-panel').scrollIntoView()`);
  await dormir(4000);
  const dibujadas = await p.ev(`document.querySelectorAll('app-lienzo svg').length`);
  await mide(`Gráficas (${dibujadas} dibujadas)`);
  const id = (await ordena(w, 'consultar_sesion')).numero;
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  await ordena(w, 'borrar', { tipo: 'sesion', id });
  await ordena(w, 'eliminar', { tipo: 'sesion', id });
});
