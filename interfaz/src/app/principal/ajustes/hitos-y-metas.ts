import { Component, inject } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Peticion } from '../../peticion';
import { PreferenciasService, Ventana } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';

/** Cada cuánto hay un hito, y qué ventana da la noticia de una meta si no hay widget. */
@Component({
  selector: 'app-hitos-y-metas',
  imports: [Fallo, HlmInputImports],
  template: `
    <h2 class="subtitulo mb-2">{{ textos.titulo }}</h2>
    <app-fallo [texto]="peticion.fallo()" />
    <div class="tarjeta">
      <label class="ajuste">
        <span>
          {{ textos.palabrasPorHito }}
          <span class="ayuda block">{{ textos.ayudaHitos }}</span>
        </span>
        <input
          hlmInput
          type="number"
          name="palabras_por_hito"
          min="0"
          max="100000"
          step="1"
          [value]="preferencias().palabras_por_hito"
          (change)="cambiarHitos($event)"
        />
      </label>
      <label class="ajuste">
        <span>
          {{ textos.sinWidget }}
          <span class="ayuda block">{{ textos.ayudaSinWidget }}</span>
        </span>
        <select hlmInput name="noticia_sin_widget" (change)="cambiarNoticia($event)">
          @for (ventana of ventanas; track ventana) {
            <option [value]="ventana" [selected]="ventana === preferencias().noticia_sin_widget">
              {{ textos.ventanas[ventana] }}
            </option>
          }
        </select>
      </label>
    </div>
  `,
  styles: `
    .tarjeta {
      padding-block: 8px;
    }
    input {
      width: 104px;
    }
    select {
      width: 152px;
    }
  `,
})
export class HitosYMetas {
  private readonly servicio = inject(PreferenciasService);

  protected readonly textos = TEXTOS.hitosYMetas;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();
  protected readonly ventanas = ['widget', 'principal'] as const;

  /** Vacío o cero desactiva los hitos. */
  protected cambiarHitos(suceso: Event): void {
    const palabras = Number((suceso.target as HTMLInputElement).value);
    void this.peticion.ejecutar(() => this.servicio.cambiar({ palabras_por_hito: palabras }));
  }

  protected cambiarNoticia(suceso: Event): void {
    const ventana = (suceso.target as HTMLSelectElement).value as Ventana;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ noticia_sin_widget: ventana }));
  }
}
