import { Component, inject } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Peticion } from '../../peticion';
import { PreferenciasService, Tema } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { ZOOMS } from '../../zoom';
import { Fallo } from '../comun/fallo';

/** Los colores y el tamaño de cada ventana. Cada cambio se guarda y se ve al momento. */
@Component({
  selector: 'app-aspecto',
  imports: [Fallo, HlmInputImports],
  template: `
    <h2 class="subtitulo mb-2">{{ textos.titulo }}</h2>
    <app-fallo [texto]="peticion.fallo()" />
    <div class="tarjeta">
      @for (campo of deTema; track campo) {
        <label class="ajuste">
          <span>{{ textos[campo] }}</span>
          <select hlmInput [name]="campo" (change)="cambiarTema(campo, $event)">
            @for (tema of temas; track tema) {
              <option [value]="tema" [selected]="tema === preferencias()[campo]">
                {{ textos.temas[tema] }}
              </option>
            }
          </select>
        </label>
      }
      @for (campo of deZoom; track campo) {
        <label class="ajuste">
          <span>
            {{ textos[campo] }}
            @if (campo === 'zoom_principal') {
              <span class="ayuda block">{{ textos.ayudaZoom }}</span>
            }
          </span>
          <select hlmInput [name]="campo" (change)="cambiarZoom(campo, $event)">
            @for (zoom of zooms; track zoom) {
              <option [value]="zoom" [selected]="zoom === preferencias()[campo]">
                {{ zoom }} %
              </option>
            }
          </select>
        </label>
      }
    </div>
  `,
  styles: `
    /* La primera y la última fila se arriman al borde de la tarjeta */
    .tarjeta {
      padding-block: 8px;
    }
    select {
      width: 152px;
    }
  `,
})
export class Aspecto {
  private readonly servicio = inject(PreferenciasService);

  protected readonly textos = TEXTOS.aspecto;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

  protected readonly deTema = ['tema_principal', 'tema_widget'] as const;
  protected readonly deZoom = ['zoom_principal', 'zoom_widget'] as const;
  protected readonly temas = ['sistema', 'claro', 'oscuro'] as const;
  protected readonly zooms = ZOOMS;

  protected cambiarTema(campo: (typeof this.deTema)[number], suceso: Event): void {
    const tema = (suceso.target as HTMLSelectElement).value as Tema;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [campo]: tema }));
  }

  protected cambiarZoom(campo: (typeof this.deZoom)[number], suceso: Event): void {
    const zoom = Number((suceso.target as HTMLSelectElement).value);
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [campo]: zoom }));
  }
}
