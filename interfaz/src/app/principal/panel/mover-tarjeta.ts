import { deslizar } from '../../movimiento/deslizar';

/** Lo que hay que mover el puntero para que sea arrastrar y no pulsar. */
const HOLGURA = 6;
/** Lo que tardan las demás en apartarse: hasta entonces no se vuelve a cambiar. */
const ENTRE_CAMBIOS = 300;
/** A cuánto del borde de la página empieza a desplazarse sola, y cuánto por fotograma. */
const ORILLA = 48;
const PASO = 8;

interface Avisos {
  alCoger: () => void;
  /** Ponerla en el sitio de otra, y dejar la página ya pintada. */
  alPasar: (una: string, otra: string) => void;
  alSoltar: () => void;
  /** Dejarlo todo como estaba. */
  alCancelar: () => void;
}

interface Viaje {
  /** La de su `data-tarjeta`. */
  clave: string;
  tarjeta: HTMLElement;
  /** Dónde se pulsó, en la ventana y dentro de la tarjeta. */
  x: number;
  y: number;
  dentroX: number;
  dentroY: number;
  ultimaX: number;
  ultimaY: number;
  /** Si ya se ha movido lo bastante. */
  cogida: boolean;
  /** La última por la que se ha pasado: para volver a cambiarla hay que salir de ella. */
  debajo: Element | null;
  cambio: number;
  fotograma: number;
}

/**
 * Lleva una tarjeta de una cuadrícula a otro sitio con el ratón. Las demás se van apartando, así
 * que se ve cómo queda antes de soltarla. Las reconoce por `data-tarjeta`.
 */
export class MoverTarjeta {
  private viaje: Viaje | null = null;

  constructor(
    private readonly cuadricula: () => HTMLElement,
    private readonly avisos: Avisos,
  ) {}

  preparar(suceso: PointerEvent, clave: string): void {
    if (suceso.button !== 0 || this.viaje) return;
    const tarjeta = this.cuadricula().querySelector<HTMLElement>(`[data-tarjeta="${clave}"]`);
    if (!tarjeta) return;
    const { left, top } = tarjeta.getBoundingClientRect();
    const [x, y] = [suceso.clientX, suceso.clientY];
    this.viaje = {
      clave,
      tarjeta,
      x,
      y,
      dentroX: x - left,
      dentroY: y - top,
      ultimaX: x,
      ultimaY: y,
      cogida: false,
      debajo: null,
      cambio: 0,
      fotograma: 0,
    };
    addEventListener('pointermove', this.seguir);
    addEventListener('pointerup', this.soltar);
    addEventListener('pointercancel', this.cancelar);
    addEventListener('keydown', this.conEscape, true);
  }

  private readonly seguir = (suceso: PointerEvent): void => {
    const viaje = this.viaje;
    if (!viaje) return;
    viaje.ultimaX = suceso.clientX;
    viaje.ultimaY = suceso.clientY;
    if (!viaje.cogida) {
      if (Math.hypot(suceso.clientX - viaje.x, suceso.clientY - viaje.y) < HOLGURA) return;
      viaje.cogida = true;
      viaje.tarjeta.classList.add('en-la-mano');
      this.avisos.alCoger();
    }
    this.colocar(viaje);
    this.mirarDebajo(viaje);
    if (!viaje.fotograma) this.desplazar();
  };

  /** La lleva con el puntero, esté donde esté su sitio. */
  private colocar({ tarjeta, ultimaX, ultimaY, dentroX, dentroY }: Viaje): void {
    tarjeta.style.transform = 'none';
    const { left, top } = tarjeta.getBoundingClientRect();
    const [x, y] = [ultimaX - dentroX - left, ultimaY - dentroY - top];
    tarjeta.style.transform = `translate(${x}px, ${y}px)`;
  }

  private mirarDebajo(viaje: Viaje): void {
    const punto = document.elementFromPoint(viaje.ultimaX, viaje.ultimaY);
    const otra = punto?.closest<HTMLElement>('[data-tarjeta]') ?? null;
    if (!otra || !this.cuadricula().contains(otra)) {
      viaje.debajo = null;
      return;
    }
    const ahora = performance.now();
    if (otra === viaje.debajo || ahora - viaje.cambio < ENTRE_CAMBIOS) return;
    viaje.debajo = otra;
    viaje.cambio = ahora;
    const suya = otra.dataset['tarjeta'] ?? '';
    const cambio = () => this.avisos.alPasar(viaje.clave, suya);
    deslizar(this.cuadricula(), cambio, viaje.tarjeta);
    this.colocar(viaje);
  }

  /** Cerca del borde, desplaza la página en cada fotograma hasta que el puntero se aleja. */
  private readonly desplazar = (): void => {
    const viaje = this.viaje;
    const pagina = this.cuadricula().closest('main');
    if (!viaje || !pagina) return;
    viaje.fotograma = 0;
    const { top, bottom } = pagina.getBoundingClientRect();
    const sentido = viaje.ultimaY < top + ORILLA ? -1 : viaje.ultimaY > bottom - ORILLA ? 1 : 0;
    const antes = pagina.scrollTop;
    pagina.scrollTop += sentido * PASO;
    // Al llegar al final ya no se mueve, y no hay que seguir.
    if (pagina.scrollTop === antes) return;
    this.colocar(viaje);
    this.mirarDebajo(viaje);
    viaje.fotograma = requestAnimationFrame(this.desplazar);
  };

  private readonly soltar = (): void => {
    if (this.dejar()) this.avisos.alSoltar();
  };

  readonly cancelar = (): void => {
    if (this.dejar()) this.avisos.alCancelar();
  };

  private readonly conEscape = (suceso: KeyboardEvent): void => {
    if (suceso.key !== 'Escape') return;
    suceso.stopPropagation();
    this.cancelar();
  };

  /** Termina el viaje. Devuelve si había llegado a cogerse. */
  private dejar(): boolean {
    const viaje = this.viaje;
    this.viaje = null;
    removeEventListener('pointermove', this.seguir);
    removeEventListener('pointerup', this.soltar);
    removeEventListener('pointercancel', this.cancelar);
    removeEventListener('keydown', this.conEscape, true);
    if (!viaje) return false;
    cancelAnimationFrame(viaje.fotograma);
    deslizar(this.cuadricula(), () => {
      viaje.tarjeta.style.transform = '';
      viaje.tarjeta.classList.remove('en-la-mano');
    });
    return viaje.cogida;
  }
}
