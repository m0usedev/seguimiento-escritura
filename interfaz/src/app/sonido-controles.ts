import { NombreSonido, SonidoService } from './sonido.service';

/**
 * El sonido de cualquier botón de la ventana, a partir de un clic en ella. `data-sonido`
 * dice cuál; si no, el de pulsar. Con «ninguno» no suena: ya lo hace lo que se consigue con él.
 */
export function sonarBoton(sonido: SonidoService, suceso: Event): void {
  const boton = (suceso.target as Element).closest<HTMLElement>('button, summary');
  if (!boton) return;
  // Dentro de un botón puede haber algo con su propio sonido, como un objetivo en su día.
  const suyo = (suceso.target as Element).closest<HTMLElement>('[data-sonido]');
  const dicho = suyo && boton.contains(suyo) ? suyo.dataset['sonido'] : undefined;
  if (dicho === 'ninguno') return;
  const nombre = (dicho ?? 'pulsar') as NombreSonido;
  // En una fila de pestañas, cada una suena más aguda que la anterior.
  const pestanas = [...(boton.parentElement?.querySelectorAll('[data-sonido=pestana]') ?? [])];
  sonido.tocar(nombre, Math.max(0, pestanas.indexOf(boton)));
}

/** Por qué escalón iba cada barra de nivel, para que no suene en cada píxel. */
const escalones = new WeakMap<Element, number>();

/** El sonido de una casilla o de un desplegable al cambiar, y el de una barra al moverla. */
export function sonarCampo(sonido: SonidoService, suceso: Event): void {
  const campo = suceso.target;
  if (campo instanceof HTMLSelectElement) {
    if (suceso.type === 'change') sonido.tocar('elegir');
    return;
  }
  if (!(campo instanceof HTMLInputElement)) return;
  if (campo.type === 'checkbox' && suceso.type === 'change') {
    sonido.tocar(campo.checked ? 'marcar' : 'desmarcar');
  }
  if (campo.type === 'radio' && suceso.type === 'change') sonido.tocar('elegir');
  if (campo.type === 'range' && suceso.type === 'input') {
    const [minimo, maximo] = [Number(campo.min || 0), Number(campo.max || 100)];
    const escalon = Math.round(((campo.valueAsNumber - minimo) / (maximo - minimo)) * 10);
    if (escalones.get(campo) !== escalon) sonido.tocar('nivel', escalon);
    escalones.set(campo, escalon);
  }
}

/** La opción señalada del desplegable abierto. */
let senalada: Element | null = null;

/**
 * El sonido de abrir un desplegable y de recorrer sus opciones, con el ratón o con el teclado.
 * Al abrirlo, el navegador lleva el foco a una opción; al cerrarlo, lo devuelve al campo.
 */
export function sonarOpcion(sonido: SonidoService, suceso: Event): void {
  const opcion = (suceso.target as Element).closest('option');
  if (!opcion) {
    if (suceso.type === 'focusin') senalada = null;
    return;
  }
  if (opcion === senalada) return;
  if (senalada) sonido.tocar('nivel', Math.min(opcion.index, 10));
  else sonido.tocar('abrir');
  senalada = opcion;
}
