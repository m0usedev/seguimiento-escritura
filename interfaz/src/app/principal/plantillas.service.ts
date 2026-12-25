import { Injectable, inject, signal } from '@angular/core';
import { BorradoService } from './borrado.service';
import { DatosService, FichaPlantilla, Plantilla } from './datos.service';

/** Las plantillas, que se ven a la vez en su lista y en la barra de la sesión. */
@Injectable({ providedIn: 'root' })
export class PlantillasService {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly leidas = signal<Plantilla[] | null>(null);

  /** La que hay que abrir en el formulario, porque se ha pedido desde el widget. */
  readonly porEditar = signal<number | null>(null);

  /** `null` mientras se leen. */
  readonly todas = this.leidas.asReadonly();

  async cargar(): Promise<void> {
    this.leidas.set(await this.datos.plantillas());
  }

  /** Crea una plantilla o, si se indica cuál, guarda sus cambios. */
  async guardar(id: number | null, ficha: FichaPlantilla): Promise<void> {
    await this.datos.guardarPlantilla(id, ficha);
    await this.cargar();
  }

  /** La manda a la papelera, con la opción de deshacerlo. */
  borrar(id: number): Promise<void> {
    return this.borrado.borrar('plantilla', id, () => this.cargar());
  }
}
