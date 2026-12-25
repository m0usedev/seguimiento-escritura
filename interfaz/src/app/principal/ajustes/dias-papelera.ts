import { Component, inject } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';

/** Cuántos días se puede recuperar lo borrado. */
@Component({
  selector: 'app-dias-papelera',
  imports: [Fallo, HlmInputImports],
  template: `
    <h2 class="subtitulo mb-2">{{ textos.titulo }}</h2>
    <app-fallo [texto]="peticion.fallo()" />
    <div class="tarjeta">
      <label class="ajuste">
        <span>
          {{ textos.conservar }}
          <span class="ayuda block">{{ textos.ayudaConservar }}</span>
        </span>
        <input
          hlmInput
          type="number"
          name="dias_papelera"
          min="1"
          max="365"
          step="1"
          [value]="preferencias().dias_papelera"
          (change)="cambiar($event)"
        />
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
  `,
})
export class DiasPapelera {
  private readonly servicio = inject(PreferenciasService);

  protected readonly textos = TEXTOS.papelera;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

  protected cambiar(suceso: Event): void {
    const dias = Number((suceso.target as HTMLInputElement).value);
    void this.peticion.ejecutar(() => this.servicio.cambiar({ dias_papelera: dias }));
  }
}
