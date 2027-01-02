import { Component, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCopy, lucidePencil, lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { rellenar } from '../../formato';
import { TEXTOS } from '../../textos';

/** Configurar, duplicar y borrar una tarjeta del panel. */
@Component({
  selector: 'app-botones-tarjeta',
  imports: [HlmButtonImports, NgIcon],
  viewProviders: [provideIcons({ lucideCopy, lucidePencil, lucideTrash2 })],
  template: `
    <button
      type="button"
      hlmBtn
      variant="ghost"
      size="icon"
      data-sonido="abrir"
      [attr.aria-label]="con(textos.configurar)"
      [title]="con(textos.configurar)"
      (click)="configurar.emit()"
    >
      <ng-icon name="lucidePencil" />
    </button>
    <button
      type="button"
      hlmBtn
      variant="ghost"
      size="icon"
      data-sonido="abrir"
      [attr.aria-label]="con(textos.duplicar)"
      [title]="con(textos.duplicar)"
      (click)="duplicar.emit()"
    >
      <ng-icon name="lucideCopy" />
    </button>
    <button
      type="button"
      hlmBtn
      variant="ghost"
      size="icon"
      data-sonido="quitar"
      [attr.aria-label]="con(textos.borrar)"
      [title]="con(textos.borrar)"
      (click)="borrar.emit()"
    >
      <ng-icon name="lucideTrash2" />
    </button>
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
    }
  `,
})
export class BotonesTarjeta {
  readonly nombre = input.required<string>();
  readonly configurar = output();
  readonly duplicar = output();
  readonly borrar = output();

  protected readonly textos = TEXTOS.panel;

  protected con(texto: string): string {
    return rellenar(texto, { nombre: this.nombre() });
  }
}
