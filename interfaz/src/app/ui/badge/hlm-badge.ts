import { Directive } from '@angular/core';
import { classes } from '@spartan-ng/helm/utils';

/** Una insignia, como «En uso». Generada por spartan/ui y reducida a lo que se usa. */
@Directive({
  selector: '[hlmBadge],hlm-badge',
  exportAs: 'hlmBadge',
  host: { 'data-slot': 'badge' },
})
export class HlmBadge {
  constructor() {
    classes(
      () =>
        'text-primary inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-semibold whitespace-nowrap ring-1 ring-current',
    );
  }
}
