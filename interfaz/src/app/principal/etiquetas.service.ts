import { Injectable, computed, inject, signal } from '@angular/core';
import { TEXTOS } from '../textos';
import { BorradoService } from './borrado.service';
import { DatosService, Etiqueta } from './datos.service';

/** Las etiquetas, que se ven a la vez en su lista y en los proyectos. */
@Injectable({ providedIn: 'root' })
export class EtiquetasService {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly leidas = signal<Etiqueta[]>([]);

  /**
   * Todas, también las que se acaban de borrar. Los formularios usan esta lista: si se
   * guarda un proyecto y después se deshace el borrado, la etiqueta sigue en él.
   */
  readonly todas = this.leidas.asReadonly();

  /** Las que no se están borrando. */
  readonly visibles = computed(() =>
    this.leidas().filter(({ id }) => !this.borrado.oculto(claveDe(id))),
  );

  async cargar(): Promise<void> {
    this.leidas.set(await this.datos.etiquetas());
  }

  async crear(nombre: string): Promise<void> {
    await this.datos.crearEtiqueta(nombre);
    await this.cargar();
  }

  async renombrar(id: number, nombre: string): Promise<void> {
    await this.datos.renombrarEtiqueta(id, nombre);
    await this.cargar();
  }

  /** La borra, con la opción de deshacerlo. */
  borrar(id: number): void {
    this.borrado.borrar(claveDe(id), TEXTOS.etiquetas.borrada, async () => {
      await this.datos.borrarEtiqueta(id);
      await this.cargar();
    });
  }
}

function claveDe(id: number): string {
  return `etiqueta-${id}`;
}
