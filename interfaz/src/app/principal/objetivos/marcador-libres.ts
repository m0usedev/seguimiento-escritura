import { Libre } from './tipos';

/** Lo que hay que marcar o desmarcar. Sin objetivo, es para todos. */
export interface Cambio {
  objetivo: number | null;
  desde: string;
  hasta: string;
  libre: boolean;
}

/**
 * Qué hace pulsar un día en un calendario: lo vuelve libre o, si ya lo era, deja de serlo
 * donde lo fuera. Con Mayús se repite lo último que se hizo, con todos los días que haya
 * hasta el que se pulsa.
 */
export class MarcadorLibres {
  private ultimo: { dia: string; libre: boolean; objetivo: number | null } | null = null;

  /** `objetivo` es para cuál se está marcando; vacío, para todos. */
  pulsar(dia: string, libre: Libre, objetivo: number | null, hastaAqui: boolean): Cambio {
    const anterior = hastaAqui ? this.ultimo : null;
    this.ultimo = anterior
      ? { ...anterior, dia }
      : { dia, libre: !libre, objetivo: libre === 'todos' ? null : objetivo };
    const [desde, hasta] = [anterior?.dia ?? dia, dia].sort();
    return { objetivo: this.ultimo.objetivo, desde, hasta, libre: this.ultimo.libre };
  }
}
