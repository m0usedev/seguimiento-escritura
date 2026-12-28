import { Component, computed, input, linkedSignal } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares } from '../../formato';
import { TEXTOS } from '../../textos';
import { Campo, FichaSesion } from '../datos.service';
import { nombreDeCampo } from '../formularios';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';

/**
 * La nota, las etiquetas, los campos propios y el total de una sesión, sin el formulario que los rodea.
 * Se leen al enviarlo con `leerCierre`.
 */
@Component({
  selector: 'app-campos-cierre',
  imports: [HlmInputImports, SelectorEtiquetas],
  template: `
    <label class="campo entero">
      {{ textos.nota }}
      <textarea hlmInput name="nota" rows="3" maxlength="4000">{{ ficha().nota }}</textarea>
    </label>
    <app-selector-etiquetas
      [titulo]="comun.etiquetas"
      [proyecto]="proyecto()"
      [marcadas]="ficha().etiquetas"
      (cambio)="marcadas.set($event)"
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
  /** Su proyecto, que en el historial se puede cambiar. */
  readonly proyecto = input.required<number>();
  /** Los campos propios de ese proyecto. */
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
  protected readonly marcadas = linkedSignal(() => this.ficha().etiquetas);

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
}
