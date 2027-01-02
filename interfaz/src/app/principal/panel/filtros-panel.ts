import { Component, computed, inject, input, output } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { TEXTOS } from '../../textos';
import { Plantilla, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';
import { Filtros, SIN_FILTROS } from './tipos';

/** Proyecto, plantilla y etiquetas. Lo usan la barra del panel y cada calendario. */
@Component({
  selector: 'app-filtros-panel',
  imports: [HlmButtonImports, HlmInputImports, SelectorEtiquetas],
  template: `
    <label class="campo">
      {{ textos.proyecto }}
      <select hlmInput class="de-proyecto" (change)="cambiarProyecto($event)">
        <option value="">{{ textos.todos }}</option>
        @if (perdido()) {
          <option [value]="filtros().proyecto" selected>{{ textos.enPapelera }}</option>
        }
        @for (proyecto of proyectos(); track proyecto.id) {
          <option [value]="proyecto.id" [selected]="proyecto.id === filtros().proyecto">
            {{ proyecto.nombre }}
          </option>
        }
      </select>
    </label>
    <label class="campo">
      {{ textos.plantilla }}
      <select hlmInput class="de-plantilla" (change)="cambiarPlantilla($event)">
        <option value="">{{ textos.cualquiera }}</option>
        @for (plantilla of suyas(); track plantilla.id) {
          <option [value]="plantilla.id" [selected]="plantilla.id === filtros().plantilla">
            {{ plantilla.nombre }}
          </option>
        }
      </select>
    </label>
    <app-selector-etiquetas
      [titulo]="textos.etiquetas"
      [proyecto]="filtros().proyecto"
      [marcadas]="filtros().etiquetas"
      [conCrear]="false"
      (cambio)="cambiarEtiquetas($event)"
    />
    @if (conQuitar() && hay()) {
      <button
        type="button"
        hlmBtn
        variant="ghost"
        data-sonido="quitar"
        (click)="cambio.emit(ninguno)"
      >
        {{ textos.quitar }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 12px 16px;
    }
  `,
})
export class FiltrosPanel {
  private readonly etiquetas = inject(EtiquetasService);

  readonly filtros = input.required<Filtros>();
  readonly proyectos = input.required<readonly Proyecto[]>();
  readonly plantillas = input.required<readonly Plantilla[]>();
  /** La barra del panel lleva su propio botón, que limpia también las fechas. */
  readonly conQuitar = input(true);
  readonly cambio = output<Filtros>();

  protected readonly textos = TEXTOS.panel.filtros;
  protected readonly ninguno = SIN_FILTROS;

  /** Si filtra por un proyecto que está en la papelera. */
  protected readonly perdido = computed(() => {
    const { proyecto } = this.filtros();
    return proyecto !== null && !this.proyectos().some(({ id }) => id === proyecto);
  });
  /** Las plantillas del proyecto o, sin ninguno, las generales, que incluyen sus copias. */
  protected readonly suyas = computed(() =>
    this.plantillas().filter(({ proyecto_id }) => proyecto_id === this.filtros().proyecto),
  );
  protected readonly hay = computed(() => {
    const { proyecto, plantilla, etiquetas } = this.filtros();
    return proyecto !== null || plantilla !== null || etiquetas.length > 0;
  });

  /** Al cambiar de proyecto se quita lo que era solo del anterior. */
  protected cambiarProyecto(suceso: Event): void {
    const proyecto = elegido(suceso);
    const deOtro = this.etiquetas
      .todas()
      .filter(({ proyecto_id }) => proyecto_id !== null && proyecto_id !== proyecto)
      .map(({ id }) => id);
    const etiquetas = this.filtros().etiquetas.filter((id) => !deOtro.includes(id));
    this.cambio.emit({ proyecto, plantilla: null, etiquetas });
  }

  protected cambiarEtiquetas(etiquetas: number[]): void {
    this.cambio.emit({ ...this.filtros(), etiquetas });
  }

  protected cambiarPlantilla(suceso: Event): void {
    this.cambio.emit({ ...this.filtros(), plantilla: elegido(suceso) });
  }
}

/** El número de la opción elegida. La vacía es ninguno. */
function elegido(suceso: Event): number | null {
  const { value } = suceso.target as HTMLSelectElement;
  return value ? Number(value) : null;
}
