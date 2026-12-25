import { Component, ElementRef, inject, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBookOpen,
  lucideClock,
  lucidePictureInPicture2,
  lucideSlidersHorizontal,
  lucideTrash2,
} from '@ng-icons/lucide';
import { Indicador } from '../../movimiento/indicador';
import { TEXTOS } from '../../textos';

/** Los apartados, de arriba abajo. */
export const APARTADOS = ['sesiones', 'proyectos', 'papelera', 'ajustes'] as const;
export type Apartado = (typeof APARTADOS)[number];

const ICONOS: Record<Apartado, string> = {
  sesiones: 'lucideClock',
  proyectos: 'lucideBookOpen',
  papelera: 'lucideTrash2',
  ajustes: 'lucideSlidersHorizontal',
};

/**
 * Los apartados de la ventana, que también se recorren con las flechas del teclado, y al pie
 * el botón que muestra u oculta el widget.
 */
@Component({
  selector: 'app-barra-lateral',
  imports: [Indicador, NgIcon],
  viewProviders: [
    provideIcons({
      lucideBookOpen,
      lucideClock,
      lucidePictureInPicture2,
      lucideSlidersHorizontal,
      lucideTrash2,
    }),
  ],
  templateUrl: './barra-lateral.html',
  styleUrl: './barra-lateral.css',
})
export class BarraLateral {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly actual = input.required<Apartado>();
  readonly ir = output<Apartado>();
  /** Si el widget está abierto. */
  readonly conWidget = input.required<boolean>();
  /** Se ha pedido mostrarlo o, si ya está, quitarlo. */
  readonly alternarWidget = output();

  protected readonly textos = TEXTOS.principal;
  protected readonly apartados = APARTADOS;
  protected readonly iconos = ICONOS;

  /** Pasa al apartado anterior o al siguiente, y del último al primero. */
  protected mover(suceso: Event, pasos: number): void {
    suceso.preventDefault();
    const lugar = APARTADOS.indexOf(this.actual()) + pasos;
    const destino = APARTADOS[(lugar + APARTADOS.length) % APARTADOS.length];
    this.ir.emit(destino);
    this.elemento.querySelector<HTMLElement>(`[data-apartado=${destino}]`)?.focus();
  }
}
