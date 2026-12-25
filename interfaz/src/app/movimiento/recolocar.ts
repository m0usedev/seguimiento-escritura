import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { animar, quieto } from './animar';

/**
 * Hace que los elementos de una lista se deslicen a su sitio nuevo cuando algo cambia, en
 * vez de saltar. Es la técnica FLIP: recordar dónde estaba cada uno, medir dónde ha quedado
 * y animar la diferencia.
 *
 * El aviso del navegador llega después del cambio y antes de pintarlo, así que el salto no
 * se llega a ver. También avisa de la clase «sale», que Angular pone cuando ya ha terminado
 * de actualizar la página.
 */
@Directive({ selector: '[appRecolocar]' })
export class Recolocar {
  private readonly lista = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Dónde estaba cada elemento la última vez, medido desde el borde de la lista. */
  private sitios = new Map<HTMLElement, number>();
  private ancho = 0;
  /** Los que se están yendo. Angular les quita la clase «sale» justo antes de eliminarlos. */
  private readonly yendose = new WeakSet<HTMLElement>();

  constructor() {
    const observador = new MutationObserver(() => this.recolocar());
    observador.observe(this.lista, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }

  private recolocar(): void {
    const antes = this.sitios;
    const anchoAntes = this.ancho;
    this.sitios = this.medir();
    this.ancho = this.lista.clientWidth;
    // Si ha cambiado el tamaño de la ventana, cada cosa ya está donde tiene que estar.
    if (quieto() || this.ancho !== anchoAntes) return;
    for (const [elemento, sitio] of this.sitios) {
      const distancia = (antes.get(elemento) ?? sitio) - sitio;
      if (!distancia) continue;
      void animar(
        elemento,
        [{ transform: `translateY(${distancia}px)` }, { transform: 'none' }],
        460,
      );
    }
  }

  private medir(): Map<HTMLElement, number> {
    const elementos = [...this.lista.children] as HTMLElement[];
    for (const elemento of elementos) {
      if (elemento.classList.contains('sale')) {
        this.yendose.add(elemento);
      } else if (this.yendose.has(elemento)) {
        // Sin la clase volvería a ocupar su hueco un instante y empujaría a los demás.
        elemento.style.display = 'none';
      }
    }
    // El que se está yendo ya no ocupa sitio.
    const quedan = elementos.filter((elemento) => !this.yendose.has(elemento));
    return new Map(quedan.map((elemento) => [elemento, elemento.offsetTop]));
  }
}
