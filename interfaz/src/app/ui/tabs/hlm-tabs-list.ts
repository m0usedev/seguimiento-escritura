import { Directive } from '@angular/core';
import { BrnTabsList } from '@spartan-ng/brain/tabs';
import { classes } from '@spartan-ng/helm/utils';

/** La fila de pestañas. El fondo de la elegida lo pone `appIndicador`. */
@Directive({
  selector: '[hlmTabsList],hlm-tabs-list',
  exportAs: 'hlmTabsList',
  hostDirectives: [BrnTabsList],
  host: { 'data-slot': 'tabs-list' },
})
export class HlmTabsList {
  constructor() {
    classes(
      () => 'bg-muted rounded-boton [&_.luz]:bg-card relative inline-flex w-fit items-center p-1',
    );
  }
}
