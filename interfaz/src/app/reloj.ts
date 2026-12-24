import { Signal, computed, effect, signal } from '@angular/core';
import { VistaSesion } from './nucleo.service';

/**
 * Segundos trabajados, que avanzan solos. Se crea dentro de un componente.
 *
 * El núcleo solo dice desde qué hora hay que contar. Aquí se mira el reloj una vez por
 * segundo, y únicamente mientras el tiempo corre.
 */
export function relojDe(sesion: Signal<VistaSesion>): Signal<number> {
  const ahora = signal(segundosAhora());
  // Aparte, para que un cambio de palabras no reinicie el temporizador.
  const desde = computed(() => sesion().corre_desde);

  effect((alTerminar) => {
    if (desde() === null) return;
    ahora.set(segundosAhora());
    const temporizador = setInterval(() => ahora.set(segundosAhora()), 1000);
    alTerminar(() => clearInterval(temporizador));
  });

  return computed(() => {
    const inicio = desde();
    return inicio === null ? sesion().trabajado_s : Math.max(0, ahora() - inicio);
  });
}

function segundosAhora(): number {
  return Math.floor(Date.now() / 1000);
}
