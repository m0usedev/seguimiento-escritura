import { Component, computed, input, output } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { diaConNombre, diaYMes, rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { primeroDe } from '../comun/mes';
import { CasillaDeTodos, enFilas } from './lineas';

const textos = TEXTOS.objetivos.libres;

/**
 * Lo que hay en el día elegido en el calendario, o en varios seguidos: qué se ha hecho y qué
 * toca en cada objetivo. Desde aquí se marcan como libres.
 */
@Component({
  selector: 'app-detalle-dias',
  imports: [HlmButtonImports],
  template: `
    <h3 class="subtitulo">{{ titulo() }}</h3>
    @if (casillas().length < cuantos()) {
      <p class="ayuda">{{ textos.otroMes }}</p>
    } @else {
      @if (deTodos()) {
        <p class="ayuda">{{ textos.libreTodos }}</p>
      }
      @for (fila of filas(); track fila.objetivo.id) {
        <button
          type="button"
          class="fila"
          data-sonido="volver"
          [title]="textos.irAl"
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
      } @empty {
        @if (!deTodos()) {
          <p class="ayuda">{{ textos.nada }}</p>
        }
      }
      <button
        type="button"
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
      justify-items: start;
      gap: 4px;
    }
    .fila {
      width: calc(100% + 16px);
      min-height: 32px;
      margin: 0 -8px;
      padding: 4px 8px;
      border-radius: var(--radius);
      gap: 8px;
      text-align: left;
      cursor: pointer;
    }
    .fila:hover {
      background: var(--heat-0);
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
    button:last-child:not(.fila) {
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

  protected readonly textos = textos;
  protected readonly filas = computed(() => enFilas(this.casillas()));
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
    const textosDe = this.cuantos() === 1 ? textos.unDia : textos.variosDias;
    if (this.sonLibres()) return textosDe.quitar;
    return this.unoSolo() ? textosDe.marcarUno : textosDe.marcar;
  });
}
