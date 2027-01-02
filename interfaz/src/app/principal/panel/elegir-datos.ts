import { Component, computed, input } from '@angular/core';
import { TEXTOS } from '../../textos';
import { Campo, Proyecto } from '../datos.service';
import { DATOS } from './resumir';
import { Dato, DatoDeTramo } from './tipos';

/**
 * Qué datos se enseñan junto a algo del panel. Va dentro de un formulario, y lo marcado se lee
 * con `leerDatos`. Sirve igual para cualquier cosa que los enseñe.
 */
@Component({
  selector: 'app-elegir-datos',
  template: `
    <fieldset>
      <legend class="rotulo">{{ textos.titulo }}</legend>
      <p class="ayuda">{{ textos.ayuda }}</p>
      <div class="opciones">
        @for (dato of datos; track dato) {
          <label class="casilla">
            <input type="checkbox" [name]="'dato_' + dato" [checked]="marcado(dato)" />
            {{ textos.nombres[dato] }}
          </label>
        }
        @for (campo of propios(); track campo.id) {
          <label class="casilla">
            <input
              type="checkbox"
              [name]="'dato_campo_' + campo.id"
              [checked]="marcado('campo', campo.id)"
            />
            {{ campo.nombre }}
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    :host {
      flex-basis: 100%;
      min-width: 0;
    }
    .opciones {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(208px, 1fr));
      gap: 0 16px;
      margin-top: 4px;
    }
  `,
})
export class ElegirDatos {
  /** Los que están marcados al abrirlo. */
  readonly elegidos = input.required<readonly DatoDeTramo[]>();
  readonly campos = input.required<readonly Campo[]>();
  readonly proyectos = input.required<readonly Proyecto[]>();

  protected readonly textos = TEXTOS.panel.datos;
  protected readonly datos = DATOS;
  /** Los campos propios, con el proyecto del que son. */
  protected readonly propios = computed(() =>
    this.campos().map(({ id, nombre, proyecto_id }) => {
      const proyecto = this.proyectos().find((uno) => uno.id === proyecto_id);
      return { id, nombre: proyecto ? `${nombre} · ${proyecto.nombre}` : nombre };
    }),
  );

  protected marcado(dato: Dato, campo: number | null = null): boolean {
    return this.elegidos().some((uno) => uno.dato === dato && uno.campo === campo);
  }
}

/**
 * Los datos marcados en un formulario, en el orden en el que se enseñan. Los de un campo que
 * está en la papelera no se pueden marcar ni quitar: se quedan como estaban en `antes`.
 */
export function leerDatos(
  formulario: FormData,
  campos: readonly Campo[],
  antes: readonly DatoDeTramo[],
): DatoDeTramo[] {
  const perdidos = antes.filter(
    ({ campo }) => campo !== null && !campos.some(({ id }) => id === campo),
  );
  const marcados = DATOS.filter((dato) => formulario.has(`dato_${dato}`));
  const listas: readonly Dato[] = ['proyectos', 'etiquetas', 'plantillas'];
  const sin = (dato: Dato): DatoDeTramo => ({ dato, campo: null });
  return [
    ...marcados.filter((dato) => !listas.includes(dato)).map(sin),
    ...campos
      .filter(({ id }) => formulario.has(`dato_campo_${id}`))
      .map(({ id }) => ({ dato: 'campo' as const, campo: id })),
    ...perdidos,
    ...marcados.filter((dato) => listas.includes(dato)).map(sin),
  ];
}
