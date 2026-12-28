import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Recolocar } from '../../movimiento/recolocar';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, FichaPlantilla, Plantilla } from '../datos.service';
import { EdicionService } from '../edicion.service';
import { leerFormulario, opcionesNormales } from '../formularios';
import { FormularioPlantilla } from '../plantillas/formulario-plantilla';
import { metasDe, PlantillasService } from '../plantillas.service';

/**
 * Las plantillas de un proyecto: las que ha cogido de las generales, que aquí se cambian solo
 * para él, y las creadas para él.
 */
@Component({
  selector: 'app-plantillas-proyecto',
  imports: [Fallo, FormularioPlantilla, HlmButtonImports, HlmInputImports, Recolocar],
  templateUrl: './plantillas-proyecto.html',
  styles: `
    .filas {
      margin: 8px 0 12px;
    }
    .filas > li {
      margin: 0;
      padding: 8px 0;
      border-bottom: 1px solid var(--border);
    }
  `,
})
export class PlantillasProyecto {
  private readonly almacen = inject(PlantillasService);
  private readonly edicion = inject(EdicionService);

  readonly proyecto = input.required<number>();
  readonly cerrar = output();

  protected readonly textos = TEXTOS.plantillasProyecto;
  protected readonly comun = TEXTOS.comun;
  protected readonly metasDe = metasDe;
  protected readonly peticion = new Peticion();
  /** `null` mientras se leen. */
  protected readonly aplicaciones = signal<Aplicacion[] | null>(null);
  /** Lo que está abierto en el formulario. Sin número es una nueva. */
  protected readonly formulario = signal<{ id: number | null; ficha: FichaPlantilla } | null>(null);

  protected readonly suyas = computed(() => this.almacen.deProyecto(this.proyecto()));
  /** Las generales que todavía no tiene. */
  protected readonly porAnadir = computed(() => {
    const cogidas = this.suyas().map(({ origen_id }) => origen_id);
    return (this.almacen.generales() ?? []).filter(({ id }) => !cogidas.includes(id));
  });

  constructor() {
    const datos = inject(DatosService);
    void this.peticion.ejecutar(async () => this.aplicaciones.set(await datos.aplicaciones()));
    // Abre la que se ha pedido editar, en cuanto se han leído los datos.
    effect(() => {
      const pedida = this.edicion.pedida();
      if (pedida?.tipo !== 'plantilla' || !this.aplicaciones()) return;
      const plantilla = this.suyas().find(({ id }) => id === pedida.id);
      if (!plantilla) return;
      this.edicion.pedida.set(null);
      this.editar(plantilla);
    });
  }

  /** «30 min · 500 palabras · De una general». */
  protected resumen(plantilla: Plantilla): string {
    const origen = plantilla.origen_id === null ? this.textos.propia : this.textos.deGeneral;
    return `${metasDe(plantilla)} · ${origen}`;
  }

  protected editar(plantilla: Plantilla): void {
    this.formulario.set({ id: plantilla.id, ficha: plantilla });
  }

  protected nueva(): void {
    const todas = (this.aplicaciones() ?? []).map(({ id }) => id);
    const ficha = { nombre: '', proyecto_id: this.proyecto(), ...opcionesNormales(todas) };
    this.formulario.set({ id: null, ficha });
  }

  protected anadir(suceso: SubmitEvent): void {
    const general = Number(leerFormulario(suceso).get('general'));
    void this.peticion.ejecutar(() => this.almacen.anadir(this.proyecto(), general));
  }

  protected quitar(id: number): void {
    void this.peticion.ejecutar(() => this.almacen.borrar(id));
  }

  protected async guardar(id: number | null, ficha: FichaPlantilla): Promise<void> {
    if (await this.peticion.ejecutar(() => this.almacen.guardar(id, ficha))) {
      this.formulario.set(null);
    }
  }
}
