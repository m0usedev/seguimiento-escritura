/** Lo que pasa mientras se lleva algo con el teclado. */
interface Avisos {
  /** Se ha pulsado una flecha: cuántos días hay que avanzar. */
  alPasar: (dias: number) => void;
  alSoltar: () => void;
  alCancelar: () => void;
}

/** Cuántos días mueve cada flecha del teclado. */
export const FLECHAS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/**
 * Lleva algo a un día con el teclado: con Ctrl pulsado, las flechas eligen el día, y al soltar
 * Ctrl se deja en él. Así no se queda en ninguno de los días por los que pasa.
 *
 * Se escucha en toda la ventana: al cambiar de mes, lo que tenía el foco puede desaparecer.
 */
export class ViajeConTeclas {
  private enMarcha = false;

  constructor(private readonly avisos: Avisos) {}

  /** Una tecla sobre lo que se puede llevar. Con Ctrl y una flecha, empieza el viaje. */
  empezar(suceso: KeyboardEvent): boolean {
    if (this.enMarcha || !suceso.ctrlKey || !FLECHAS[suceso.key]) return false;
    this.enMarcha = true;
    addEventListener('keydown', this.pulsar, true);
    addEventListener('keyup', this.levantar, true);
    addEventListener('blur', this.cancelar);
    this.pasar(suceso);
    return true;
  }

  private pasar(suceso: KeyboardEvent): void {
    suceso.preventDefault();
    suceso.stopPropagation();
    this.avisos.alPasar(FLECHAS[suceso.key]);
  }

  private readonly pulsar = (suceso: KeyboardEvent): void => {
    if (FLECHAS[suceso.key]) this.pasar(suceso);
    else if (suceso.key === 'Escape') this.cancelar();
  };

  private readonly levantar = (suceso: KeyboardEvent): void => {
    if (suceso.key !== 'Control') return;
    this.dejar();
    this.avisos.alSoltar();
  };

  /** Lo deja todo como estaba. */
  readonly cancelar = (): void => {
    if (!this.enMarcha) return;
    this.dejar();
    this.avisos.alCancelar();
  };

  private dejar(): void {
    this.enMarcha = false;
    removeEventListener('keydown', this.pulsar, true);
    removeEventListener('keyup', this.levantar, true);
    removeEventListener('blur', this.cancelar);
  }
}
