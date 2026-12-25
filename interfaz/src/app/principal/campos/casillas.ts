import { Component, input } from '@angular/core';

/** Una lista de casillas dentro de un formulario. No enseña nada si está vacía. */
@Component({
  selector: 'app-casillas',
  template: `
    @if (elementos().length) {
      <fieldset>
        <legend class="rotulo">{{ titulo() }}</legend>
        @for (elemento of elementos(); track elemento.id) {
          <label class="casilla">
            <input
              type="checkbox"
              [name]="campo()"
              [value]="elemento.id"
              [checked]="marcados().includes(elemento.id)"
            />
            {{ elemento.nombre }}
          </label>
        }
      </fieldset>
    }
  `,
  styles: `
    :host {
      flex-basis: 100%;
    }
    fieldset {
      display: flex;
      flex-wrap: wrap;
      gap: 0 20px;
    }
  `,
})
export class Casillas {
  readonly titulo = input.required<string>();
  /** Nombre del campo con el que se lee el formulario. */
  readonly campo = input.required<string>();
  readonly elementos = input.required<readonly { id: number; nombre: string }[]>();
  readonly marcados = input.required<readonly number[]>();
}
