import { Injectable, effect, inject } from '@angular/core';
import { NucleoService } from './nucleo.service';

/** Cuánto se ignora el teclado al dar una noticia, y cuánto más con cada tecla. */
const SIN_TECLADO = 1_500;
const TRAS_CADA_TECLA = 800;

/**
 * Al interrumpir una sesión, una de las ventanas recibe el foco a mitad de una palabra. Las
 * teclas que ya venían de camino no deben pulsar un botón ni escribirse en un campo.
 */
@Injectable({ providedIn: 'root' })
export class FrenoTeclado {
  /** Hasta cuándo se ignora el teclado. */
  private hasta = 0;

  constructor() {
    const { sesion } = inject(NucleoService);
    let cumplida = false;
    effect(() => {
      // La sesión cambia por más motivos: solo cuenta el momento en que se cumple.
      const antes = cumplida;
      cumplida = sesion().cumplida;
      if (cumplida && !antes) this.hasta = Date.now() + SIN_TECLADO;
    });
  }

  /** Para la tecla si toca ignorarla, y devuelve si lo ha hecho. */
  frenar(suceso: Event): boolean {
    const ahora = Date.now();
    if (ahora >= this.hasta) return false;
    suceso.preventDefault();
    this.hasta = Math.max(this.hasta, ahora + TRAS_CADA_TECLA);
    return true;
  }
}
