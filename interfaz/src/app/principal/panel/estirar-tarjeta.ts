import { signal } from '@angular/core';
import { Tamano, masCercano } from './tamanos';

/** Lo que se puede cambiar desde cada sitio del que se tira. */
export type Tirador = 'lado' | 'pie' | 'esquina';

interface Avisos {
  /** Ha saltado a otro tamaño. Tiene que dejar la página ya pintada. */
  alCambiar: (clave: string, tamano: Tamano) => void;
  alSoltar: (clave: string) => void;
  alCancelar: (clave: string) => void;
}

interface Tiron {
  /** La de su `data-tarjeta`. */
  clave: string;
  tirador: Tirador;
  tamano: Tamano;
  /** Dónde se cogió, contando lo que se ha desplazado la página. */
  x: number;
  y: number;
  /** Lo que medía la tarjeta al cogerla. */
  mideAncho: number;
  mideAlto: number;
  /** Lo que mide cada uno de los tres tamaños. */
  anchos: number[];
  altos: number[];
  pagina: Element | null;
}

/** El borde que sigue al ratón mientras se estira. */
export interface Silueta extends Tamano {
  clave: string;
  mideAncho: number;
  mideAlto: number;
}

const MINIMO = 160;

/**
 * Cambia el tamaño de una tarjeta tirando de un borde o de la esquina. Una silueta sigue al
 * ratón y la tarjeta salta al tamaño más cercano de los tres que hay en cada dirección.
 *
 * Las columnas y las filas de cada tamaño las dice `tarjetas.css`, que las cambia con el
 * ancho. Se leen de la tarjeta: la de una cifra ocupa menos filas.
 */
export class EstirarTarjeta {
  readonly silueta = signal<Silueta | null>(null);
  private tiron: Tiron | null = null;

  constructor(
    private readonly cuadricula: () => HTMLElement,
    private readonly avisos: Avisos,
  ) {}

  empezar(suceso: PointerEvent, clave: string, tamano: Tamano, tirador: Tirador): void {
    if (suceso.button !== 0 || this.tiron) return;
    suceso.preventDefault();
    suceso.stopPropagation();
    const cuadricula = this.cuadricula();
    const tarjeta = cuadricula.querySelector<HTMLElement>(`[data-tarjeta="${clave}"]`);
    if (!tarjeta) return;
    const { width, height } = tarjeta.getBoundingClientRect();
    const estilo = getComputedStyle(tarjeta);
    const hueco = parseFloat(getComputedStyle(cuadricula).columnGap);
    const de = (letra: string) =>
      [1, 2, 3].map((cual) => Number(estilo.getPropertyValue(`--${letra}-${cual}`)));
    const [columnas, filas] = [de('columnas'), de('filas')];
    // Lo que mide una columna y una fila con su hueco.
    const columna = (cuadricula.clientWidth + hueco) / 6;
    const fila = (height + hueco) / filas[tamano.alto - 1];
    const pagina = cuadricula.closest('main');
    this.tiron = {
      clave,
      tirador,
      tamano,
      x: suceso.clientX,
      y: suceso.clientY + (pagina?.scrollTop ?? 0),
      mideAncho: width,
      mideAlto: height,
      anchos: columnas.map((cuantas) => cuantas * columna - hueco),
      altos: filas.map((cuantas) => cuantas * fila - hueco),
      pagina,
    };
    this.silueta.set({ clave, ...tamano, mideAncho: width, mideAlto: height });
    addEventListener('pointermove', this.seguir);
    addEventListener('pointerup', this.soltar);
    addEventListener('pointercancel', this.cancelar);
    addEventListener('keydown', this.conEscape, true);
  }

  private readonly seguir = (suceso: PointerEvent): void => {
    const tiron = this.tiron;
    if (!tiron) return;
    const { tirador, tamano, pagina } = tiron;
    const x = tirador === 'pie' ? 0 : suceso.clientX - tiron.x;
    const y = tirador === 'lado' ? 0 : suceso.clientY + (pagina?.scrollTop ?? 0) - tiron.y;
    const mideAncho = Math.max(MINIMO, tiron.mideAncho + x);
    const mideAlto = Math.max(MINIMO, tiron.mideAlto + y);
    const nuevo = {
      ancho: tirador === 'pie' ? tamano.ancho : masCercano(tiron.anchos, mideAncho, tamano.ancho),
      alto: tirador === 'lado' ? tamano.alto : masCercano(tiron.altos, mideAlto, tamano.alto),
    };
    this.silueta.set({ clave: tiron.clave, ...nuevo, mideAncho, mideAlto });
    if (nuevo.ancho === tamano.ancho && nuevo.alto === tamano.alto) return;
    tiron.tamano = nuevo;
    this.avisos.alCambiar(tiron.clave, nuevo);
  };

  private readonly soltar = (): void => {
    const clave = this.tiron?.clave;
    this.dejar();
    if (clave !== undefined) this.avisos.alSoltar(clave);
  };

  readonly cancelar = (): void => {
    const clave = this.tiron?.clave;
    this.dejar();
    if (clave !== undefined) this.avisos.alCancelar(clave);
  };

  private readonly conEscape = (suceso: KeyboardEvent): void => {
    if (suceso.key !== 'Escape') return;
    suceso.stopPropagation();
    this.cancelar();
  };

  private dejar(): void {
    this.tiron = null;
    this.silueta.set(null);
    removeEventListener('pointermove', this.seguir);
    removeEventListener('pointerup', this.soltar);
    removeEventListener('pointercancel', this.cancelar);
    removeEventListener('keydown', this.conEscape, true);
  }
}
