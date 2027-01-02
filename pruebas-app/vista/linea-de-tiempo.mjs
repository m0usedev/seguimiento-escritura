// La línea de tiempo de una sesión y su reparto en barras: en el historial, con muchos ratos
// cortos, en oscuro y en la ventana más pequeña.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';

let mal = 0;
const ok = (nombre, bien, detalle = '') => {
  if (!bien) mal++;
  console.log(bien ? 'BIEN' : 'MAL ', nombre, detalle);
};
const HOY = '2027-01-02';

/** Abre el detalle de la primera sesión del historial. */
async function detalle(que, { ancho = 960, alto = 800, oscuro = false, bloques } = {}) {
  const v = await abrir({ ancho, alto, oscuro, simulado: simulado({ fecha: HOY, bloques }) });
  await dormir(500);
  await v.ev(`document.querySelector('[data-apartado=sesiones]').click()`);
  await dormir(500);
  await v.pulsar('Ver detalle');
  await dormir(700);
  await v.ev(`document.querySelector('app-reparto').scrollIntoView({block:'center'})`);
  await dormir(200);
  const sobra = await v.ev(
    `(()=>{const m=document.querySelector('main');return m.scrollWidth-m.clientWidth})()`,
  );
  ok(`${que}: nada se sale a lo ancho`, sobra <= 0, sobra);
  await v.foto(`linea-${que}`);
  return v;
}

async function normal() {
  const v = await detalle('claro');
  const ratos = await v.ev(
    `[...document.querySelectorAll('.linea > span')].map(s=>s.getBoundingClientRect().width)`,
  );
  ok('hay un trozo por rato', ratos.length === 8, ratos.length);
  ok('el ancho va con lo que dura', Math.abs(ratos[0] / ratos[1] - 4) < 0.2, ratos[0] / ratos[1]);
  const { x, y } = await v.ev(
    `(()=>{const r=document.querySelectorAll('.linea > span')[1].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`,
  );
  await v.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await dormir(300);
  const dicho = await v.ev(`document.querySelector('.horas').textContent.trim()`);
  ok('al pasar el ratón dice qué fue', /WhatsApp, en pausa · .* · 5:00/.test(dicho), dicho);
  await v.foto('linea-senalada');
  ok('sin errores', !v.errores.length, v.errores.join(' / '));
  await v.cerrar();
}

/** Seis horas saltando de un programa a otro: 400 ratos. */
async function muchos() {
  const fuera = ['WhatsApp', 'Chrome', '@bloqueo', 'Spotify', 'Correo', 'Explorador'];
  const bloques = Array.from({ length: 400 }, (_, i) =>
    i % 2 ? [fuera[(i >> 1) % 6], 0, 5 + (i % 7) * 3] : ['Obsidian', 1, 60 + (i % 5) * 20],
  );
  const v = await detalle('muchos', { bloques });
  // Aun con ratos de segundos, lo que se ve tiene que parecerse a lo que pasó.
  const [seVe, fue] = await v.ev(
    `(()=>{const s=[...document.querySelectorAll('.linea > span')],a=s.map(x=>x.getBoundingClientRect().width),t=s.map(x=>+x.style.flexGrow),de=l=>l.filter((_,i)=>i%2===0).reduce((p,q)=>p+q,0)/l.reduce((p,q)=>p+q,0);return[de(a),de(t)]})()`,
  );
  ok('con 400 ratos no engaña', Math.abs(seVe - fue) < 0.12, `${seVe} de ${fue}`);
  await v.cerrar();
}

const varias = async () => {
  await (await detalle('oscuro', { oscuro: true })).cerrar();
  await (await detalle('pequena', { ancho: 600, alto: 440 })).cerrar();
};

await Promise.all([normal(), muchos()]);
await varias();
console.log(mal ? `${mal} mal` : 'Todo bien');
process.exit(mal ? 1 : 0);
