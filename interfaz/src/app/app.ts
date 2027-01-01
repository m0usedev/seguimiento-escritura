import { Component, inject, signal } from '@angular/core';
import { PreferenciasService } from './preferencias.service';
import { Logros } from './logros/logros';
import { Principal } from './cual-principal';
import { SON_LOGROS, VENTANA, cargarEstilosPrincipal, prepararVentana } from './ventana';
import { Widget } from './widget/widget';

/**
 * Componente raíz. Todas las ventanas cargan la misma página (ver `VENTANA`). `@defer` deja la
 * principal y los logros en archivos aparte, que el widget no carga.
 */
@Component({
  selector: 'app-root',
  imports: [Logros, Principal, Widget],
  template: `
    @if (esPrincipal) {
      @defer (when lista()) {
        <app-principal />
      }
    } @else if (sonLogros) {
      @defer (when lista()) {
        <app-logros />
      }
    } @else if (lista()) {
      <app-widget />
    }
  `,
})
export class App {
  private readonly ventana = inject(VENTANA);
  protected readonly esPrincipal = this.ventana === 'principal';
  protected readonly sonLogros = inject(SON_LOGROS);
  /** Las ventanas esperan a tener su aspecto y sus sonidos, para no cambiar de golpe. */
  protected readonly lista = signal(false);

  constructor() {
    const preferencias = inject(PreferenciasService);
    prepararVentana(this.ventana, preferencias.actuales);
    // Si falla, la ventana funciona igual, pero sin sonidos y con el aspecto de fábrica.
    const conectadas = preferencias.conectar().catch((error: unknown) => console.error(error));
    const estilos = this.esPrincipal ? cargarEstilosPrincipal() : undefined;
    void Promise.all([estilos, conectadas]).then(() => this.lista.set(true));
  }
}
