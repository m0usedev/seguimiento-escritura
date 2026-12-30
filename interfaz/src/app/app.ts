import { Component, inject, signal } from '@angular/core';
import { PreferenciasService } from './preferencias.service';
import { Principal } from './cual-principal';
import { NOMBRE_VENTANA, VENTANA, cargarEstilosPrincipal, prepararVentana } from './ventana';
import { Widget } from './widget/widget';
import { WidgetObjetivos } from './widget-objetivos/widget-objetivos';

/**
 * Componente raíz. Todas las ventanas cargan la misma página (ver `VENTANA`). `@defer` deja la principal y los
 * widgets de objetivos en archivos aparte, que el widget de la sesión no carga.
 */
@Component({
  selector: 'app-root',
  imports: [Principal, Widget, WidgetObjetivos],
  template: `
    @if (esPrincipal) {
      @defer (when lista()) {
        <app-principal />
      }
    } @else if (!esDeSesion) {
      @defer (when lista()) {
        <app-widget-objetivos />
      }
    } @else if (lista()) {
      <app-widget />
    }
  `,
})
export class App {
  private readonly ventana = inject(VENTANA);
  protected readonly esPrincipal = this.ventana === 'principal';
  protected readonly esDeSesion = inject(NOMBRE_VENTANA) === 'widget';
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
