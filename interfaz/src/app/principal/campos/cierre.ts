import { Component, computed, input, linkedSignal } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares } from '../../formato';
import { TEXTOS } from '../../textos';
import { Campo, Etiqueta, FichaSesion } from '../datos.service';
import { nombreDeCampo } from '../formularios';
import { Casillas } from './casillas';

/**
 * La nota, las etiquetas, los campos propios y el total de una sesión, sin el formulario que los rodea.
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
      (change)="marcar($event)"
    />
    @for (campo of visibles(); track campo.id) {
      <label class="campo">
        {{ campo.nombre }}
        <input
          hlmInput
          type="number"
          min="0"
          step="1"
          [name]="nombreDeCampo(campo.id)"
          [value]="valorDe(campo.id) ?? ''"
        />
      </label>
    }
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
  /** Los campos propios de su proyecto. */
  readonly campos = input.required<readonly Campo[]>();
  /** Total del proyecto según la aplicación. */
  readonly total = input.required<number>();
  /** Explica de qué momento es el total. */
  readonly ayuda = input.required<string>();

  protected readonly textos = TEXTOS.cierre;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly nombreDeCampo = nombreDeCampo;

  /** Las etiquetas marcadas ahora mismo, que deciden qué campos salen. */
  private readonly marcadas = linkedSignal(() => this.ficha().etiquetas);

  /** Los que tocan con esas etiquetas. Uno ya apuntado sale siempre, para no perderlo. */
  protected readonly visibles = computed(() =>
    this.campos().filter(
      ({ id, etiquetas }) =>
        !etiquetas.length ||
        etiquetas.some((etiqueta) => this.marcadas().includes(etiqueta)) ||
        this.valorDe(id) !== undefined,
    ),
  );

  /** Lo que ya estaba apuntado en un campo. */
  protected valorDe(campo: number): number | undefined {
    return this.ficha().campos.find((apuntado) => apuntado.campo === campo)?.valor;
  }

  protected marcar(suceso: Event): void {
    const casilla = suceso.target as HTMLInputElement;
    const id = Number(casilla.value);
    this.marcadas.update((antes) =>
      casilla.checked ? [...antes, id] : antes.filter((otra) => otra !== id),
    );
  }
}
