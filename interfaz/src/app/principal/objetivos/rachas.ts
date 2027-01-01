import { Component, computed, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFlame } from '@ng-icons/lucide';
import { rellenar } from '../../formato';
import { Rachas as DatosRachas } from '../../logros/tipos';
import { conPalabra } from '../../objetivos/frases';
import { TEXTOS } from '../../textos';

const { rachas: textos, dias } = TEXTOS.logros;

/** Los días seguidos que se llevan y los mejores. Hasta que hay alguno, no ocupa nada. */
@Component({
  selector: 'app-rachas',
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideFlame })],
  template: `
    @if (filas().length) {
      <dl [attr.aria-label]="textos.titulo">
        @for (fila of filas(); track fila.nombre) {
          <div>
            <ng-icon name="lucideFlame" [class.encendida]="fila.encendida" />
            <dt>{{ fila.nombre }}</dt>
            <dd>
              <strong>{{ fila.actual }}</strong>
              <span class="ayuda"> · {{ fila.mejor }}</span>
            </dd>
          </div>
        }
      </dl>
    }
  `,
  styles: `
    :host:not(:has(dl)) {
      display: none;
    }
    dl {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 24px;
      margin-bottom: 16px;
      font-variant-numeric: tabular-nums;
    }
    div {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    ng-icon {
      flex: none;
      color: var(--muted-foreground);
    }
    .encendida {
      color: var(--prize);
    }
  `,
})
export class Rachas {
  /** Nulas si no se han podido leer. */
  readonly rachas = input.required<DatosRachas | null>();

  protected readonly textos = textos;
  protected readonly filas = computed(() => {
    const rachas = this.rachas();
    if (!rachas) return [];
    return (['objetivos', 'escritura'] as const)
      .filter((cual) => rachas[cual].mejor > 0)
      .map((cual) => ({
        nombre: textos[cual],
        encendida: rachas[cual].actual > 0,
        actual: conPalabra(rachas[cual].actual, dias),
        mejor: rellenar(textos.mejor, { dias: conPalabra(rachas[cual].mejor, dias) }),
      }));
  });
}
