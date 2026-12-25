import { Component } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert } from '@ng-icons/lucide';
import { BrnSonnerImports } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';

/**
 * Los avisos que salen abajo a la derecha. Generado por spartan/ui y reducido a lo que se
 * usa: un texto, un botón para deshacer y los fallos.
 */
@Component({
  selector: 'hlm-toaster',
  imports: [BrnSonnerImports, HlmButtonImports, NgIcon],
  viewProviders: [provideIcons({ lucideTriangleAlert })],
  template: `
    <brn-sonner-toaster position="bottom-right" [style]="colores">
      <ng-template #errorIcon>
        <ng-icon name="lucideTriangleAlert" class="text-destructive text-base" />
      </ng-template>
      <button
        *brnToastAction="let accion"
        type="button"
        hlmBtn
        size="sm"
        variant="outline"
        class="ml-auto"
        data-sonido="volver"
        (click)="accion.onClick($event)"
      >
        {{ accion.label }}
      </button>
    </brn-sonner-toaster>
  `,
})
export class HlmToaster {
  protected readonly colores = {
    '--normal-bg': 'var(--card)',
    '--normal-text': 'var(--foreground)',
    '--normal-border': 'var(--border)',
    '--border-radius': 'var(--radius-card)',
    'font-family': 'inherit',
  };
}
