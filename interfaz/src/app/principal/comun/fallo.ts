import { Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert } from '@ng-icons/lucide';
import { TEXTOS } from '../../textos';

/** Explica un error: qué ha pasado, si se ha perdido algo y qué hacer. */
@Component({
  selector: 'app-fallo',
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideTriangleAlert })],
  template: `
    @if (texto(); as texto) {
      <p role="alert">
        <ng-icon name="lucideTriangleAlert" />
        <span>{{ texto }} {{ consejo() }}</span>
      </p>
    }
  `,
  styles: `
    /* Sin texto no ocupa sitio: en un formulario dejaría un hueco */
    :host:empty {
      display: none;
    }
    p {
      margin-bottom: 16px;
      user-select: text;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 12px 16px;
      border-radius: var(--radius);
      background: var(--card);
      box-shadow: inset 0 0 0 1px var(--destructive);
    }
    ng-icon {
      flex: none;
      margin-top: 2px;
      color: var(--destructive);
      font-size: 16px;
    }
  `,
})
export class Fallo {
  /** Lo que ha dicho el núcleo. Sin texto no se enseña nada. */
  readonly texto = input.required<string | null>();

  /** Qué hacer ahora. */
  readonly consejo = input<string>(TEXTOS.comun.trasUnFallo);
}
