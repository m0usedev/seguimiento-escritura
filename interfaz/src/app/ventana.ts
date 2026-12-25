import { Signal, effect } from '@angular/core';
import { FIRME, MUELLE } from './movimiento/muelles';
import { Preferencias } from './preferencias.service';

/**
 * Prepara lo común a las dos ventanas: el tema, los muelles y el movimiento reducido. Se
 * llama al construir el componente raíz.
 */
export function prepararVentana(esPrincipal: boolean, preferencias: Signal<Preferencias>): void {
  const raiz = document.documentElement;
  raiz.style.setProperty('--firme', FIRME);
  raiz.style.setProperty('--muelle', MUELLE);

  // El widget es oscuro siempre. La ventana principal sigue el tema de Windows.
  const oscuro = matchMedia('(prefers-color-scheme: dark)');
  const ponerTema = () => raiz.classList.toggle('dark', !esPrincipal || oscuro.matches);
  oscuro.addEventListener('change', ponerTema);
  ponerTema();

  // Basta con que lo pida Windows o los ajustes de la aplicación.
  const reducido = matchMedia('(prefers-reduced-motion: reduce)');
  const ponerMovimiento = () =>
    raiz.classList.toggle('quieto', reducido.matches || preferencias().reducir_movimiento);
  reducido.addEventListener('change', ponerMovimiento);
  effect(ponerMovimiento);
}

/**
 * Carga la hoja de estilos de la ventana principal, que el widget no necesita. Espera a
 * que llegue para no enseñar la ventana a medio pintar.
 */
export function cargarEstilosPrincipal(): Promise<void> {
  return new Promise((listo) => {
    const hoja = document.createElement('link');
    hoja.rel = 'stylesheet';
    hoja.href = 'principal.css';
    hoja.addEventListener('load', () => listo());
    hoja.addEventListener('error', () => {
      // Sin ella la ventana se ve fea, pero funciona.
      console.error('No se ha podido cargar principal.css');
      listo();
    });
    document.head.append(hoja);
  });
}
