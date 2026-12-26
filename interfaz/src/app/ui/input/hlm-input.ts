import { Directive } from '@angular/core';
import { BrnInput } from '@spartan-ng/brain/input';
import { classes } from '@spartan-ng/helm/utils';

/**
 * Un campo de texto, de número, de fecha, una lista o un área de texto. Generado por
 * spartan/ui y adaptado: es el campo de siempre del navegador, con nuestro aspecto, para
 * que los formularios se lean con `FormData`.
 */
@Directive({
  selector: 'input[hlmInput], select[hlmInput], textarea[hlmInput]',
  exportAs: 'hlmInput',
  hostDirectives: [{ directive: BrnInput, inputs: ['id'] }],
  host: { 'data-slot': 'input' },
})
export class HlmInput {
  constructor() {
    classes(
      () =>
        'border-input bg-card text-foreground placeholder:text-muted-foreground rounded-boton h-9 w-full min-w-0 border px-3 py-1 text-sm disabled:opacity-50 [&[type=color]]:w-14 [&[type=color]]:p-1 [&:is(textarea)]:h-auto [&:is(textarea)]:resize-y [&:is(textarea)]:py-2',
    );
  }
}
