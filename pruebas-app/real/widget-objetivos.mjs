// Widgets de objetivos: crearlos, apilarlos, arrastrarlos, quitarlos, empezar con la cuota, ofuscar, el resumen y volver a abrir.
import {
  bd,
  dormir,
  abrir,
  conectar,
  hoja,
  ordena,
  comprueba,
  limpia,
  PREF,
  ejecutar,
  matar,
  medir,
  proceso,
  pid,
  di,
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
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

await ejecutar(async () => {
  let w, p, sesion;
  /** Los widgets que se ven, de arriba abajo. */
  const todas = async () =>
    JSON.parse(await sitio.pedir('todas|' + pid())).sort((a, b) => a.x - b.x || a.y - b.y);
  const quitarLosDePrueba = async (c) => {
    for (const x of (await ordena(c, 'listar_widgets')).filter((x) => !x.de_sesion))
      await ordena(c, 'borrar_widget', { id: x.id });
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
    const deE2E = async () =>
      (await ordena(w, 'listar_objetivos')).filter((o) => /^E2E/.test(o.nombre));
    const novela = (await deE2E()).find((o) => o.nombre === 'E2E novela');
    const suelto = (await deE2E()).find((o) => o.nombre === 'E2E sin plazo');
    comprueba('la cuota de hoy es de 20', Math.round(novela.situacion.cuota?.cantidad) === 20, [
      novela.situacion.cuota,
    ]);

    // Dos, apilados con el de la sesión
    await ordena(w, 'elegir_lugar_widget', { id: 1, cuadro: 'arriba_izquierda', monitor: null });
    const uno = await ordena(w, 'crear_widget', { objetivos: [novela.id, suelto.id] });
    const dos = await ordena(w, 'crear_widget', { objetivos: [suelto.id] });
    let a = await conectar(uno);
    let b = await conectar(dos);
    await dormir(1500);
    const escala = await w.ev('devicePixelRatio');
    const apilados = (ventanas) =>
      ventanas.every(
        (v, i) =>
          v.x === ventanas[0].x &&
          (!i || Math.abs(v.y - ventanas[i - 1].y - ventanas[i - 1].alto - 12 * escala) <= 1),
      );
    const alPrincipio = await todas();
    comprueba(
      'los tres se apilan',
      alPrincipio.length === 3 && apilados(alPrincipio),
      JSON.stringify(alPrincipio),
    );
    const cabe = (c) =>
      c.ev(
        `(()=>{const l=document.querySelector('.lista');return [l.scrollHeight-l.clientHeight,innerHeight]})()`,
      );
    const [ca, cb] = [await cabe(a), await cabe(b)];
    comprueba('cada ventana mide lo que sus barras', ca[0] === 0 && cb[0] === 0 && ca[1] > cb[1], [
      ca,
      cb,
    ]);
    comprueba(
      'cada uno enseña los suyos',
      /E2E novela.*Hoy te quedan 20 palabras.*E2E sin plazo/.test(await a.texto()) &&
        !/novela/.test(await b.texto()),
      await a.texto(),
    );
    await a.foto('w40-dos.png');
    await b.foto('w40-uno.png');

    // Uno se arrastra: los demás siguen en su sitio
    await ordena(b, 'fijar_widget', { fijado: true });
    await dormir(300);
    const ultimo = alPrincipio[2];
    const r = await sitio.pedir(
      `desde|${pid()}|${ultimo.x + Math.round(60 * escala)}|${ultimo.y + Math.round(22 * escala)}|400|60`,
    );
    await dormir(500);
    const trasArrastrar = await todas();
    const movido = trasArrastrar.find((v) => Math.abs(v.x - ultimo.x - 400) < 8);
    comprueba(
      'se arrastra él solo',
      r === 'ok' && !!movido && igual(trasArrastrar.slice(0, 2), alPrincipio.slice(0, 2)),
      JSON.stringify([r, trasArrastrar]),
    );
    comprueba(
      'la chincheta es solo suya',
      igual(
        bd('select fijado from widget order by id').map((x) => x.fijado),
        [0, 0, 1],
      ),
    );
    await ordena(b, 'fijar_widget', { fijado: false });

    // La ✕ de uno, y ocultar y mostrar todos
    ordena(a, 'quitar_widget').catch(() => {});
    a.cerrar();
    await dormir(1200);
    comprueba(
      'la ✕ quita solo el suyo',
      igual(await ordena(w, 'consultar_widget'), ['widget', `widget-${dos}`]) &&
        (await todas()).length === 2,
    );
    await ordena(w, 'abrir_principal');
    p = await conectar(true);
    await dormir(1200);
    w.cerrar();
    b.cerrar();
    await p.boton('Ocultar widgets');
    await dormir(1200);
    comprueba('el botón los oculta todos', !(await ordena(p, 'consultar_widget')).length);
    await p.boton('Mostrar widgets');
    w = await conectar(false);
    a = await conectar(uno);
    b = await conectar(dos);
    await dormir(1800);
    const otraVez = await todas();
    comprueba(
      'y los muestra todos, el arrastrado donde se dejó',
      otraVez.length === 3 && !!otraVez.find((v) => v.x === movido?.x && v.y === movido?.y),
      JSON.stringify(otraVez),
    );

    // Abrir y elegir llevan a su sitio
    const pulsa = (c, nombre) =>
      c.ev(
        `(()=>{const b=document.querySelector('button[aria-label=${JSON.stringify(nombre)}]');if(!b||b.disabled)return b?'desactivado':'no está';b.click();return 'pulsado'})()`,
      );
    await pulsa(a, 'Abrir «E2E novela» en la aplicación');
    await dormir(900);
    comprueba(
      'abrir lleva a su tarjeta',
      (await p.ev(`document.activeElement.getAttribute('data-tarjeta')`)) === String(novela.id),
    );
    await p.foto('w40-tarjeta.png');

    // Empezar con la cuota
    await hoja.pedir('delante');
    const pulsado = await pulsa(a, 'Empezar «E2E novela» con lo que queda para hoy');
    await dormir(900);
    let s = await ordena(w, 'consultar_sesion');
    sesion = s.numero;
    comprueba('empieza una sesión', pulsado === 'pulsado' && s.situacion !== 'ninguna', [
      pulsado,
      s.situacion,
    ]);
    const meta = bd(`select * from sesion where id=${sesion}`)[0];
    comprueba('con 20 palabras de meta', meta.meta_palabras === 20, [
      meta.meta_palabras,
      meta.meta_minutos,
    ]);
    comprueba(
      'mientras, no se puede empezar otra',
      (await pulsa(a, 'Empezar «E2E novela» con lo que queda para hoy')) === 'desactivado',
    );
    await hoja.pedir('delante');
    await hoja.pedir('teclas|8|aa ');
    await dormir(11500);
    comprueba(
      'la barra avanza sola al escribir',
      /8 de 100 palabras.*Hoy te quedan 12 palabras/.test(await a.texto()),
      await a.texto(),
    );

    // Ofuscada: solo el objetivo en el que cuenta. En los dos cuenta, porque uno es de todo
    await ordena(w, 'ofuscar_sesion', { ofuscar: true });
    await dormir(400);
    comprueba(
      'ofuscada, tapa las barras y las cifras',
      (await a.ev(`document.querySelectorAll('.tapada').length`)) === 2 &&
        (await a.ev(`document.querySelectorAll('.datos.ofuscado').length`)) === 2,
    );
    await a.foto('w40-ofuscado.png');
    await ordena(w, 'ofuscar_sesion', { ofuscar: false });
    di('con tres widgets y sesión:', await medir('sesion', 15));

    // El resumen dice lo que falta
    await ordena(w, 'abrir_resumen');
    await dormir(4500);
    comprueba(
      'el resumen dice lo que falta hoy',
      /E2E novela: quedan 12 palabras para hoy/.test(await p.texto()),
      (await p.texto()).slice(0, 300),
    );
    await p.foto('w40-resumen.png');
    await ordena(w, 'cerrar_resumen', {
      cierre: { nota: '', etiquetas: [], total: null, campos: [] },
    });
    await p.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
    await dormir(900);
    await p.ev(`document.querySelector('app-widgets').scrollIntoView()`);
    await dormir(300);
    await p.foto('w40-ajustes.png');

    // Al volver a abrir, todos en su cuadro
    w.cerrar();
    a.cerrar();
    b.cerrar();
    p.cerrar();
    p = null;
    await matar();
    abrir();
    w = await conectar(false);
    await conectar(uno);
    await conectar(dos);
    await dormir(1800);
    const alVolver = await todas();
    comprueba(
      'al volver a abrir, cada uno en su cuadro',
      igual(alVolver, alPrincipio),
      JSON.stringify(alVolver),
    );
    // Sin sus objetivos, el widget lleva a elegirlos
    await ordena(w, 'cambiar_widget', { id: dos, objetivos: [] });
    b = await conectar(dos);
    await dormir(600);
    comprueba('sin objetivos, ofrece elegirlos', /Elegir objetivos/.test(await b.texto()));
    await b.foto('w40-vacio.png');
  } finally {
    if (w) {
      await limpia(w);
      if (sesion) {
        await ordena(w, 'borrar', { tipo: 'sesion', id: sesion });
        await ordena(w, 'eliminar', { tipo: 'sesion', id: sesion });
      }
      await quitarLosDePrueba(w);
      await dormir(900);
      comprueba(
        'al borrarlos queda solo el de la sesión',
        igual(await ordena(w, 'consultar_widget'), ['widget']),
      );
    }
    sitio.p.kill();
  }
});
