// La pizarra del widget: ponerle cosas, moverlas, el ancho, el calendario, arrastrarlo, el candado, empezar con la cuota, ofuscar, el resumen y volver a abrir.
import {
  bd,
  fuera,
  dormir,
  abrir,
  conectar,
  hoja,
  ordena,
  comprueba,
  limpia,
  verVista,
  conObjetivos,
  PREF,
  ejecutar,
  matar,
  proceso,
  pid,
  aqui,
} from './comun.mjs';
import path from 'node:path';

const sitio = proceso(path.join(aqui, 'monitores.exe'), []);
await sitio.lista();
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
  meta: 100,
  periodo: 'unico',
  desde: dia(0),
  plazos: [],
  semana: Array(7).fill(true),
  minutos_sesion: 30,
  ritmo_a_mano: null,
  formato: 'ambos',
  ...x,
});

await ejecutar(async () => {
  let w, p, sesion, antes;
  const donde = async () => JSON.parse(await sitio.pedir('donde|' + pid()));
  /** Lo que se ve, según la pestaña elegida. */
  const vista = (c) =>
    c.ev(
      `document.querySelector('app-panel-objetivo')?'Objetivos':document.querySelector('app-vista-sesion')?'Sesión':''`,
    );
  const ponPizarra = (pizarra) => ordena(w, 'guardar_pizarra', { pizarra });
  /** Los objetivos puestos en el widget, en orden. */
  const puestos = () =>
    bd(
      `select p.objetivo_id from widget_panel p join widget_grupo g on g.id=p.grupo_id where p.tipo='objetivo' order by g.columna, g.orden, p.orden`,
    ).map((x) => x.objetivo_id);
  const sesionAhora = () => ordena(w, 'consultar_sesion');
  const pulsa = (nombre) =>
    w.ev(
      `(()=>{const b=document.querySelector('button[aria-label=${JSON.stringify(nombre)}]');if(!b||b.disabled)return b?'desactivado':'no está';b.click();return 'pulsado'})()`,
    );
  /** Arrastra el widget desde el centro de una de sus piezas. */
  const arrastra = async (selector, x, y) => {
    const a = await donde();
    const punto = await w.ev(
      `(r=>[(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio].map(Math.round).join('|'))(document.querySelector('${selector}').getBoundingClientRect())`,
    );
    const r = await sitio.pedir(`arrastra|${pid()}|${punto}|${x}|${y}`);
    await dormir(500);
    const b = await donde();
    return [r, b.x - a.x, b.y - a.y];
  };
  const seMueve = ([r, x, y]) => r === 'ok' && Math.abs(x - 150) < 8 && Math.abs(y - 90) < 8;
  const cabe = () =>
    w.ev(
      `(()=>{const c=document.querySelector('.cuerpo');return c.scrollHeight<=c.clientHeight})()`,
    );
  const quitarLosDePrueba = async (c) => {
    for (const o of (await ordena(c, 'listar_objetivos')).filter((o) => /^E2E/.test(o.nombre))) {
      await ordena(c, 'borrar', { tipo: 'objetivo', id: o.id });
      await ordena(c, 'eliminar', { tipo: 'objetivo', id: o.id });
    }
  };
  try {
    abrir();
    w = await conectar(false);
    await dormir(1200);
    const { proyecto } = await limpia(w);
    await quitarLosDePrueba(w);
    antes = await ordena(w, 'consultar_pizarra');
    await ordena(w, 'guardar_preferencias', { preferencias: PREF });
    await ordena(w, 'elegir_proyecto', { id: proyecto });
    const h = (await ordena(w, 'listar_aplicaciones')).find((a) =>
      /^hoja\.exe$/i.test(a.ejecutable),
    );

    // 100 palabras en 5 días: 20 para hoy
    await ordena(w, 'guardar_objetivo', {
      id: null,
      ficha: ficha({
        nombre: 'E2E novela',
        proyecto,
        aplicacion: h.id,
        plazos: [{ tipo: 'fecha', valor: dia(4) }],
      }),
    });
    await ordena(w, 'guardar_objetivo', { id: null, ficha: ficha({ nombre: 'E2E sin plazo' }) });
    const deE2E = (await ordena(w, 'listar_objetivos')).filter((o) => /^E2E/.test(o.nombre));
    const novela = deE2E.find((o) => o.nombre === 'E2E novela');
    const suelto = deE2E.find((o) => o.nombre === 'E2E sin plazo');
    comprueba('la cuota de hoy es de 20', Math.round(novela.situacion.cuota?.cantidad) === 20, [
      novela.situacion.cuota,
    ]);

    // Poner y mover con el lápiz
    await ordena(w, 'elegir_lugar_widget', { cuadro: 'abajo_derecha', monitor: null });
    await ponPizarra(conObjetivos([]));
    await verVista(w, 'Objetivos');
    comprueba('uno nuevo no aparece solo', !/E2E/.test(await w.texto()));
    await dormir(300);
    const vacio = await donde();
    await w.foto('w40-vacio.png');
    comprueba('en blanco, el lápiz la edita', (await pulsa('Editar el widget')) === 'pulsado');
    await dormir(500);
    for (const nombre of ['E2E novela', 'E2E sin plazo']) {
      await w.boton('+ ' + nombre);
      await dormir(700);
    }
    comprueba(
      'se guardan al ponerlos',
      puestos().join() === [novela.id, suelto.id].join(),
      puestos(),
    );
    const flecha = (key) =>
      w.ev(
        `void document.querySelector('[aria-label="Mover «E2E novela»"]').dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`,
      );
    await flecha('ArrowDown');
    await dormir(700);
    comprueba('y al moverlos', puestos().join() === [suelto.id, novela.id].join(), puestos());
    await flecha('ArrowRight');
    await dormir(900);
    const dosColumnas = await donde();
    comprueba(
      'al ponerlo al lado, el widget crece sin separarse de su esquina',
      dosColumnas.ancho > vacio.ancho * 1.4 &&
        Math.abs(dosColumnas.x + dosColumnas.ancho - vacio.x - vacio.ancho) <= 2,
      JSON.stringify([vacio, dosColumnas]),
    );
    await w.foto('w40-elegir.png');
    await ponPizarra(conObjetivos([novela.id, suelto.id]));
    await pulsa('Editar el widget');
    await dormir(700);
    comprueba(
      'enseña los suyos en ese orden',
      /E2E novela.*Hoy te quedan 20 palabras.*E2E sin plazo/.test(await w.texto()),
      await w.texto(),
    );
    await w.foto('w40-objetivos.png');
    const dos = await donde();
    comprueba(
      'la ventana crece con ellos sin separarse de su esquina',
      dos.alto > vacio.alto &&
        Math.abs(dos.y + dos.alto - vacio.y - vacio.alto) <= 2 &&
        (await cabe()),
      JSON.stringify([vacio, dos]),
    );

    // El calendario, entre las dos barras
    await ponPizarra(conObjetivos([novela.id, null, suelto.id]));
    await dormir(1000);
    const piezas = await w.ev(
      `[...document.querySelectorAll('.pieza > *')].map((x) => x.localName).join()`,
    );
    comprueba(
      'el calendario sale en su puesto',
      piezas === 'app-panel-objetivo,app-calendario-pequeno,app-panel-objetivo',
      piezas,
    );
    const marcaDe = (fecha) =>
      w.ev(`document.querySelector('[data-dia="${fecha}"]')?.dataset.marca ?? null`);
    comprueba('hoy lleva lo que toca', (await marcaDe(dia(0))) === 'toca', await marcaDe(dia(0)));
    const conMes = await donde();
    await w.ev(`void document.querySelector('.dia[aria-current]').click()`);
    await dormir(700);
    const detalle = await w.ev(`document.querySelector('.detalle')?.textContent ?? ''`);
    comprueba('el detalle dice lo de hoy', /E2E novela.*20 palabras/.test(detalle), detalle);
    const conDetalle = await donde();
    comprueba(
      'la ventana crece con él sin separarse de su esquina',
      conMes.alto > dos.alto &&
        conDetalle.alto > conMes.alto &&
        Math.abs(conDetalle.y + conDetalle.alto - vacio.y - vacio.alto) <= 2,
      JSON.stringify([dos, conMes, conDetalle]),
    );
    await w.foto('w41-calendario.png');
    await ordena(w, 'marcar_libres', {
      objetivo: novela.id,
      desde: dia(0),
      hasta: dia(0),
      libre: true,
    });
    await dormir(700);
    comprueba(
      'se entera de un día libre',
      (await marcaDe(dia(0))) !== 'toca',
      await marcaDe(dia(0)),
    );
    await ordena(w, 'marcar_libres', {
      objetivo: novela.id,
      desde: dia(0),
      hasta: dia(0),
      libre: false,
    });
    await ponPizarra(conObjetivos([novela.id, suelto.id]));
    await dormir(700);

    // Arrastrar desde una barra, y el candado
    await ordena(w, 'elegir_lugar_widget', { cuadro: 'centro', monitor: null });
    await ordena(w, 'fijar_widget', { fijado: true });
    await dormir(400);
    let m = await arrastra('app-barra-objetivo', 150, 90);
    comprueba('se arrastra desde una barra', seMueve(m), m);
    await ordena(w, 'guardar_preferencias', { preferencias: { ...PREF, bloquear_widget: true } });
    await dormir(400);
    m = await arrastra('app-barra-objetivo', 150, 90);
    comprueba('bloqueado no se mueve', m[1] === 0 && m[2] === 0, m);
    await w.foto('w40-bloqueado.png');
    await w.ev(`document.querySelector('.candado').click()`);
    await dormir(500);
    m = await arrastra('app-barra-objetivo', 150, 90);
    comprueba(
      'el candado lo desbloquea y sigue ahí',
      seMueve(m) &&
        (await w.ev(`document.querySelector('.candado').getAttribute('aria-pressed')`)) === 'false',
      m,
    );
    await ordena(w, 'fijar_widget', { fijado: false });
    await ordena(w, 'elegir_lugar_widget', { cuadro: 'arriba_izquierda', monitor: null });

    // Abrir lleva a la tarjeta, también sin haber abierto antes la ventana
    await pulsa('Abrir «E2E novela» en la aplicación');
    p = await conectar(true);
    await dormir(3000);
    const llegada = await p.ev(
      `(()=>{const t=document.activeElement,m=document.querySelector('main'),a=t.getBoundingClientRect(),b=m.getBoundingClientRect();return [t.getAttribute('data-tarjeta'),Math.round(a.top-b.top),Math.round(m.scrollHeight-m.clientHeight-m.scrollTop)]})()`,
    );
    // Arriba del todo o, si es de las últimas, con la página bajada hasta el final
    comprueba(
      'con la aplicación cerrada, abrir lleva a su tarjeta',
      llegada[0] === String(novela.id) && (Math.abs(llegada[1] - 16) <= 2 || llegada[2] <= 1),
      llegada,
    );

    // Qué datos suyos enseña: se pide desde el widget y se elige en la aplicación
    await pulsa('Editar el widget');
    await dormir(500);
    await pulsa('Elegir qué datos de «E2E novela» se ven');
    await dormir(2500);
    await p.ev(
      `void document.querySelector('[data-tarjeta="${novela.id}"] [data-dato=tiempo] input')?.click()`,
    );
    await dormir(800);
    const datos = bd(
      `select dato from objetivo_dato_widget where objetivo_id=${novela.id} order by orden`,
    ).map((x) => x.dato);
    comprueba(
      'el lápiz abre sus datos en la aplicación, y marcar uno lo guarda',
      datos.join() === 'progreso,hoy,tiempo',
      datos,
    );
    await p.foto('w41-datos.png');
    await pulsa('Editar el widget');
    await dormir(700);
    comprueba('y el widget lo enseña', /Quedan 4 días/.test(await w.texto()), await w.texto());

    // Un día del calendario, con la ventana ya abierta. Recién abierta, en vista/ir-al-objetivo.mjs
    await ponPizarra(conObjetivos([novela.id, null, suelto.id]));
    await dormir(900);
    await w.ev(`void document.querySelector('.dia[aria-current]').click()`);
    await dormir(500);
    const elegido = `[document.activeElement.dataset.dia,document.activeElement.getAttribute('aria-pressed')].join()`;
    await w.ev(`void document.querySelector('.detalle .icono').click()`);
    await dormir(1800);
    const enDia = await p.ev(elegido);
    comprueba('abrir un día lo elige en la aplicación', enDia === dia(0) + ',true', enDia);
    await p.foto('p41-dia.png');
    await ponPizarra(conObjetivos([novela.id, suelto.id]));
    await dormir(700);

    // Empezar con la cuota
    await hoja.pedir('delante');
    const pulsado = await pulsa('Empezar «E2E novela» con lo que queda para hoy');
    await dormir(900);
    let s = await sesionAhora();
    sesion = s.numero;
    comprueba(
      'empieza una sesión y pasa a su vista',
      pulsado === 'pulsado' && s.situacion !== 'ninguna' && (await vista(w)) === 'Sesión',
      [pulsado, s.situacion, await vista(w)],
    );
    const meta = bd(`select * from sesion where id=${sesion}`)[0];
    comprueba('con 20 palabras de meta', meta.meta_palabras === 20, meta.meta_palabras);
    await hoja.pedir('delante');
    await dormir(400);
    await verVista(w, 'Objetivos');
    s = await sesionAhora();
    comprueba('cambiar de vista no la pausa', s.contando && (await vista(w)) === 'Objetivos', [
      s.situacion,
    ]);
    comprueba(
      'mientras, no se puede empezar otra',
      (await pulsa('Empezar «E2E sin plazo» con lo que queda para hoy')) === 'desactivado',
    );
    await hoja.pedir('teclas|8|aa ');
    await dormir(11500);
    comprueba(
      'la barra avanza sola al escribir',
      /8 de 100 palabras.*Hoy te quedan 12 palabras/.test(await w.texto()),
      await w.texto(),
    );
    comprueba(
      'un punto en su pestaña dice que la sesión cuenta',
      await w.ev(`!!document.querySelector('.punto-sesion.contando')`),
    );
    await w.foto('w40-con-sesion.png');
    await ordena(w, 'ofuscar_sesion', { ofuscar: true });
    await dormir(400);
    comprueba(
      'ofuscada, tapa el tiempo y deja los objetivos',
      (await w.ev(`['.datos','.ofuscado'].map(x=>document.querySelectorAll(x).length).join()`)) ===
        '2,0',
    );
    await w.foto('w40-ofuscado.png');
    await ordena(w, 'ofuscar_sesion', { ofuscar: false });

    // Estar en otra ventana más que el margen la pausa, mires la vista que mires
    await verVista(w, 'Objetivos');
    await fuera.pedir('delante');
    await dormir(1000);
    for (let i = 0; i < 40 && (await sesionAhora()).situacion === 'activa'; i++) await dormir(1000);
    s = await sesionAhora();
    comprueba(
      'pasado el margen se pausa, sin cambiar de vista',
      s.situacion === 'en_pausa' && (await vista(w)) === 'Objetivos',
      [s.situacion, s.pausa],
    );

    // El resumen dice lo que falta, y al cerrarlo vuelve a los objetivos
    await verVista(w);
    await ordena(w, 'abrir_resumen');
    await dormir(4500);
    comprueba(
      'el resumen dice lo que falta hoy',
      /E2E novela: quedan 12 palabras para hoy/.test(await p.texto()),
      (await p.texto()).slice(0, 300),
    );
    await ordena(w, 'cerrar_resumen', {
      cierre: { nota: '', etiquetas: [], total: null, campos: [] },
    });
    await dormir(700);
    comprueba('al cerrarlo vuelve a los objetivos', (await vista(w)) === 'Objetivos');
    await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
    await dormir(900);
    await p.ev(`document.querySelector('app-ajustes-widget').scrollIntoView()`);
    await dormir(300);
    await p.foto('w40-ajustes.png');

    // Al volver a abrir
    const alPrincipio = await donde();
    w.cerrar();
    p.cerrar();
    await matar();
    abrir();
    w = await conectar(false);
    await dormir(1800);
    const alVolver = await donde();
    comprueba(
      'al volver a abrir, los objetivos y en el mismo cuadro',
      JSON.stringify(alVolver) === JSON.stringify(alPrincipio) && (await vista(w)) === 'Objetivos',
      JSON.stringify([alPrincipio, alVolver]),
    );
  } finally {
    if (w) {
      await limpia(w);
      if (sesion) {
        await ordena(w, 'borrar', { tipo: 'sesion', id: sesion });
        await ordena(w, 'eliminar', { tipo: 'sesion', id: sesion });
      }
      await quitarLosDePrueba(w);
      if (antes) await ponPizarra(antes);
    }
    sitio.p.kill();
  }
});
