import { Component, computed, input, linkedSignal } from '@angular/core';
import { duracion, hora, rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { enPorcentaje } from '../comun/porcentaje';
import { BloqueDeSesion, TiempoPorPrograma } from '../datos.service';

const textos = TEXTOS.reparto;

/** El del rato trabajado, sea cual sea el programa. */
const TRABAJANDO = 'var(--chart-1)';
/** Los de los programas en pausa, del que más tiempo se ha llevado al que menos. */
const EN_PAUSA = ['var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
/** Los demás: con más colores no se distinguirían. */
const RESTO = 'var(--muted-foreground)';

/**
 * En qué se ha ido el tiempo de una sesión, en el resumen y en el historial: una línea con cada rato
 * en su sitio y, debajo, lo que suma cada programa. Comparten los colores, así que las barras hacen
 * de leyenda.
 */
@Component({
  selector: 'app-reparto',
  template: `
    @if (bloques().length) {
      <h3 class="rotulo">{{ textos.linea }}</h3>
      <div
        class="linea"
        role="img"
        [style.--cuantos]="bloques().length"
        [attr.aria-label]="resumen()"
        (mouseleave)="senalado.set(null)"
      >
        @for (bloque of bloques(); track $index) {
          <span
            [style.flex-grow]="bloque.fin - bloque.inicio"
            [style.background]="colorDe(bloque)"
            [class.apagado]="senalado() && senalado() !== bloque"
            (mouseenter)="senalado.set(bloque)"
          ></span>
        }
      </div>
      <!-- Lo mismo está en las listas: no hace falta que el lector lo repita -->
      <p class="ayuda horas" aria-hidden="true">
        @if (senalado(); as bloque) {
          <span>{{ decir(bloque) }}</span>
        } @else {
          <span>{{ hora(bloques()[0].inicio) }}</span>
          <span>{{ hora(bloques()[bloques().length - 1].fin) }}</span>
        }
      </p>
    }
    @for (grupo of grupos(); track grupo.titulo) {
      <h3 class="rotulo">{{ grupo.titulo }}</h3>
      <ul>
        @for (parte of grupo.partes; track parte.nombre) {
          <li>
            <span class="nombre" [title]="parte.nombre">{{ parte.nombre }}</span>
            <span class="via">
              <span [style.width.%]="parte.ancho" [style.background]="parte.color"></span>
            </span>
            <span class="cifras">{{ parte.tiempo }} · {{ parte.porcentaje }}</span>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      flex-basis: 100%;
      container-type: inline-size;
      font-variant-numeric: tabular-nums;
    }
    .linea {
      display: flex;
      height: 24px;
      margin-top: 4px;
      border-radius: 6px;
      overflow: hidden;
    }
    /* Un rato de segundos en una sesión de horas también se tiene que ver. Con cientos de ellos, entre
       todos no pueden ocupar más de una quinta parte: la línea dejaría de decir la verdad */
    .linea > span {
      flex: 0 1 0;
      min-width: min(2px, 20% / var(--cuantos));
      transition: opacity 120ms;
    }
    .linea > .apagado {
      opacity: 0.4;
    }
    .horas {
      display: flex;
      justify-content: space-between;
      min-height: 20px;
      margin: 4px 0 12px;
    }
    ul {
      margin: 4px 0 12px;
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 11rem) minmax(0, 1fr) auto;
      align-items: center;
      gap: 0 12px;
      min-height: 24px;
    }
    .nombre {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .via > span {
      display: block;
      min-width: 2px;
      height: 10px;
      border-radius: 0 4px 4px 0;
    }
    .cifras {
      min-width: 8.5rem;
      text-align: right;
    }
    /* En estrecho, la barra baja a su propia línea */
    @container (max-width: 440px) {
      li {
        grid-template-columns: minmax(0, 1fr) auto;
        margin-bottom: 8px;
      }
      .via {
        grid-area: 2 / 1 / auto / -1;
      }
    }
  `,
})
export class Reparto {
  /** Lo que suma cada programa, por separado trabajando y en pausa. */
  readonly partes = input.required<readonly TiempoPorPrograma[]>();
  /** Los ratos, en orden y sin huecos. */
  readonly bloques = input.required<readonly BloqueDeSesion[]>();

  protected readonly textos = textos;
  protected readonly hora = hora;
  /** El rato sobre el que está el ratón. */
  protected readonly senalado = linkedSignal<readonly BloqueDeSesion[], BloqueDeSesion | null>({
    source: this.bloques,
    computation: () => null,
  });

  /** El color de cada programa en pausa. Las partes ya llegan de más a menos tiempo. */
  private readonly colores = computed(
    () =>
      new Map(
        this.partes()
          .filter(({ trabajando }) => !trabajando)
          .map(({ nombre }, lugar) => [nombre, EN_PAUSA[lugar] ?? RESTO]),
      ),
  );

  /** Lo trabajado y lo que ha estado en pausa. El porcentaje es de toda la sesión. */
  protected readonly grupos = computed(() => {
    const total = suma(this.partes());
    const grupo = (titulo: string, trabajando: boolean) => ({
      titulo,
      partes: this.partes()
        .filter((parte) => parte.trabajando === trabajando)
        .map((parte) => ({
          nombre: nombrePrograma(parte.nombre),
          tiempo: duracion(parte.segundos),
          porcentaje: enPorcentaje(parte.segundos, total),
          ancho: total ? (parte.segundos * 100) / total : 0,
          color: this.colorDe(parte),
        })),
    });
    return [grupo(textos.trabajando, true), grupo(textos.enPausa, false)].filter(
      ({ partes }) => partes.length,
    );
  });

  protected readonly resumen = computed(() => {
    const [partes, bloques] = [this.partes(), this.bloques()];
    return rellenar(textos.resumen, {
      desde: hora(bloques[0].inicio),
      hasta: hora(bloques[bloques.length - 1].fin),
      trabajado: duracion(suma(partes.filter(({ trabajando }) => trabajando))),
      pausa: duracion(suma(partes.filter(({ trabajando }) => !trabajando))),
    });
  });

  protected colorDe({ trabajando, nombre }: { trabajando: boolean; nombre: string }): string {
    return trabajando ? TRABAJANDO : (this.colores().get(nombre) ?? RESTO);
  }

  /** «WhatsApp, en pausa · 10:31 – 10:36 · 5:00». */
  protected decir({ inicio, fin, trabajando, nombre }: BloqueDeSesion): string {
    const que = rellenar(trabajando ? textos.escribiendo : textos.parado, {
      nombre: nombrePrograma(nombre),
    });
    return `${que} · ${hora(inicio)} – ${hora(fin)} · ${duracion(fin - inicio)}`;
  }
}

/**
 * El nombre de un programa. Lo que no es un programa llega con una marca, como
 * «@bloqueo». Están en `crates/nucleo/src/reparto.rs`.
 */
export function nombrePrograma(nombre: string | null): string {
  const marcas: Record<string, string> = textos.marcas;
  return marcas[nombre ?? '@otro'] ?? nombre;
}

function suma(partes: readonly TiempoPorPrograma[]): number {
  return partes.reduce((total, { segundos }) => total + segundos, 0);
}
