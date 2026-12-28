import { Component, ElementRef, input, viewChild } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import { TEXTOS } from '../../textos';

/** Cuántos ha habido, para que cada explicación tenga un `id` distinto. */
let cuantos = 0;

/**
 * Una «i» que explica lo que tiene al lado. Sale al poner el ratón encima, al llegar a ella
 * con el teclado o al pulsarla, y se va con Escape.
 *
 * El globo es un `popover` del navegador: se pinta por encima de todo y busca solo un sitio
 * en el que quepa.
 */
@Component({
  selector: 'app-info',
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideInfo })],
  template: `
    <button
      type="button"
      data-sonido="abrir"
      [attr.aria-label]="textos.queEs"
      [attr.aria-describedby]="id"
      (pointerenter)="abrir()"
      (pointerleave)="cerrar()"
      (focus)="abrir()"
      (blur)="cerrar()"
      (click)="abrir()"
      (keydown.escape)="cerrar()"
      #boton
    >
      <ng-icon name="lucideInfo" />
    </button>
    <span class="globo" popover="manual" role="tooltip" [id]="id" #globo>{{ texto() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      /* Se pulsa en 32 px, pero no separa las líneas entre las que está */
      margin: -8px 0;
    }
    button {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--radius);
      color: var(--muted-foreground);
      font-size: 14px;
      cursor: help;
    }
    button:is(:hover, :focus-visible) {
      color: var(--primary);
    }
    .globo {
      max-width: 304px;
      padding: 8px 12px;
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-line;
      pointer-events: none;
    }
  `,
})
export class Info {
  /** La explicación. Admite saltos de línea. */
  readonly texto = input.required<string>();

  protected readonly textos = TEXTOS.comun;
  protected readonly id = `info-${++cuantos}`;
  private readonly boton = viewChild.required<ElementRef<HTMLElement>>('boton');
  private readonly globo = viewChild.required<ElementRef<HTMLElement>>('globo');

  protected abrir(): void {
    // `source` dice al navegador junto a qué tiene que salir.
    const globo = this.globo().nativeElement;
    if (!globo.matches(':popover-open')) {
      globo.showPopover({ source: this.boton().nativeElement });
    }
  }

  protected cerrar(): void {
    this.globo().nativeElement.hidePopover();
  }
}
