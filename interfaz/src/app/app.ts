import { Component, inject, signal } from '@angular/core';
import { PreferenciasService } from './preferencias.service';
import { Principal } from './cual-principal';
import { cargarEstilosPrincipal, prepararVentana } from './ventana';
import { Widget } from './widget/widget';

/**
 * Componente raíz. Las dos ventanas cargan la misma página, y Rust indica con «#principal»
 * cuál es. `@defer` deja la ventana principal en un archivo aparte que el widget no carga.
 */
@Component({
  selector: 'app-root',
  imports: [Principal, Widget],
  template: `
    @if (esPrincipal) {
      @defer (when estilosListos()) {
        <app-principal />
      }
    } @else {
      <app-widget />
    }
  `,
})
export class App {
  protected readonly esPrincipal = location.hash === '#principal';
  protected readonly estilosListos = signal(false);

  constructor() {
    const preferencias = inject(PreferenciasService);
    prepararVentana(this.esPrincipal, preferencias.actuales);
    // Si falla, la ventana funciona igual, pero sin sonidos.
    preferencias.conectar().catch((error: unknown) => console.error(error));
    if (this.esPrincipal) {
      void cargarEstilosPrincipal().then(() => this.estilosListos.set(true));
    }
  }
}
