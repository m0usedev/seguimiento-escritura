// Comprueba el movimiento, el deshacer, el teclado, los tamaños y el contraste.
import { abrir, dormir } from './nav.mjs';
import { simulado } from './simulado.mjs';
let mal = 0;
const ok = (t, b, x = '') => {
  if (!b) mal++;
  console.log(b ? 'bien' : 'MAL ', t, x);
};
const raf = `(function f(){requestAnimationFrame(f)})()`;
const visible = `(b=>b.checkVisibility())`;
const clic = (t) =>
  `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)}&&b.checkVisibility()).click()`;
const contraste = `(()=>{const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});const rgb=(s)=>{c.clearRect(0,0,1,1);c.fillStyle=s;c.fillRect(0,0,1,1);const d=c.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255]};
const lum=([r,g,b])=>[r,g,b].map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
const fondo=e=>{const capas=[];for(let x=e;x;x=x.parentElement){const l=x.querySelector(':scope > .luz');const b=rgb(getComputedStyle(x).backgroundColor);if(e.matches('[aria-current],[data-state=active]')&&l&&x!==e){capas.push(rgb(getComputedStyle(l).backgroundColor));break}capas.push(b);if(b[3]===1)break}return capas.reverse().reduce((a,b)=>a.map((v,i)=>i<3?b[i]*b[3]+v*(1-b[3]):1))};
const r=[];const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(w.nextNode()){const e=w.currentNode.parentElement;if(!w.currentNode.data.trim()||!e.checkVisibility()||e.closest('.lector,script,style,:disabled'))continue;const a=lum(rgb(getComputedStyle(e).color)),b=lum(fondo(e));const k=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);r.push([+k.toFixed(2),w.currentNode.data.trim().slice(0,30)])}
return r.sort((a,b)=>a[0]-b[0]).slice(0,2)})()`;
const pequenos = `[...document.querySelectorAll('button,select,summary,a,input:not([type=checkbox],label.casilla input),input[role=switch],label.casilla')].filter(e=>e.checkVisibility()&&!e.matches('select > button')).map(e=>[e.getBoundingClientRect(),e]).filter(([r])=>r.height<31.5&&r.height>0).map(([r,e])=>e.tagName+' '+(e.textContent.trim()||e.name)+' '+r.width.toFixed()+'x'+r.height.toFixed())`;
async function movimiento() {
  const v = await abrir({ simulado: simulado() });
  await v.ev(raf);
  await v.ev(`document.querySelector('[data-apartado=sesiones]').click()`);
  await dormir(500);
  await v.ev(clic('Plantillas'));
  await dormir(700);
  const antes = await v.ev(`document.querySelectorAll('app-plantillas li').length`);
  await v.ev(
    `{const o=[...document.querySelectorAll('app-plantillas button')].find(b=>b.textContent.trim()==='Borrar');o.click()}`,
  );
  await dormir(80);
  ok(
    'lo borrado sale por un lado',
    await v.ev(`!!document.querySelector('app-plantillas li.sale')`),
  );
  ok(
    'el resto se desliza',
    await v.ev(
      `[...document.querySelectorAll('app-plantillas li:not(.sale)')].some(l=>l.getAnimations().length)`,
    ),
  );
  await dormir(600);
  ok(
    'queda una menos',
    (await v.ev(`document.querySelectorAll('app-plantillas li').length`)) === antes - 1,
  );
  await v.foto('m-deshacer');
  await v.ev(clic('Deshacer'));
  await dormir(600);
  ok(
    'deshacer la devuelve',
    (await v.ev(`document.querySelectorAll('app-plantillas li').length`)) === antes &&
      (await v.ev(`LLAMADAS.some(l=>l[0]==='recuperar')`)),
  );
  await v.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(700);
  await v.ev(
    `{const o=[...document.querySelectorAll('app-proyectos button')].find(b=>b.textContent.trim()==='Borrar');o.click()}`,
  );
  await dormir(500);
  await v.ev(`document.querySelector('[data-apartado=papelera]').click()`);
  await dormir(900);
  ok(
    'el proyecto está en la papelera',
    /12 sesiones/.test(await v.ev(`document.querySelector('app-papelera').textContent`)),
  );
  await v.foto('m-papelera');
  await v.ev(clic('Recuperar'));
  await dormir(700);
  ok('y se recupera', await v.ev(`!document.querySelector('app-papelera li')`));
  await v.foto('m-papelera-vacia');
  await v.ev(`document.querySelector('[data-apartado=sesiones]').click()`);
  await dormir(300);
  await v.ev(`document.querySelector('[data-apartado=sesiones]').focus()`);
  await v.tecla('ArrowDown', 'ArrowDown', 40);
  await dormir(60);
  ok('el apartado viejo se va', await v.ev(`!!document.querySelector('app-sesiones.se-va')`));
  await dormir(500);
  ok(
    'flecha abajo pasa a Proyectos y lleva el foco',
    (await v.ev(`document.activeElement.dataset.apartado`)) === 'proyectos' &&
      (await v.ev(
        `!!document.querySelector('app-proyectos')&&!document.querySelector('app-sesiones')`,
      )),
  );
  await v.ev(`fin()`);
  await dormir(500);
  ok('el resumen abre Sesiones', await v.ev(`!!document.querySelector('app-recuento')`));
  await v.ev(`document.querySelector('[name=nota]').focus()`);
  await v.tecla('Escape', 'Escape', 27);
  await dormir(60);
  ok(
    'Escape completa el recuento',
    (await v.ev(`document.querySelectorAll('.linea.visible').length`)) === 5,
  );
  await dormir(400);
  await v.foto('m-recuento');
  await v.ev(clic('Guardar y cerrar'));
  await dormir(250);
  ok('la cifra vuela', await v.ev(`!!document.querySelector('.vuela')`));
  await v.foto('m-vuelo');
  await dormir(900);
  ok(
    'no queda nada en el aire ni animándose',
    await v.ev(`!document.querySelector('.vuela')&&document.getAnimations().length===0`),
    await v.ev(
      `document.getAnimations().map(a=>(a.animationName||a.transitionProperty||'')+' '+a.effect.target.className).join()`,
    ),
  );
  ok('sin errores', !v.errores.length, v.errores);
  await v.cerrar();
}
async function teclado() {
  const v = await abrir({ ancho: 600, alto: 440, simulado: simulado() });
  await v.ev(raf);
  const orden = [];
  for (let i = 0; i < 14; i++) {
    await v.tecla('Tab', 'Tab', 9);
    orden.push(
      await v.ev(
        `(e=>{const s=getComputedStyle(e);return (e.textContent.trim().slice(0,18)||e.getAttribute('aria-label')||e.tagName)+(s.outlineStyle==='solid'&&s.outlineWidth!=='0px'?'':' SIN FOCO')})(document.activeElement)`,
      ),
    );
  }
  ok(
    'con Tab se llega a todo y el foco se ve',
    !orden.some((o) => o.includes('SIN FOCO')),
    orden.join(' | '),
  );
  await v.ev(
    `(async()=>{document.querySelector('[data-apartado=ajustes]').click();await new Promise(r=>setTimeout(r,500));document.querySelector('app-confirmar button').focus()})()`,
  );
  await v.tecla('Enter', 'Enter', 13, '\r');
  await dormir(400);
  ok(
    'el diálogo toma el foco',
    await v.ev(`!!document.activeElement.closest('hlm-alert-dialog-content')`),
  );
  await v.tecla('Escape', 'Escape', 27);
  await dormir(400);
  ok(
    'Escape lo cierra y devuelve el foco',
    await v.ev(
      `!document.querySelector('hlm-alert-dialog-content')&&!!document.activeElement.closest('app-confirmar')`,
    ),
  );
  await v.cerrar();
}
async function medidas(oscuro, escala) {
  const v = await abrir({
    ancho: 600,
    alto: 440,
    escala,
    oscuro,
    simulado: simulado({ quieto: true }),
  });
  await v.ev(raf);
  const n = (oscuro ? 'oscuro' : 'claro') + ' ' + escala * 100 + ' %';
  const mira = async (s) => {
    await dormir(350);
    const c = await v.ev(contraste),
      p = await v.ev(pequenos),
      d = await v.ev(
        `document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth`,
      );
    ok(`${n}, ${s}`, c[0][0] >= 4.5 && !p.length && d <= 0, JSON.stringify({ c, p, d }));
  };
  await mira('panel');
  await v.ev(`document.querySelector('[data-apartado=sesiones]').click()`);
  await dormir(300);
  await mira('historial');
  await v.ev(clic('Plantillas'));
  await mira('plantillas');
  await v.ev(clic('Nueva plantilla'));
  await mira('nueva plantilla');
  await v.ev(`document.querySelector('[data-apartado=proyectos]').click()`);
  await dormir(200);
  await v.ev(`document.querySelectorAll('details').forEach(d=>d.open=true)`);
  await mira('proyectos');
  await v.ev(clic('Añadir a mano'));
  await mira('a mano');
  await v.ev(`document.querySelector('[data-apartado=objetivos]').click()`);
  await dormir(200);
  await mira('objetivos');
  await v.ev(`[...document.querySelectorAll('.lado .dia')].at(-3).click()`);
  await mira('detalle de un día');
  await v.ev(clic('Ocultar calendario'));
  await mira('sin calendario');
  await v.ev(clic('Mostrar calendario'));
  await v.ev(clic('Nuevo objetivo'));
  await v.ev(
    `(()=>{const p=document.querySelector('[name=periodo]');p.value='unico';p.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await v.ev(`document.querySelector('[name=con_fecha]').click()`);
  await dormir(100);
  await v.ev(`document.querySelector('fieldset app-info button').focus()`);
  await mira('explicación');
  await v.ev(`document.querySelector('fieldset app-campo-fecha button').click()`);
  await mira('elegir fecha');
  await v.ev(`document.querySelector('fieldset app-campo-fecha .globo').hidePopover()`);
  await v.ev(clic('Cancelar'));
  await v.ev(clic('Ver plan'));
  await mira('plan');
  await v.ev(
    `[...document.querySelectorAll('app-objetivos button')].filter(b=>b.textContent.trim()==='Ver plan')[0].click()`,
  );
  await mira('plan diario');
  await v.ev(clic('Calendario'));
  await mira('calendario');
  await v.ev(clic('Editar'));
  await v.ev(`document.querySelectorAll('details').forEach(d=>d.open=true)`);
  await mira('editar objetivo');
  await v.ev(`document.querySelector('[data-apartado=ajustes]').click()`);
  await mira('ajustes');
  await v.ev(`__TAURI_INTERNALS__.invoke('borrar',{tipo:'sesion',id:9})`);
  await v.ev(`document.querySelector('[data-apartado=papelera]').click()`);
  await mira('papelera');
  await v.ev(`iniciar=0;fin()`);
  await dormir(200);
  await mira('resumen');
  if (escala > 1) await v.foto('m-150' + (oscuro ? '-o' : ''));
  ok(
    n + ', movimiento reducido: nada se anima',
    (await v.ev(`document.getAnimations().length`)) === 0 &&
      (await v.ev(`document.querySelectorAll('.linea.visible').length`)) === 5,
  );
  await v.cerrar();
}
await Promise.all([movimiento(), teclado(), medidas(false, 1), medidas(true, 1.5)]);
console.log(mal ? mal + ' MAL' : 'TODO BIEN');
