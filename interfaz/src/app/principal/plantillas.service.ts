import { Injectable, computed, inject, signal } from '@angular/core';
import { conMillares } from '../formato';
import { TEXTOS } from '../textos';
import { BorradoService } from './borrado.service';
import { DatosService, FichaPlantilla, Opciones, Plantilla } from './datos.service';

/** Las plantillas, generales y de proyectos, que usan varios apartados. */
@Injectable({ providedIn: 'root' })
export class PlantillasService {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly leidas = signal<Plantilla[] | null>(null);

  /** La que hay que abrir en el formulario, porque se ha pedido desde el widget. */
  readonly porEditar = signal<number | null>(null);

  /** `null` mientras se leen. */
  readonly todas = this.leidas.asReadonly();
  /** Las que sirven de modelo. `null` mientras se leen. */
  readonly generales = computed(
    () => this.leidas()?.filter(({ proyecto_id }) => proyecto_id === null) ?? null,
  );

  /** Las que puede usar un proyecto. */
  deProyecto(proyecto: number): Plantilla[] {
    return (this.leidas() ?? []).filter(({ proyecto_id }) => proyecto_id === proyecto);
  }

  /** Las copias que tienen los proyectos de una general. */
  copiasDe(general: number): Plantilla[] {
    return (this.leidas() ?? []).filter(({ origen_id }) => origen_id === general);
  }

  async cargar(): Promise<void> {
    this.leidas.set(await this.datos.plantillas());
  }

  /** Crea la plantilla de un proyecto o, si se indica cuál, guarda sus cambios. */
  async guardar(id: number | null, ficha: FichaPlantilla): Promise<void> {
    await this.datos.guardarPlantilla(id, ficha);
    await this.cargar();
  }

  /** Crea o cambia una general y lleva los cambios a esos proyectos, que ya la tienen. */
  async guardarGeneral(
    id: number | null,
    ficha: FichaPlantilla,
    proyectos: number[],
  ): Promise<void> {
    await this.datos.guardarGeneral(id, ficha, proyectos);
    await this.cargar();
  }

  /** Da a un proyecto su copia de una general. */
  async anadir(proyecto: number, general: number): Promise<void> {
    await this.datos.anadirPlantilla(proyecto, general);
    await this.cargar();
  }

  /** La manda a la papelera, con la opción de deshacerlo. */
  borrar(id: number): Promise<void> {
    return this.borrado.borrar('plantilla', id, () => this.cargar());
  }
}

/** Las metas de una plantilla: «30 min · 500 palabras». */
export function metasDe({ meta_minutos, meta_palabras }: Opciones): string {
  const metas = [];
  if (meta_minutos) metas.push(`${conMillares(meta_minutos)} min`);
  if (meta_palabras) metas.push(`${conMillares(meta_palabras)} ${TEXTOS.comun.palabras}`);
  return metas.join(' · ') || TEXTOS.plantillas.sinMetas;
}

/** Los nombres de los datos que no son iguales en dos fichas. */
export function cambiosEntre(antes: FichaPlantilla, despues: FichaPlantilla): string[] {
  const nombres = TEXTOS.plantillas.datos;
  return (Object.keys(nombres) as (keyof typeof nombres)[])
    .filter((dato) => enTexto(antes[dato]) !== enTexto(despues[dato]))
    .map((dato) => nombres[dato]);
}

/** Un dato como texto, para compararlo. En una lista, el orden no importa. */
function enTexto(dato: FichaPlantilla[keyof FichaPlantilla]): string {
  return JSON.stringify(Array.isArray(dato) ? [...dato].sort((a, b) => a - b) : dato);
}
