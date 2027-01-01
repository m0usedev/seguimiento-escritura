import { InjectionToken, Signal, effect } from '@angular/core';
import { FIRME, MUELLE } from './movimiento/muelles';
import { Preferencias, Ventana } from './preferencias.service';

/**
 * En qué ventana se está. Rust lo indica con «#principal» en la dirección. Los logros cuentan
 * como el widget: tienen su tema, su movimiento y su volumen.
 */
export const VENTANA = new InjectionToken<Ventana>('ventana', {
  providedIn: 'root',
  factory: () => (location.hash === '#principal' ? 'principal' : 'widget'),
});

/** Si es la ventana de los logros, que Rust abre con «#logros». */
export const SON_LOGROS = new InjectionToken<boolean>('logros', {
  providedIn: 'root',
  factory: () => location.hash === '#logros',
});

/**
 * Prepara lo común a las dos ventanas: el tema, los muelles y el movimiento reducido. Se
 * llama al construir el componente raíz.
 */
export function prepararVentana(ventana: Ventana, preferencias: Signal<Preferencias>): void {
  const raiz = document.documentElement;
  raiz.dataset['ventana'] = ventana;
  raiz.style.setProperty('--firme', FIRME);
  raiz.style.setProperty('--muelle', MUELLE);

  // Cada ventana tiene su tema en los ajustes, que puede ser el de Windows.
  const oscuro = matchMedia('(prefers-color-scheme: dark)');
  const ponerTema = () => {
    const tema = preferencias()[`tema_${ventana}`];
    raiz.classList.toggle('dark', tema === 'sistema' ? oscuro.matches : tema === 'oscuro');
  };
  oscuro.addEventListener('change', ponerTema);
  effect(ponerTema);

  // Basta con que lo pida Windows o los ajustes de la aplicación.
  const reducido = matchMedia('(prefers-reduced-motion: reduce)');
  const ponerMovimiento = () =>
    raiz.classList.toggle(
      'quieto',
      reducido.matches || preferencias()[`reducir_movimiento_${ventana}`],
    );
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
