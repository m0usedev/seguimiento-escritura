import { animar, quieto } from '../../movimiento/animar';
import { MUELLE } from '../../movimiento/muelles';

/** Lo que hay que mover el puntero para que sea arrastrar y no pulsar. */
const HOLGURA = 6;

/** Lo que se espera sobre un botón de pasar de mes antes de pasar. */
const PARA_PASAR = 500;

/** Lo que pasa mientras se arrastra. `alSoltar` no trae destino si se deja donde estaba. */
interface Avisos {
  alCoger: () => void;
  alPasar: () => void;
  alSoltar: (uno: string, otro: string | null) => void;
}

/** Un día que se está llevando a otro. */
interface Viaje {
  dia: string;
  origen: HTMLElement;
  /** Dónde se pulsó. */
  x: number;
  y: number;
  /** La copia que sigue al puntero. Vacía mientras no se haya movido lo bastante. */
  copia: HTMLElement | null;
  /** Dónde estaba el puntero la última vez, para inclinarla según la velocidad. */
  ultimaX: number;
  giro: number;
  destino: HTMLElement | null;
  /** Si ha llegado a salir de su día. Si no, ha sido un clic con el pulso movido. */
  haSalido: boolean;
  /** El botón de pasar de mes sobre el que se está, y la espera hasta pulsarlo. */
  boton: HTMLElement | null;
  espera?: ReturnType<typeof setTimeout>;
}

/**
 * Lleva un día de un calendario a otro con el ratón. Lo que se mueve es una copia, para poder
 * seguir con ella aunque se cambie de mes a mitad de camino.
 *
 * Los días se reconocen por `data-dia`, y los botones de pasar de mes, por `data-pasar`.
 */
export class Arrastre {
  private viaje: Viaje | null = null;
  private soltado = false;

  constructor(
    private readonly calendario: HTMLElement,
    private readonly avisos: Avisos,
  ) {}

  /** Se ha pulsado un día: puede que se vaya a arrastrar. */
  preparar(suceso: PointerEvent, dia: string): void {
    if (suceso.button !== 0 || this.viaje) return;
    this.soltado = false;
    this.viaje = {
      dia,
      origen: suceso.currentTarget as HTMLElement,
      x: suceso.clientX,
      y: suceso.clientY,
      copia: null,
      ultimaX: suceso.clientX,
      giro: 0,
      destino: null,
      haSalido: false,
      boton: null,
    };
    addEventListener('pointermove', this.seguir);
    addEventListener('pointerup', this.soltar);
    addEventListener('pointercancel', this.cancelar);
    addEventListener('keydown', this.conEscape, true);
  }

  /** Si se está arrastrando un día. */
  enMarcha(): boolean {
    return !!this.viaje?.copia;
  }

  /** Si el clic que llega ahora es el de soltar, que no cuenta como pulsar. */
  acabaDeSoltar(): boolean {
    const soltado = this.soltado;
    this.soltado = false;
    return soltado;
  }

  private readonly seguir = (suceso: PointerEvent): void => {
    const viaje = this.viaje;
    if (!viaje) return;
    const [x, y] = [suceso.clientX - viaje.x, suceso.clientY - viaje.y];
    if (!viaje.copia) {
      if (Math.hypot(x, y) < HOLGURA) return;
      viaje.copia = copiar(viaje.origen);
      viaje.origen.classList.add('cogido');
      this.avisos.alCoger();
    }
    const giro = quieto() ? 0 : Math.max(-7, Math.min(7, (suceso.clientX - viaje.ultimaX) / 2));
    viaje.giro += (giro - viaje.giro) / 4;
    viaje.ultimaX = suceso.clientX;
    viaje.copia.style.transform = `translate(${x}px, ${y}px) rotate(${viaje.giro}deg)`;

    const debajo = document.elementFromPoint(suceso.clientX, suceso.clientY);
    this.senalar(this.suyo(debajo?.closest<HTMLElement>('[data-dia]')));
    this.pasarDeMes(this.suyo(debajo?.closest<HTMLElement>('[data-pasar]')));
  };

  /** Solo lo que está dentro de este calendario: puede haber otro en pantalla. */
  private suyo(elemento: HTMLElement | null | undefined): HTMLElement | null {
    return elemento && this.calendario.contains(elemento) ? elemento : null;
  }

  private senalar(destino: HTMLElement | null): void {
    const viaje = this.viaje;
    if (!viaje || destino === viaje.destino) return;
    if (destino?.dataset['dia'] !== viaje.dia) viaje.haSalido = true;
    viaje.destino?.classList.remove('destino');
    viaje.destino = destino;
    if (!destino || destino.dataset['dia'] === viaje.dia) return;
    destino.classList.add('destino');
    this.avisos.alPasar();
  }

  /** Al quedarse sobre un botón de pasar de mes, se pasa. */
  private pasarDeMes(boton: HTMLElement | null): void {
    const viaje = this.viaje;
    if (!viaje || boton === viaje.boton) return;
    clearTimeout(viaje.espera);
    viaje.boton = boton;
    if (boton) viaje.espera = setTimeout(() => boton.click(), PARA_PASAR);
  }

  private readonly soltar = (): void => {
    const viaje = this.viaje;
    this.dejar();
    if (!viaje?.copia) return;
    if (!viaje.haSalido) {
      viaje.copia.remove();
      return;
    }
    this.soltado = true;
    // Si no llega ningún clic (se ha soltado fuera), el siguiente sí tiene que contar.
    setTimeout(() => (this.soltado = false));
    const destino = viaje.destino?.dataset['dia'];
    const valido = destino && destino !== viaje.dia ? destino : null;
    caer(viaje.copia, valido ? viaje.destino : viaje.origen);
    this.avisos.alSoltar(viaje.dia, valido);
  };

  /** Lo deja todo como estaba. */
  readonly cancelar = (): void => {
    const copia = this.viaje?.copia;
    this.dejar();
    copia?.remove();
  };

  private readonly conEscape = (suceso: KeyboardEvent): void => {
    if (suceso.key === 'Escape') this.cancelar();
  };

  private dejar(): void {
    clearTimeout(this.viaje?.espera);
    this.viaje?.destino?.classList.remove('destino');
    this.viaje?.origen.classList.remove('cogido');
    this.viaje = null;
    removeEventListener('pointermove', this.seguir);
    removeEventListener('pointerup', this.soltar);
    removeEventListener('pointercancel', this.cancelar);
    removeEventListener('keydown', this.conEscape, true);
  }
}

/** Una copia de un día, encima de él y por delante de todo. */
function copiar(origen: HTMLElement): HTMLElement {
  const { left, top, width, height } = origen.getBoundingClientRect();
  const copia = origen.cloneNode(true) as HTMLElement;
  copia.classList.add('viajando');
  copia.removeAttribute('data-dia');
  copia.setAttribute('aria-hidden', 'true');
  Object.assign(copia.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
  document.body.append(copia);
  return copia;
}

/** La copia cae con un rebote en su sitio y desaparece. */
function caer(copia: HTMLElement, sitio: HTMLElement | null): void {
  if (!sitio?.isConnected) {
    copia.remove();
    return;
  }
  const { left, top } = sitio.getBoundingClientRect();
  const [x, y] = [left - parseFloat(copia.style.left), top - parseFloat(copia.style.top)];
  const caida = [
    { transform: copia.style.transform, opacity: 1 },
    { transform: `translate(${x}px, ${y}px)`, opacity: 1, offset: 0.7 },
    { transform: `translate(${x}px, ${y}px)`, opacity: 0 },
  ];
  void animar(copia, caida, 520, MUELLE).then(() => copia.remove());
}
