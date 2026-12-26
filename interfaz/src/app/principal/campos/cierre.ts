import { Component, input } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares } from '../../formato';
import { TEXTOS } from '../../textos';
import { Etiqueta, FichaSesion } from '../datos.service';
import { Casillas } from './casillas';

/**
 * La nota, las etiquetas y el total de una sesión, sin el formulario que los rodea.
 * Se leen al enviarlo con `leerCierre`.
 */
@Component({
  selector: 'app-campos-cierre',
  imports: [Casillas, HlmInputImports],
  template: `
    <label class="campo entero">
      {{ textos.nota }}
      <textarea hlmInput name="nota" rows="3" maxlength="4000">{{ ficha().nota }}</textarea>
    </label>
    <app-casillas
      campo="etiquetas"
      [titulo]="comun.etiquetas"
      [elementos]="etiquetas()"
      [marcados]="ficha().etiquetas"
    />
    <label class="campo">
      {{ textos.total }}
      <input
        hlmInput
        name="total"
        type="number"
        min="0"
        step="1"
        [placeholder]="conMillares(total())"
      />
    </label>
    <p class="ayuda">{{ ayuda() }}</p>
  `,
  styles: `
    /* Sus campos se colocan como si estuvieran directamente en el formulario */
    :host {
      display: contents;
    }
  `,
})
export class CamposCierre {
  readonly ficha = input.required<FichaSesion>();
  readonly etiquetas = input.required<readonly Etiqueta[]>();
  /** Total del proyecto según la aplicación. */
  readonly total = input.required<number>();
  /** Explica de qué momento es el total. */
  readonly ayuda = input.required<string>();

  protected readonly textos = TEXTOS.cierre;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
}
