import { Component, computed, input } from '@angular/core';
import { conMillares } from '../formato';

/**
 * Una cifra de rodillos: cada dígito es una tira del 0 al 9 que se desliza, y solo giran
 * los que cambian. La tira la dibuja CSS, así que no añade elementos a la página.
 */
@Component({
  selector: 'app-cifra',
  template: `
    <span class="lector">{{ texto() }}</span>
    <span class="rodillos" aria-hidden="true">
      @for (caracter of caracteres(); track caracter.lugar) {
        @if (caracter.esDigito) {
          <span class="digito" [style.--d]="caracter.valor"></span>
        } @else {
          <span [attr.data-signo]="caracter.valor"></span>
        }
      }
    </span>
  `,
  styles: `
    .rodillos {
      display: inline-flex;
      font-variant-numeric: tabular-nums;
      line-height: 1.15;
      vertical-align: bottom;
    }
    .digito {
      position: relative;
      overflow: clip;
    }
    /* Un cero invisible da el ancho y el alto */
    .digito::before {
      content: '0';
      visibility: hidden;
    }
    .digito::after {
      content: '0\\A 1\\A 2\\A 3\\A 4\\A 5\\A 6\\A 7\\A 8\\A 9';
      position: absolute;
      inset: 0 auto auto 0;
      white-space: pre;
      transform: translateY(calc(var(--d) * -10%));
      transition: transform var(--giro, 600ms) var(--firme);
    }
    [data-signo]::before {
      content: attr(data-signo);
    }
  `,
})
export class Cifra {
  readonly valor = input.required<number>();

  protected readonly texto = computed(() => conMillares(this.valor()));

  /**
   * Los caracteres con su lugar contado desde la derecha. Así, al pasar de 99 a 100, las
   * unidades siguen siendo las mismas unidades.
   */
  protected readonly caracteres = computed(() => {
    const caracteres = [...this.texto()];
    return caracteres.map((valor, i) => ({
      valor,
      esDigito: valor >= '0' && valor <= '9',
      lugar: caracteres.length - i,
    }));
  });
}
