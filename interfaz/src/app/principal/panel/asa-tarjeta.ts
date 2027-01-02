import { Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideGripVertical } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { rellenar } from '../../formato';
import { TEXTOS } from '../../textos';

/** El asa de puntos por la que se coge una tarjeta del panel. También se mueve con las flechas. */
@Component({
  selector: 'app-asa-tarjeta',
  imports: [HlmButtonImports, NgIcon],
  viewProviders: [provideIcons({ lucideGripVertical })],
  template: `
    <button
      type="button"
      hlmBtn
      variant="ghost"
      size="icon"
      class="asa"
      data-sonido="ninguno"
      [attr.aria-label]="rotulo()"
      [title]="rotulo()"
      (keydown)="tecla.emit($event)"
    >
      <ng-icon name="lucideGripVertical" />
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }
    .asa {
      flex: none;
      width: 24px;
      cursor: grab;
      touch-action: none;
    }
  `,
})
export class AsaTarjeta {
  readonly nombre = input.required<string>();
  readonly tecla = output<KeyboardEvent>();

  protected readonly rotulo = computed(() =>
    rellenar(TEXTOS.panel.mover, { nombre: this.nombre() }),
  );
}
