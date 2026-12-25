import { Directive, input } from '@angular/core';
import { BrnButton } from '@spartan-ng/brain/button';
import { classes } from '@spartan-ng/helm/utils';
import { cva, type VariantProps } from 'class-variance-authority';
import { injectBrnButtonConfig } from './hlm-button.token';

/** Los botones con canto bajan sus 4 px al pulsarlos y vuelven con rebote. */
const CANTO =
  'transition-[translate,box-shadow] duration-180 ease-(--muelle) active:enabled:translate-y-1 active:enabled:duration-30';

/** Generado por spartan/ui y adaptado a la sección 4 de DESIGN.md. */
export const buttonVariants = cva(
  'rounded-boton inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap select-none disabled:cursor-default disabled:opacity-50 [&_ng-icon]:text-base',
  {
    variants: {
      variant: {
        /** La acción principal. Una por apartado. */
        default: `${CANTO} bg-primary text-primary-foreground shadow-[0_4px_0_var(--primary-low)] active:enabled:shadow-[0_0_0_var(--primary-low)]`,
        outline: `${CANTO} bg-card text-foreground shadow-[0_4px_0_var(--border),0_0_0_1px_var(--border)] active:enabled:shadow-[0_0_0_var(--border),0_0_0_1px_var(--border)]`,
        destructive: `${CANTO} bg-destructive text-background shadow-[0_4px_0_color-mix(in_srgb,var(--destructive),black_30%)] active:enabled:shadow-[0_0_0_var(--destructive)]`,
        /** Las acciones secundarias de una tarjeta, sin canto. */
        ghost: 'text-primary hover:enabled:bg-muted',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3',
        icon: 'size-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;

@Directive({
  selector: 'button[hlmBtn], a[hlmBtn]',
  exportAs: 'hlmBtn',
  hostDirectives: [{ directive: BrnButton, inputs: ['disabled'] }],
  host: { 'data-slot': 'button' },
})
export class HlmButton {
  private readonly config = injectBrnButtonConfig();

  readonly variant = input<ButtonVariants['variant']>(this.config.variant);
  readonly size = input<ButtonVariants['size']>(this.config.size);

  constructor() {
    classes(() => buttonVariants({ variant: this.variant(), size: this.size() }));
  }
}
