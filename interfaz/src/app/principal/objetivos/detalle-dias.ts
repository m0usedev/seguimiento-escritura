import { Component, computed, input, output } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { diaConNombre, diaYMes, primeroDe, rellenar } from '../../formato';
import { Libre } from '../../objetivos/tipos';
import { TEXTOS } from '../../textos';
import { ListaLogros } from '../comun/lista-logros';
import { Casilla } from '../comun/mes';
import { DiaConLineas, enFilas, quitados } from '../../objetivos/lineas';

const textos = TEXTOS.objetivos.libres;

/** Un día del calendario con sus objetivos. */
export type CasillaDeTodos = Casilla &
  DiaConLineas & {
    deTodos: boolean;
    /** Si es libre para lo que se está viendo: para todos o para el elegido. */
    libre: Libre;
  };

/** Algo que se ha hecho sobre un objetivo del día: cogerlo con el ratón o pulsar una tecla. */
export interface SobreObjetivo<S extends Event> {
  objetivo: number;
  suceso: S;
}

/**
 * Lo que hay en el día elegido en el calendario, o en varios seguidos: qué se ha hecho y qué
 * toca en cada objetivo. Desde aquí se marcan como libres y, si es un solo día, se quita un
 * objetivo de él o se lleva a otro.
 */
@Component({
  selector: 'app-detalle-dias',
  imports: [HlmButtonImports, ListaLogros, NgIcon],
  viewProviders: [provideIcons({ lucideX })],
  template: `
    <h3 class="subtitulo">{{ titulo() }}</h3>
    @if (casillas().length < cuantos()) {
      <p class="ayuda">{{ textos.otroMes }}</p>
    } @else {
      @if (deTodos()) {
        <p class="ayuda">{{ textos.libreTodos }}</p>
      }
      @for (fila of filas(); track fila.objetivo.id) {
        <div class="objetivo">
          <button
            type="button"
            class="fila"
            data-sonido="volver"
            [class.agarrable]="unDia()"
            [title]="unDia() ? textos.irOLlevar : textos.irAl"
            (pointerdown)="unDia() && coger.emit({ objetivo: fila.objetivo.id, suceso: $event })"
            (keydown)="unDia() && teclear.emit({ objetivo: fila.objetivo.id, suceso: $event })"
            (click)="ir.emit(fila.objetivo.id)"
          >
            <span class="letra" [style.--color]="fila.color">{{ fila.letra }}</span>
            <span class="quien">
              {{ fila.objetivo.nombre }}
              @if (fila.notas) {
                <span class="ayuda">{{ fila.notas }}</span>
              }
            </span>
            <b [class.ofuscado]="fila.tapado">{{ fila.cifras }}</b>
          </button>
          @if (unDia() && !fila.quitado) {
            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="icon"
              data-sonido="quitar"
              [attr.aria-label]="quitarDe(fila.objetivo.nombre)"
              [title]="textos.quitarDelDia"
              [disabled]="ocupado()"
              (click)="quitar.emit(fila.objetivo.id)"
            >
              <ng-icon name="lucideX" />
            </button>
          }
        </div>
      } @empty {
        @if (!deTodos()) {
          <p class="ayuda">{{ textos.nada }}</p>
        }
      }
      @if (quitadosDelDia().length) {
        <h4 class="rotulo">{{ textos.quitados }}</h4>
        @for (uno of quitadosDelDia(); track uno.objetivo.id) {
          <div class="objetivo quitado">
            <span class="letra" [style.--color]="uno.color">{{ uno.letra }}</span>
            <span class="quien">{{ uno.objetivo.nombre }}</span>
            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="sm"
              data-sonido="desmarcar"
              [attr.aria-label]="devolverA(uno.objetivo.nombre)"
              [disabled]="ocupado()"
              (click)="devolver.emit(uno.objetivo.id)"
            >
              {{ textos.devolver }}
            </button>
          </div>
        }
      }
      <!-- Viendo un solo objetivo, los suyos están en su tarjeta -->
      @if (unDia() && !unoSolo() && desde() <= hoy()) {
        <app-lista-logros class="logros" tipo="dia" [de]="desde()" [version]="casillas()" />
      }
      <button
        type="button"
        class="libre"
        hlmBtn
        variant="outline"
        size="sm"
        [attr.data-sonido]="sonLibres() ? 'desmarcar' : 'marcar'"
        [disabled]="ocupado()"
        (click)="libres.emit(!sonLibres())"
      >
        {{ accion() }}
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      justify-items: start;
      gap: 4px;
    }
    .objetivo {
      display: flex;
      align-items: center;
      gap: 4px;
      width: calc(100% + 16px);
      margin: 0 -8px;
    }
    .fila {
      flex: 1;
      min-width: 0;
      min-height: 32px;
      padding: 4px 8px;
      border-radius: var(--radius);
      gap: 8px;
      text-align: left;
      cursor: pointer;
    }
    .fila:hover,
    .fila.viajando {
      background: var(--heat-0);
    }
    .agarrable {
      cursor: grab;
    }
    .cogido {
      opacity: 0.4;
    }
    .quien {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .quien .ayuda {
      display: block;
    }
    b {
      max-width: 56%;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .rotulo {
      margin-top: 8px;
    }
    .quitado {
      gap: 8px;
      padding-left: 8px;
      color: var(--muted-foreground);
    }
    .logros {
      margin-top: 8px;
    }
    .libre {
      margin-top: 8px;
    }
  `,
})
export class DetalleDias {
  readonly desde = input.required<string>();
  readonly hasta = input.required<string>();
  /** Cuántos días son. Si llegan menos casillas, alguno es de un mes que no se está viendo. */
  readonly cuantos = input.required<number>();
  readonly casillas = input.required<readonly CasillaDeTodos[]>();
  readonly hoy = input.required<string>();
  /** Si se marca para un solo objetivo. */
  readonly unoSolo = input(false);
  readonly ocupado = input(false);
  /** Se quieren marcar como libres, o dejar de estarlo. */
  readonly libres = output<boolean>();
  /** Se quiere ir a un objetivo. */
  readonly ir = output<number>();
  /** Se quiere quitar un objetivo del día, o devolverlo a él. */
  readonly quitar = output<number>();
  readonly devolver = output<number>();
  /** Puede que se vaya a llevar un objetivo a otro día. */
  readonly coger = output<SobreObjetivo<PointerEvent>>();
  readonly teclear = output<SobreObjetivo<KeyboardEvent>>();

  protected readonly textos = textos;
  protected readonly unDia = computed(() => this.cuantos() === 1);
  protected readonly filas = computed(() => enFilas(this.casillas()));
  /** Viendo uno solo no hace falta la lista: es libre, y lo dice su fila. */
  protected readonly quitadosDelDia = computed(() =>
    this.unDia() && !this.unoSolo() ? quitados(this.casillas()) : [],
  );
  protected readonly deTodos = computed(() => this.casillas().every(({ deTodos }) => deTodos));
  protected readonly sonLibres = computed(() => this.casillas().every(({ libre }) => !!libre));

  protected readonly titulo = computed(() => {
    const [desde, hasta] = [this.desde(), this.hasta()];
    if (desde !== hasta) {
      // «Del 5 al 7 de enero» o, si son de dos meses, «Del 30 de enero al 2 de febrero».
      const mismoMes = primeroDe(desde) === primeroDe(hasta);
      const principio = mismoMes ? String(+desde.slice(8)) : diaYMes(desde);
      return rellenar(textos.tramo, { desde: principio, hasta: diaYMes(hasta) });
    }
    if (desde === this.hoy()) return rellenar(textos.hoy, { dia: diaYMes(desde) });
    return diaConNombre(desde);
  });

  protected readonly accion = computed(() => {
    const textosDe = this.unDia() ? textos.unDia : textos.variosDias;
    if (this.sonLibres()) return textosDe.quitar;
    return this.unoSolo() ? textosDe.marcarUno : textosDe.marcar;
  });

  protected quitarDe(nombre: string): string {
    return rellenar(textos.quitarUno, { nombre });
  }

  protected devolverA(nombre: string): string {
    return rellenar(textos.devolverUno, { nombre });
  }
}
