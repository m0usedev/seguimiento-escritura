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
import { EstadoObjetivo as Estado } from './tipos';

/** El color y el icono de cada estado, de la sección 4 de DESIGN.md. */
const ASPECTO: Record<Estado, { icono: string; color: string }> = {
  cumplido: { icono: 'lucideTrophy', color: 'var(--prize)' },
  por_delante: { icono: 'lucideTrendingUp', color: 'var(--success)' },
  al_dia: { icono: 'lucideCheck', color: 'var(--primary)' },
  con_retraso: { icono: 'lucideClock', color: 'var(--warning)' },
  en_riesgo: { icono: 'lucideTriangleAlert', color: 'var(--destructive)' },
  agotado: { icono: 'lucideCalendarX', color: 'var(--muted-foreground)' },
  sin_plazo: { icono: 'lucideInfinity', color: 'var(--muted-foreground)' },
  por_empezar: { icono: 'lucideCalendarClock', color: 'var(--muted-foreground)' },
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
    <span hlmBadge [style.color]="aspecto[estado()].color">
      <ng-icon [name]="aspecto[estado()].icono" />{{ textos[estado()] }}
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
  protected readonly aspecto = ASPECTO;
}
