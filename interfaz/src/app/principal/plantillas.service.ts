import { Injectable, computed, inject, signal } from '@angular/core';
import { TEXTOS } from '../textos';
import { BorradoService } from './borrado.service';
import { DatosService, FichaPlantilla, Plantilla } from './datos.service';

/** Las plantillas, que se ven a la vez en su lista y en la barra de la sesión. */
@Injectable({ providedIn: 'root' })
export class PlantillasService {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly leidas = signal<Plantilla[] | null>(null);

  /** Todas menos las que se acaban de borrar. `null` mientras se leen. */
  readonly todas = computed(
    () => this.leidas()?.filter(({ id }) => !this.borrado.oculto(claveDe(id))) ?? null,
  );

  async cargar(): Promise<void> {
    this.leidas.set(await this.datos.plantillas());
  }

  /** Crea una plantilla o, si se indica cuál, guarda sus cambios. */
  async guardar(id: number | null, ficha: FichaPlantilla): Promise<void> {
    await this.datos.guardarPlantilla(id, ficha);
    await this.cargar();
  }

  /** La borra, con la opción de deshacerlo. */
  borrar(id: number): void {
    this.borrado.borrar(claveDe(id), TEXTOS.plantillas.borrada, async () => {
      await this.datos.borrarPlantilla(id);
      await this.cargar();
    });
  }
}

function claveDe(id: number): string {
  return `plantilla-${id}`;
}
