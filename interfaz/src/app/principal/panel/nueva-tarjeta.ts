import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendarDays, lucideChartColumn, lucidePlus } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { TEXTOS } from '../../textos';
import { Clase } from './tipos';

/**
 * El botón para añadir algo al panel. Pregunta si un calendario o una gráfica en un globo del
 * navegador, que se cierra solo con Escape o al pulsar fuera.
 */
@Component({
  selector: 'app-nueva-tarjeta',
  imports: [HlmButtonImports, NgIcon],
  viewProviders: [provideIcons({ lucideCalendarDays, lucideChartColumn, lucidePlus })],
  template: `
    <button
      type="button"
      hlmBtn
      data-sonido="abrir"
      aria-haspopup="true"
      [disabled]="apagado()"
      (click)="abrir()"
      #boton
    >
      <ng-icon name="lucidePlus" />
      {{ textos.boton }}
    </button>
    <div class="globo" popover="auto" #globo>
      <button type="button" data-sonido="abrir" (click)="elegir('calendario')">
        <ng-icon name="lucideCalendarDays" />
        <span>{{ textos.calendario }}</span>
        <span class="ayuda">{{ textos.deCalendario }}</span>
      </button>
      <button type="button" data-sonido="abrir" (click)="elegir('grafica')">
        <ng-icon name="lucideChartColumn" />
        <span>{{ textos.grafica }}</span>
        <span class="ayuda">{{ textos.deGrafica }}</span>
      </button>
    </div>
  `,
  styles: `
    .globo {
      width: 304px;
      padding: 8px;
    }
    .globo > button {
      display: grid;
      grid-template-columns: 24px 1fr;
      align-items: center;
      width: 100%;
      padding: 8px;
      border-radius: var(--radius);
      text-align: left;
      cursor: pointer;
    }
    .globo > button:is(:hover, :focus-visible) {
      background: color-mix(in srgb, var(--primary) 10%, transparent);
    }
    .globo .ayuda {
      grid-column: 2;
    }
  `,
})
export class NuevaTarjeta {
  readonly apagado = input(false);
  readonly elegida = output<Clase>();

  protected readonly textos = TEXTOS.panel.nuevo;
  private readonly boton = viewChild.required<ElementRef<HTMLElement>>('boton');
  private readonly globo = viewChild.required<ElementRef<HTMLElement>>('globo');

  protected abrir(): void {
    const globo = this.globo().nativeElement;
    // `source` dice al navegador junto a qué tiene que salir.
    globo.showPopover({ source: this.boton().nativeElement });
    globo.querySelector('button')?.focus();
  }

  protected elegir(clase: Clase): void {
    this.globo().nativeElement.hidePopover();
    this.elegida.emit(clase);
  }
}
