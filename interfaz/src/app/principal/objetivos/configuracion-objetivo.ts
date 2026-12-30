import { Component, computed, input } from '@angular/core';
import { fechaCorta } from '../../formato';
import { TEXTOS } from '../../textos';
import { Unidad, cantidad, conHoras, nombreDePlazo } from '../../objetivos/frases';
import { FichaObjetivo } from '../../objetivos/tipos';

const { configuracion: textos, formulario, periodos } = TEXTOS.objetivos;

/** Cómo se llaman las cosas que un objetivo guarda solo con su número. */
export interface Nombres {
  proyecto?: string;
  etiquetas: string[];
  plantilla?: string;
  aplicacion?: string;
}

/** Los días de la semana elegidos: «lun, mié, vie». */
function dias(semana: readonly boolean[]): string {
  if (semana.every(Boolean)) return textos.todosLosDias;
  return formulario.dias.filter((_, dia) => semana[dia]).join(', ');
}

/** Todo lo elegido al crear un objetivo, para verlo sin abrir el formulario. */
@Component({
  selector: 'app-configuracion-objetivo',
  template: `
    <h3 class="subtitulo">{{ textos.titulo }}</h3>
    <dl class="fichero">
      @for (dato of datos(); track dato[0]) {
        <div>
          <dt class="rotulo">{{ dato[0] }}</dt>
          <dd>{{ dato[1] }}</dd>
        </div>
      }
    </dl>
  `,
  host: { class: 'block' },
})
export class ConfiguracionObjetivo {
  readonly ficha = input.required<FichaObjetivo>();
  readonly unidad = input.required<Unidad>();
  readonly nombres = input.required<Nombres>();

  protected readonly textos = textos;

  /** Cada dato con su nombre. Lo que no se ha elegido y no dice nada, no sale. */
  protected readonly datos = computed<[string, string][]>(() => {
    const [ficha, unidad, nombres] = [this.ficha(), this.unidad(), this.nombres()];
    const { medida } = ficha;
    const plazos = ficha.plazos.map((plazo) => nombreDePlazo(plazo, unidad)).join(' · ');
    const datos: [string, string | undefined][] = [
      [formulario.medida, medida === 'campo' ? unidad.campo : formulario.medidas[medida]],
      [textos.meta, cantidad(ficha.meta, unidad)],
      [formulario.periodo, periodos[ficha.periodo]],
      [formulario.proyecto, nombres.proyecto ?? formulario.cualquiera],
      [textos.etiquetas, nombres.etiquetas.join(', ') || textos.todas],
      [formulario.plantilla, nombres.plantilla],
      [formulario.aplicacion, nombres.aplicacion],
      [textos.plazos, ficha.periodo === 'unico' ? plazos || textos.sinPlazo : undefined],
      [formulario.desde, fechaCorta(ficha.desde)],
      [formulario.diasEscritura, dias(ficha.semana)],
      [textos.minutos, conHoras(ficha.minutos_sesion)],
      [textos.ritmo, ficha.ritmo_a_mano ? cantidad(ficha.ritmo_a_mano, unidad) : undefined],
    ];
    return datos.filter((dato): dato is [string, string] => !!dato[1]);
  });
}
