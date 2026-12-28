import { Component, computed, input } from '@angular/core';
import { rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { EstadoObjetivo } from './estado-objetivo';
import {
  Unidad,
  arriba,
  cantidad,
  conHoras,
  conNumero,
  conPalabra,
  gastado,
  loQueQueda,
  nombreDePlazo,
} from './frases';
import { EstadoPlazo, Periodo, Situacion } from './tipos';

const textos = TEXTOS.objetivos.plan;

/** Una línea del reparto: «Al día: 428 palabras (43 min)». */
interface Linea {
  nombre: string;
  valor: string;
}

/** Cuánto hay que hacer para llegar, con cada plazo, y a qué ritmo se suele ir. */
@Component({
  selector: 'app-plan-objetivo',
  imports: [EstadoObjetivo],
  template: `
    @for (plazo of plazos(); track plazo.nombre; let primero = $first) {
      <section>
        <div class="fila">
          <h3 class="subtitulo">
            {{ plazo.nombre }}
            @if (primero && plazos().length > 1) {
              <span class="ayuda">· {{ textos.exigente }}</span>
            }
          </h3>
          @if (plazos().length > 1) {
            <app-estado-objetivo [estado]="plazo.estado" />
          }
        </div>
        <p class="ayuda">{{ plazo.queda }}</p>
        <dl>
          @for (linea of plazo.lineas; track linea.nombre) {
            <div>
              <dt class="rotulo">{{ linea.nombre }}</dt>
              <dd>{{ linea.valor }}</dd>
            </div>
          }
        </dl>
      </section>
    } @empty {
      <p>{{ textos.sinPlazo }}</p>
    }
    <p class="ayuda">{{ ritmo() }}</p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(144px, 1fr));
      gap: 8px 16px;
      margin-top: 8px;
    }
    dd {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class PlanObjetivo {
  readonly situacion = input.required<Situacion>();
  readonly unidad = input.required<Unidad>();
  readonly periodo = input.required<Periodo>();
  readonly minutosSesion = input.required<number>();

  protected readonly textos = textos;

  protected readonly plazos = computed(() =>
    this.situacion().plazos.map((plazo) => ({
      // El plazo de los que se repiten es que acabe el día, la semana o el mes.
      nombre:
        this.periodo() === 'unico'
          ? nombreDePlazo(plazo.plazo, this.unidad())
          : TEXTOS.objetivos.ahora[this.periodo()],
      estado: plazo.estado,
      queda: this.queda(plazo),
      lineas: plazo.estado === 'cumplido' ? [] : this.lineas(plazo),
    })),
  );

  private queda(plazo: EstadoPlazo): string {
    if (plazo.previsto === null || plazo.estado === 'cumplido') return loQueQueda(plazo);
    const previsto = gastado(plazo.plazo, plazo.previsto);
    return `${loQueQueda(plazo)}. ${rellenar(textos.gastarias, { previsto })}`;
  }

  /** El reparto, sin lo que no se sabe ni lo que no tiene sentido en su periodo. */
  private lineas({ reparto }: EstadoPlazo): Linea[] {
    const lineas: Linea[] = [];
    const duracion = conHoras(this.minutosSesion());
    const poner = (nombre: string, numero: number | null, texto = this.escribir) => {
      if (numero !== null) lineas.push({ nombre, valor: texto(arriba(numero)) });
    };
    const minutos = reparto.minutos_al_dia;
    poner(textos.por_dia, reparto.por_dia, (numero) =>
      minutos === null
        ? this.escribir(numero)
        : `${this.escribir(numero)} (${conHoras(arriba(minutos))})`,
    );
    if (this.periodo() !== 'diario' && this.periodo() !== 'semanal') {
      poner(textos.por_semana, reparto.por_semana);
    }
    if (this.periodo() === 'unico') poner(textos.por_mes, reparto.por_mes);
    poner(textos.por_hora, reparto.por_hora);
    poner(rellenar(textos.por_sesion, { duracion }), reparto.por_sesion);
    poner(rellenar(textos.sesiones, { duracion }), reparto.sesiones, (numero) =>
      conPalabra(numero, TEXTOS.objetivos.unidades.sesiones),
    );
    return lineas;
  }

  private readonly escribir = (numero: number): string => cantidad(numero, this.unidad());

  protected readonly ritmo = computed(() => {
    const { por_hora, por_dia, a_mano } = this.situacion().habitual;
    const partes: string[] = [];
    // Lo que se hace de tiempo en una hora siempre es una hora.
    if (por_hora !== null && this.unidad().medida !== 'tiempo') {
      const cuanto = this.escribir(Math.floor(por_hora));
      partes.push(rellenar(textos.porHora, { cuanto }));
    }
    if (por_dia !== null) {
      partes.push(
        rellenar(textos.alDia, {
          cuanto: partes.length
            ? conNumero(Math.floor(por_dia), this.unidad())
            : this.escribir(Math.floor(por_dia)),
        }),
      );
    }
    if (!partes.length) return textos.sinRitmo;
    const ritmo = partes.join(` ${textos.y} `);
    return rellenar(a_mano ? textos.ritmoAMano : textos.ritmo, { ritmo });
  });
}
