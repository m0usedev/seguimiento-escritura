import { DestroyRef, Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';
import { animar } from './animar';

/** Lo que ocupa algo dentro de su contenedor: lo que hay que recortar por cada lado. */
type Recorte = [arriba: number, derecha: number, abajo: number, izquierda: number];

/**
 * Pinta el fondo del botón elegido y lo desliza hasta el siguiente.
 *
 * Es una capa de color que ocupa todo el contenedor y se recorta. A mitad de camino cubre
 * el botón de salida y el de llegada: por eso parece que se estira y se recoge.
 */
@Directive({ selector: '[appIndicador]' })
export class Indicador {
  /** Lo elegido. Cada vez que cambia, el fondo se mueve. */
  readonly elegido = input.required<string>({ alias: 'appIndicador' });

  private readonly contenedor = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly luz = document.createElement('span');
  private anterior: Recorte | null = null;

  constructor() {
    this.luz.className = 'luz';
    this.contenedor.prepend(this.luz);
    afterRenderEffect(() => {
      this.elegido();
      this.colocar(true);
    });
    // Al cambiar el tamaño de la ventana se recoloca, sin deslizarse.
    const observador = new ResizeObserver(() => this.colocar(false));
    observador.observe(this.contenedor);
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }

  private colocar(deslizar: boolean): void {
    const boton = this.contenedor.querySelector<HTMLElement>(
      '[aria-current="page"], [data-state="active"]',
    );
    if (!boton) return;
    const { offsetTop, offsetLeft, offsetWidth, offsetHeight } = boton;
    const nuevo: Recorte = [
      offsetTop,
      this.contenedor.clientWidth - offsetLeft - offsetWidth,
      this.contenedor.clientHeight - offsetTop - offsetHeight,
      offsetLeft,
    ];
    const antes = this.anterior ?? nuevo;
    this.anterior = nuevo;
    this.luz.style.clipPath = recortar(nuevo);
    if (!deslizar || String(antes) === String(nuevo)) return;

    const losDos = antes.map((lado, i) => Math.min(lado, nuevo[i])) as Recorte;
    void animar(
      this.luz,
      [
        { clipPath: recortar(antes), easing: 'ease-in-out' },
        { clipPath: recortar(losDos), offset: 0.36, easing: 'cubic-bezier(0.2, 1.5, 0.4, 1)' },
        { clipPath: recortar(nuevo) },
      ],
      340,
      'linear',
    );
  }
}

function recortar(lados: Recorte): string {
  return `inset(${lados.map((lado) => `${lado}px`).join(' ')} round var(--radius))`;
}
