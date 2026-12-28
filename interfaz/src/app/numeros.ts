import { SonidoService } from './sonido.service';

/** Lo que hay que mover la rueda para dar un paso. Un ratón da de 100 en 100. */
const GIRO = 40;

/** Lo que se espera sin girar la rueda para dar el número por elegido. */
const AL_PARAR = 250;

/**
 * Cuánto cambia un número con cada paso de la rueda. Va con su tamaño: de uno en uno hasta
 * 100, de diez en diez hasta 1.000 y así. Con las flechas se cambia siempre de uno en uno.
 */
export function pasoDeRueda(valor: number, sentido: 1 | -1): number {
  // Al bajar de 100 ya se va de uno en uno.
  const tamano = Math.max(1, Math.abs(sentido === 1 ? valor : valor - 1));
  return 10 ** Math.max(0, Math.floor(Math.log10(tamano)) - 1);
}

/** El número que toca al girar la rueda, redondo y sin salirse de los límites del campo. */
export function girar(campo: HTMLInputElement, sentido: 1 | -1): number {
  const limite = (texto: string, sinLimite: number) => (texto === '' ? sinLimite : Number(texto));
  const [minimo, maximo] = [limite(campo.min, -Infinity), limite(campo.max, Infinity)];
  // Vacío, se empieza por el primero que vale.
  if (campo.value === '') return Math.min(Math.max(0, minimo), maximo);
  const valor = campo.valueAsNumber;
  const paso = pasoDeRueda(valor, sentido);
  const redondo =
    sentido === 1 ? (Math.floor(valor / paso) + 1) * paso : (Math.ceil(valor / paso) - 1) * paso;
  return Math.min(Math.max(redondo, minimo), maximo);
}

/** El campo de número al que apunta un suceso, si se puede cambiar. */
function numeroDe({ target }: Event): HTMLInputElement | null {
  const valido = target instanceof HTMLInputElement && target.type === 'number';
  return valido && !target.disabled && !target.readOnly ? target : null;
}

/**
 * Hace que los campos de número se cambien con la rueda del ratón y suenen al cambiar, con
 * la rueda o con sus flechas. Al escribir no suenan: ninguna tecla lo hace.
 *
 * La rueda solo actúa en el campo en el que se está. Si no, al bajar por una página se
 * cambiaría sin querer todo número que pasara por debajo del ratón.
 *
 * Devuelve cómo dejar de escuchar.
 */
export function atenderNumeros(sonido: SonidoService): () => void {
  /** Lo que valía el campo en el que se está, para saber si sube o baja. */
  let anterior = 0;
  let girado = 0;
  let parada: { campo: HTMLInputElement; espera: ReturnType<typeof setTimeout> } | null = null;

  /** Avisa de que el número ya está elegido, como hace el navegador al soltar una flecha. */
  const terminar = () => {
    if (!parada) return;
    const { campo, espera } = parada;
    clearTimeout(espera);
    parada = null;
    campo.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const alGirar = (suceso: WheelEvent) => {
    const campo = numeroDe(suceso);
    // Con Ctrl, la rueda es la del zoom.
    if (!campo || campo !== document.activeElement || suceso.ctrlKey || !suceso.deltaY) return;
    suceso.preventDefault();
    girado =
      Math.sign(girado) === Math.sign(suceso.deltaY) ? girado + suceso.deltaY : suceso.deltaY;
    if (Math.abs(girado) < GIRO) return;
    // Hacia arriba, la rueda da un número negativo.
    const valor = String(girar(campo, girado < 0 ? 1 : -1));
    girado = 0;
    if (valor === campo.value) return;
    campo.value = valor;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    if (parada) clearTimeout(parada.espera);
    parada = { campo, espera: setTimeout(terminar, AL_PARAR) };
  };

  const alEntrar = (suceso: Event) => {
    const campo = numeroDe(suceso);
    if (campo) anterior = Number(campo.value);
  };

  const alCambiar = (suceso: Event) => {
    const campo = numeroDe(suceso);
    if (!campo) return;
    const valor = Number(campo.value);
    // Al escribir, el navegador dice de qué forma se ha hecho. Con las flechas, no.
    const escrito = !!(suceso as InputEvent).inputType;
    if (!escrito && valor !== anterior) sonido.tocar('numero', valor > anterior ? 3 : 1);
    anterior = valor;
  };

  // `passive: false` deja parar la rueda, para que no se mueva además la página.
  document.addEventListener('wheel', alGirar, { passive: false });
  document.addEventListener('focusin', alEntrar);
  document.addEventListener('focusout', terminar);
  document.addEventListener('input', alCambiar);
  return () => {
    terminar();
    document.removeEventListener('wheel', alGirar);
    document.removeEventListener('focusin', alEntrar);
    document.removeEventListener('focusout', terminar);
    document.removeEventListener('input', alCambiar);
  };
}
