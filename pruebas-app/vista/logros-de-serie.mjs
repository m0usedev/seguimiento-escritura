// Los logros de serie: la racha en los objetivos y en el resumen, los interruptores y sus tarjetas.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
const ok = (nombre, bien, detalle = '') => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, detalle);
};
const ir = (v, apartado) =>
  v.ev(`document.querySelector('[data-apartado=${apartado}]').click()`).then(() => dormir(900));
const seCorta = `[...document.querySelectorAll('.textos > *')].filter(t=>t.scrollWidth>t.clientWidth).map(t=>t.textContent)`;

async function principal(oscuro) {
  const v = await abrir({
    alto: 900,
    oscuro,
    simulado: simulado({ resumen: true }),
  });
  await ir(v, 'objetivos');
  const rachas = await v.ev(`document.querySelector('app-rachas').textContent`);
  ok('las rachas, con la mejor', /6 días.*mejor: 12 días.*9 días.*mejor: 21/s.test(rachas), rachas);
  await v.ev(`document.querySelector('app-rachas').scrollIntoView({block:'center'})`);
  await v.foto(`serie-objetivos-${oscuro ? 'oscuro' : 'claro'}`);

  await ir(v, 'ajustes');
  const interruptor = `document.querySelector('[name=logros_superarse]')`;
  await v.ev(`${interruptor}.scrollIntoView({block:'center'})`);
  await dormir(300);
  await v.foto(`serie-ajustes-${oscuro ? 'oscuro' : 'claro'}`);
  await v.ev(`${interruptor}.click()`);
  await dormir(300);
  const guardadas = await v.ev(
    `LLAMADAS.filter(l=>l[0]==='guardar_preferencias').at(-1)?.[1].preferencias`,
  );
  ok(
    'cada interruptor apaga solo su grupo',
    guardadas?.logros_superarse === false && guardadas.logros_rachas && guardadas.logros,
  );

  await v.ev(`poner({situacion:'resumen',numero:9})`);
  await dormir(900);
  await v.ev(`document.body.click()`);
  await dormir(300);
  const recuento = await v.ev(`document.querySelector('app-recuento .lineas').textContent`);
  ok('la racha, en el recuento', /escribiendo\s*9/.test(recuento), recuento.replace(/\s+/g, ' '));
  await v.foto(`serie-resumen-${oscuro ? 'oscuro' : 'claro'}`);
  ok('sin errores', !v.errores.length, v.errores.join(' / '));
  await v.cerrar();
}

/** Cada clase de tarjeta, con una cifra grande: ninguna línea se puede cortar. */
async function tarjetas() {
  const tipos = {
    racha_objetivos: 150,
    racha_escritura: 1000,
    semana_redonda: 12,
    concentracion: 90,
    buen_ritmo: 2412,
    record_dia: 12450,
    record_sesion: 12450,
    record_duracion: 245,
    dia_grande: 12450,
    semana_en_alza: 42450,
    cifra_redonda: 150000,
    de_vuelta: 21,
    remontada: 0,
  };
  const todas = Object.entries(tipos).map(([tipo, valor], i) => ({
    numero: i + 1,
    tipo,
    valor,
    momento: 0,
    sesion: 1,
    proyecto: 'Novela',
    objetivo:
      tipo === 'remontada'
        ? {
            id: 1,
            nombre: 'Acabar la novela',
            medida: 'total',
            nombre_campo: null,
          }
        : null,
    suena: false,
    sin_cifras: false,
  }));
  for (let i = 0; i < todas.length; i += 3) {
    const estas = JSON.stringify(todas.slice(i, i + 3));
    const nucleo = simulado({ pref: { segundos_logro: 30 } }).replace(
      'const O={',
      `let T=${estas};const O={recoger_logros:()=>T.splice(0),medir_logros:()=>null,cerrar_logros:()=>true,`,
    );
    const v = await abrir({
      ancho: 300,
      alto: 208,
      escala: 2,
      simulado: nucleo,
      url: '/index.html#logros',
    });
    await dormir(700);
    const cuantas = await v.ev(`document.querySelectorAll('.puesto').length`);
    const cortadas = await v.ev(seCorta);
    ok(`tarjetas ${i / 3 + 1}`, cuantas === Math.min(3, todas.length - i), cuantas);
    ok('ninguna se corta', !cortadas.length, cortadas.join(' / '));
    await v.foto(`serie-tarjetas-${i / 3 + 1}`);
    await v.cerrar();
  }
}

await Promise.all([principal(false), principal(true)]);
await tarjetas();
process.exit(mal ? 1 : 0);
