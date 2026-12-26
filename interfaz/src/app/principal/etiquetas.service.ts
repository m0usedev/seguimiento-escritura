import { Injectable, inject, signal } from '@angular/core';
import { BorradoService } from './borrado.service';
import { DatosService, Etiqueta } from './datos.service';

/** Las etiquetas, que se ven a la vez en su lista y en los proyectos. */
@Injectable({ providedIn: 'root' })
export class EtiquetasService {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly leidas = signal<Etiqueta[]>([]);

  readonly todas = this.leidas.asReadonly();

  private readonly idasYVueltas = signal(0);
  /** Cambia al borrar una y al recuperarla. Quien las lleva tiene que leerse otra vez. */
  readonly borradas = this.idasYVueltas.asReadonly();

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

  /** La manda a la papelera, con la opción de deshacerlo. */
  borrar(id: number): Promise<void> {
    return this.borrado.borrar('etiqueta', id, async () => {
      await this.cargar();
      this.idasYVueltas.update((veces) => veces + 1);
    });
  }
}
