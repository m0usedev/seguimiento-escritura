import { Injectable, signal } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { TEXTOS } from '../textos';

/** Lo que se puede deshacer antes de que se borre de verdad. */
const PARA_DESHACER = 6_000;

/**
 * Borra con «Deshacer». Lo borrado desaparece de la pantalla al momento, pero el borrado
 * de verdad espera a que se cierre el aviso. Deshacer es, por tanto, no llegar a borrar.
 */
@Injectable({ providedIn: 'root' })
export class BorradoService {
  /** Lo que está esperando, con lo que hay que hacer para borrarlo. */
  private readonly pendientes = signal<ReadonlyMap<string, () => Promise<void>>>(new Map());

  /** Si algo está ya borrado para quien mira la pantalla. */
  oculto(clave: string): boolean {
    return this.pendientes().has(clave);
  }

  /** Oculta algo y enseña el aviso. `clave` lo identifica, como «plantilla-3». */
  borrar(clave: string, aviso: string, accion: () => Promise<void>): void {
    this.pendientes.update((antes) => new Map(antes).set(clave, accion));
    toast(aviso, {
      duration: PARA_DESHACER,
      action: { label: TEXTOS.comun.deshacer, onClick: () => this.olvidar(clave) },
      onAutoClose: () => void this.terminar(clave),
      onDismiss: () => void this.terminar(clave),
    });
  }

  /** Borra ya todo lo que está esperando, sin dar más tiempo para deshacerlo. */
  async terminarTodo(): Promise<void> {
    const claves = [...this.pendientes().keys()];
    if (!claves.length) return;
    toast.dismiss();
    await Promise.all(claves.map((clave) => this.terminar(clave)));
  }

  private async terminar(clave: string): Promise<void> {
    const accion = this.pendientes().get(clave);
    if (!accion) return;
    try {
      await accion();
    } catch (error) {
      // Al olvidarlo vuelve a verse, porque sigue ahí.
      console.error(error);
      toast.error(`${String(error)} ${TEXTOS.comun.trasUnFallo}`);
    } finally {
      this.olvidar(clave);
    }
  }

  private olvidar(clave: string): void {
    this.pendientes.update((antes) => {
      const quedan = new Map(antes);
      quedan.delete(clave);
      return quedan;
    });
  }
}
