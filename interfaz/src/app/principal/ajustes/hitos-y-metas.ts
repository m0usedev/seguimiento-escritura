import { Component, inject } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Peticion } from '../../peticion';
import { Esquina, Preferencias, PreferenciasService, Ventana } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';

/** Los logros de serie que se pueden apagar por separado. */
type Grupo = keyof typeof TEXTOS.hitosYMetas.grupos;

/** Cada cuánto hay un hito, cómo salen los logros y qué ventana da la noticia de una meta si no hay widget. */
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
          {{ textos.logros }}
          <span class="ayuda block">{{ textos.ayudaLogros }}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="interruptor"
          name="logros"
          [checked]="preferencias().logros"
          (change)="cambiarLogros($event)"
        />
      </label>
      @if (preferencias().logros) {
        @for (grupo of grupos; track grupo) {
          <label class="ajuste">
            <span>
              {{ textos.grupos[grupo].nombre }}
              <span class="ayuda block">{{ textos.grupos[grupo].ayuda }}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              class="interruptor"
              [name]="grupo"
              [checked]="preferencias()[grupo]"
              (change)="cambiarGrupo(grupo, $event)"
            />
          </label>
        }
        <label class="ajuste">
          <span>
            {{ textos.segundosLogro }}
            <span class="ayuda block">{{ textos.ayudaSegundosLogro }}</span>
          </span>
          <input
            hlmInput
            type="number"
            name="segundos_logro"
            min="2"
            max="30"
            step="1"
            [value]="preferencias().segundos_logro"
            (change)="cambiarSegundos($event)"
          />
        </label>
        <label class="ajuste">
          <span>
            {{ textos.esquinaLogros }}
            <span class="ayuda block">{{ textos.ayudaEsquinaLogros }}</span>
          </span>
          <select hlmInput name="esquina_logros" (change)="cambiarEsquina($event)">
            @for (esquina of esquinas; track esquina) {
              <option [value]="esquina" [selected]="esquina === preferencias().esquina_logros">
                {{ textos.esquinas[esquina] }}
              </option>
            }
          </select>
        </label>
      }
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
    input[type='number'] {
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
  protected readonly grupos = Object.keys(this.textos.grupos) as Grupo[];
  protected readonly esquinas: Esquina[] = [
    'arriba_izquierda',
    'arriba_derecha',
    'abajo_izquierda',
    'abajo_derecha',
  ];

  /** Vacío o cero desactiva los hitos. */
  protected cambiarHitos(suceso: Event): void {
    const palabras = Number((suceso.target as HTMLInputElement).value);
    this.cambiar({ palabras_por_hito: palabras });
  }

  protected cambiarLogros(suceso: Event): void {
    this.cambiar({ logros: (suceso.target as HTMLInputElement).checked });
  }

  protected cambiarGrupo(grupo: Grupo, suceso: Event): void {
    this.cambiar({ [grupo]: (suceso.target as HTMLInputElement).checked });
  }

  protected cambiarSegundos(suceso: Event): void {
    this.cambiar({ segundos_logro: Number((suceso.target as HTMLInputElement).value) });
  }

  protected cambiarEsquina(suceso: Event): void {
    this.cambiar({ esquina_logros: (suceso.target as HTMLSelectElement).value as Esquina });
  }

  protected cambiarNoticia(suceso: Event): void {
    const ventana = (suceso.target as HTMLSelectElement).value as Ventana;
    this.cambiar({ noticia_sin_widget: ventana });
  }

  private cambiar(cambios: Partial<Preferencias>): void {
    void this.peticion.ejecutar(() => this.servicio.cambiar(cambios));
  }
}
