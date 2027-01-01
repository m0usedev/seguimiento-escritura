import { Injector, afterNextRender, signal } from '@angular/core';
import { animar } from '../movimiento/animar';
import { SonidoService } from '../sonido.service';

/** La fila que se está arrastrando. Los sitios se cuentan desde cero. */
interface Viaje {
  desde: number;
  hasta: number;
  /** Lo que mide una fila: todas son iguales. */
  alto: number;
  /** Dónde se cogió, medido desde el principio de la lista. */
  cogido: number;
  /** Lo que se ha movido. */
  y: number;
}

/** Lo que hace falta saber de la lista que se ordena. */
interface Lista {
  /** Lo que contiene el `ul`. Dentro no puede haber otra lista. */
  elemento: HTMLElement;
  sonido: SonidoService;
  inyector: Injector;
  /** Cuántas filas se pueden ordenar. Son las primeras. */
  cuantas: () => number;
  /** Cambia una fila de sitio y lo guarda. */
  llevar: (desde: number, hasta: number) => void;
}

/**
 * Ordena una lista arrastrando sus filas por el asa o, desde ella, con las flechas del teclado.
 * Pone sus propios sonidos.
 */
export class OrdenDeLista {
  readonly viaje = signal<Viaje | null>(null);

  constructor(private readonly lista: Lista) {}

  /** Hace un cambio en la lista y desliza cada fila hasta su sitio nuevo. */
  deslizar(cambio: () => void): void {
    const { elemento, inyector } = this.lista;
    const antes = this.sitios();
    const activo = document.activeElement as HTMLElement | null;
    cambio();
    this.viaje.set(null);
    afterNextRender(
      () => {
        // Al cambiar de sitio, lo que tenía el foco lo pierde.
        if (activo && activo !== document.activeElement && elemento.contains(activo)) {
          activo.focus({ preventScroll: true });
        }
        for (const [fila, sitio] of this.sitios()) {
          const distancia = (antes.get(fila) ?? sitio) - sitio;
          if (!distancia) continue;
          void animar(
            fila,
            [{ transform: `translateY(${distancia}px)` }, { transform: 'none' }],
            460,
          );
        }
      },
      { injector: inyector },
    );
  }

  /** Dónde se ve cada fila. */
  private sitios(): Map<Element, number> {
    const filas = [...this.lista.elemento.querySelectorAll('li')];
    return new Map(filas.map((fila) => [fila, fila.getBoundingClientRect().top]));
  }

  /** Atiende una tecla en el asa. Devuelve el sitio nuevo, o nada si la fila no se ha movido. */
  conTecla(suceso: KeyboardEvent, desde: number): number | null {
    if (suceso.key === 'Escape' && this.viaje()) {
      suceso.preventDefault();
      this.viaje.set(null);
      return null;
    }
    const paso = { ArrowUp: -1, ArrowDown: 1 }[suceso.key];
    if (!paso || this.viaje()) return null;
    suceso.preventDefault();
    const hasta = desde + paso;
    if (hasta < 0 || hasta >= this.lista.cuantas()) return null;
    this.lista.llevar(desde, hasta);
    this.lista.sonido.tocar('hueco');
    return hasta;
  }

  coger(suceso: PointerEvent, desde: number): void {
    if (suceso.button !== 0) return;
    const asa = suceso.currentTarget as HTMLElement;
    // Así siguen llegando los avisos aunque el puntero se salga.
    asa.setPointerCapture(suceso.pointerId);
    const alto = asa.closest('li')?.offsetHeight ?? 0;
    this.viaje.set({ desde, hasta: desde, alto, cogido: this.enLaLista(suceso), y: 0 });
    this.lista.sonido.tocar('coger');
  }

  mover(suceso: PointerEvent): void {
    const viaje = this.viaje();
    if (!viaje) return;
    const ultimo = this.lista.cuantas() - 1;
    // Sin salirse de las que se pueden ordenar.
    const arriba = -viaje.desde * viaje.alto;
    const abajo = (ultimo - viaje.desde) * viaje.alto;
    const y = Math.max(arriba, Math.min(abajo, this.enLaLista(suceso) - viaje.cogido));
    const hasta = viaje.desde + (viaje.alto ? Math.round(y / viaje.alto) : 0);
    this.viaje.set({ ...viaje, y, hasta });
    if (hasta === viaje.hasta) return;
    this.lista.sonido.tocar('hueco');
    // Si la lista no cabe entera, se desplaza con él.
    this.lista.elemento.querySelectorAll('li')[hasta].scrollIntoView({ block: 'nearest' });
  }

  soltar(): void {
    const viaje = this.viaje();
    if (!viaje) return;
    this.lista.sonido.tocar('soltar');
    if (viaje.hasta === viaje.desde) this.viaje.set(null);
    else this.lista.llevar(viaje.desde, viaje.hasta);
  }

  cancelar(): void {
    this.viaje.set(null);
  }

  /** La altura del puntero desde el principio de la lista, que puede haberse desplazado. */
  private enLaLista({ clientY }: PointerEvent): number {
    return clientY - (this.lista.elemento.querySelector('ul')?.getBoundingClientRect().top ?? 0);
  }

  /** Cuánto se aparta cada fila mientras se arrastra otra. */
  desvio(fila: number): string | null {
    const viaje = this.viaje();
    if (!viaje) return null;
    const { desde, hasta, alto, y } = viaje;
    if (fila === desde) return `translateY(${y}px)`;
    if (fila > desde && fila <= hasta) return `translateY(${-alto}px)`;
    if (fila < desde && fila >= hasta) return `translateY(${alto}px)`;
    return null;
  }
}

/** Lleva un elemento de una lista a otro sitio, en una copia. */
export function llevado<T>(lista: readonly T[], desde: number, hasta: number): T[] {
  const nueva = [...lista];
  nueva.splice(hasta, 0, ...nueva.splice(desde, 1));
  return nueva;
}
