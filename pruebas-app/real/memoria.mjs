// Memoria y CPU en sesión, mirando cada vista del widget y los objetivos con el calendario. Con OFUSCAR=1, con los datos ofuscados.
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
  await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, volumen_widget: 2 } });
  await dormir(1500);
  await hoja.pedir('delante');
  await ordena(w, 'iniciar_a_mano', {
    proyecto,
    opciones: opciones([h], { meta_palabras: 150, ofuscar: !!process.env.OFUSCAR }),
  });
  await dormir(400);
  const puestos = (await ordena(w, 'elementos_para_elegir'))
    .filter((uno) => uno.elegido)
    .map((uno) => uno.id);
  const sinCalendario = puestos.filter((id) => id !== null);
  await ordena(w, 'elegir_elementos_del_widget', { elementos: sinCalendario });
  for (const vista of ['Sesión', 'Objetivos', 'Calendario']) {
    if (vista === 'Calendario') {
      await ordena(w, 'elegir_elementos_del_widget', { elementos: [...sinCalendario, null] });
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
  const id = (await ordena(w, 'consultar_sesion')).numero;
  await ordena(w, 'abrir_resumen');
  await ordena(w, 'cerrar_resumen', {
    cierre: { nota: '', etiquetas: [], total: null, campos: [] },
  });
  await ordena(w, 'borrar', { tipo: 'sesion', id });
  await ordena(w, 'eliminar', { tipo: 'sesion', id });
});
