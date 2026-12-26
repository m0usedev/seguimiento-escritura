import { Component, inject, signal } from '@angular/core';
import { PreferenciasService } from './preferencias.service';
import { Principal } from './cual-principal';
import { VENTANA, cargarEstilosPrincipal, prepararVentana } from './ventana';
import { Widget } from './widget/widget';

/**
 * Componente raíz. Las dos ventanas cargan la misma página (ver `VENTANA`). `@defer` deja la ventana principal en un archivo aparte que el widget no carga.
 */
@Component({
  selector: 'app-root',
  imports: [Principal, Widget],
  template: `
    @if (esPrincipal) {
      @defer (when lista()) {
        <app-principal />
      }
    } @else if (lista()) {
      <app-widget />
    }
  `,
})
export class App {
  private readonly ventana = inject(VENTANA);
  protected readonly esPrincipal = this.ventana === 'principal';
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
