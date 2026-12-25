import { signal } from '@angular/core';

/** Lanza peticiones al núcleo y lleva la cuenta de si hay una en curso o ha fallado. */
export class Peticion {
  private readonly enCurso = signal(false);
  private readonly error = signal<string | null>(null);

  private ultima: (() => Promise<void>) | null = null;

  readonly ocupado = this.enCurso.asReadonly();
  readonly fallo = this.error.asReadonly();

  /** Ejecuta la petición y devuelve si ha ido bien. El núcleo explica los fallos. */
  async ejecutar(accion: () => Promise<void>): Promise<boolean> {
    this.ultima = accion;
    this.enCurso.set(true);
    this.error.set(null);
    try {
      await accion();
      return true;
    } catch (error) {
      console.error(error);
      this.error.set(String(error));
      return false;
    } finally {
      this.enCurso.set(false);
    }
  }

  /** Vuelve a intentar lo último que se pidió. */
  async repetir(): Promise<void> {
    if (this.ultima) await this.ejecutar(this.ultima);
  }
}
