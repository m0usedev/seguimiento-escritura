import { Component, input } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';

/**
 * Lo que se ve mientras no hay datos: la forma de una lista si están llegando, o un botón
 * para volver a pedirlos si han fallado.
 */
@Component({
  selector: 'app-cargando',
  imports: [HlmButtonImports, HlmSkeletonImports],
  template: `
    @if (peticion().ocupado()) {
      <div class="esqueleto">
        <p class="lector" role="status">{{ textos.cargando }}</p>
        <hlm-skeleton />
        <hlm-skeleton />
        <hlm-skeleton />
      </div>
    } @else if (peticion().fallo()) {
      <button type="button" hlmBtn variant="outline" (click)="peticion().repetir()">
        {{ textos.reintentar }}
      </button>
    }
  `,
  styles: `
    /* Antes de 300 ms no se enseña: el parpadeo molesta más que la espera */
    .esqueleto {
      display: grid;
      gap: 12px;
      animation: aparece 1ms 300ms both;
    }
    hlm-skeleton {
      height: 80px;
      border-radius: var(--radius-card);
    }
    @keyframes aparece {
      from {
        visibility: hidden;
      }
    }
  `,
})
export class Cargando {
  /** La petición que trae los datos. */
  readonly peticion = input.required<Peticion>();

  protected readonly textos = TEXTOS.comun;
}
