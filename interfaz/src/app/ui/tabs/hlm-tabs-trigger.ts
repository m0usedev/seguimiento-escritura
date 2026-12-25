import { Directive, input } from '@angular/core';
import { BrnTabsTrigger } from '@spartan-ng/brain/tabs';
import { classes } from '@spartan-ng/helm/utils';

@Directive({
  selector: '[hlmTabsTrigger]',
  exportAs: 'hlmTabsTrigger',
  hostDirectives: [
    { directive: BrnTabsTrigger, inputs: ['brnTabsTrigger: hlmTabsTrigger', 'disabled'] },
  ],
  host: { 'data-slot': 'tabs-trigger' },
})
export class HlmTabsTrigger {
  readonly triggerFor = input.required<string>({ alias: 'hlmTabsTrigger' });

  constructor() {
    classes(
      () =>
        'text-muted-foreground data-active:text-foreground relative h-8 cursor-pointer rounded-md px-3 text-sm font-semibold whitespace-nowrap transition-colors',
    );
  }
}
