import { Component } from '@angular/core';
import { Principal } from './principal/principal';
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
      @defer (on immediate) {
        <app-principal />
      }
    } @else {
      <app-widget />
    }
  `,
})
export class App {
  protected readonly esPrincipal = location.hash === '#principal';
}
