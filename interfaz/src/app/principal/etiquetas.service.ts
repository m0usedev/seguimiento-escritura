import { Injectable, inject, signal } from '@angular/core';
import { BorradoService } from './borrado.service';
import { DatosService, Etiqueta } from './datos.service';

/** Las etiquetas, comunes a todos los apartados. Cada uno las carga al abrirse. */
@Injectable({ providedIn: 'root' })
export class EtiquetasService {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly leidas = signal<Etiqueta[]>([]);

  readonly todas = this.leidas.asReadonly();

  private readonly cuantosCambios = signal(0);
  /** Cambia al editar, borrar o recuperar una. Quien las lleva tiene que leerse otra vez. */
  readonly cambios = this.cuantosCambios.asReadonly();

  async cargar(): Promise<void> {
    this.leidas.set(await this.datos.etiquetas());
  }

  /** Crea una, general o de un proyecto, y devuelve su número. */
  async crear(nombre: string, proyecto: number | null): Promise<number> {
    const id = await this.datos.crearEtiqueta(nombre, proyecto);
    await this.cargar();
    return id;
  }

  /** Cambia el nombre de una y dónde sale. */
  async editar(id: number, nombre: string, proyecto: number | null): Promise<void> {
    await this.datos.editarEtiqueta(id, nombre, proyecto);
    await this.avisar();
  }

  /** La manda a la papelera, con la opción de deshacerlo. */
  borrar(id: number): Promise<void> {
    return this.borrado.borrar('etiqueta', id, () => this.avisar());
  }

  /** Las lee otra vez y avisa a quien las lleva. */
  private async avisar(): Promise<void> {
    await this.cargar();
    this.cuantosCambios.update((veces) => veces + 1);
  }
}
