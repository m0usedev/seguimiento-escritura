import { Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendarClock,
  lucideCalendarX,
  lucideCheck,
  lucideClock,
  lucideInfinity,
  lucideTriangleAlert,
  lucideTrendingUp,
  lucideTrophy,
} from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { TEXTOS } from '../../textos';
import { COLOR_DE_ESTADO } from '../../objetivos/estados';
import { EstadoObjetivo as Estado } from '../../objetivos/tipos';

/** El icono de cada estado, de la sección 4 de DESIGN.md. */
const ICONOS: Record<Estado, string> = {
  cumplido: 'lucideTrophy',
  por_delante: 'lucideTrendingUp',
  al_dia: 'lucideCheck',
  con_retraso: 'lucideClock',
  en_riesgo: 'lucideTriangleAlert',
  agotado: 'lucideCalendarX',
  sin_plazo: 'lucideInfinity',
  por_empezar: 'lucideCalendarClock',
};

/** La insignia que dice cómo va un objetivo. */
@Component({
  selector: 'app-estado-objetivo',
  imports: [HlmBadgeImports, NgIcon],
  viewProviders: [
    provideIcons({
      lucideCalendarClock,
      lucideCalendarX,
      lucideCheck,
      lucideClock,
      lucideInfinity,
      lucideTriangleAlert,
      lucideTrendingUp,
      lucideTrophy,
    }),
  ],
  template: `
    <span hlmBadge [style.color]="colores[estado()]">
      <ng-icon [name]="iconos[estado()]" />{{ textos[estado()] }}
    </span>
  `,
  styles: `
    :host {
      flex: none;
    }
  `,
})
export class EstadoObjetivo {
  readonly estado = input.required<Estado>();

  protected readonly textos = TEXTOS.objetivos.estados;
  protected readonly iconos = ICONOS;
  protected readonly colores = COLOR_DE_ESTADO;
}
