import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { fechaYHora, hora, rellenar } from '../../../formato';
import { TEXTOS } from '../../../textos';
import { conUnidad, nombrarGrupo, nombreLargo, sinUnidad } from './frases-de-graficas';
import { Elemento, FichaGrafica, Punto, Serie } from './tipos';

/** Cuántas sesiones se pintan de una vez: en un proyecto puede haber cientos. */
const TANDA = 20;

/**
 * Las cifras de una gráfica: una fila por grupo y una columna por medida. Con un elemento elegido
 * solo sale su fila y, debajo y en las mismas columnas, lo que pone cada una de sus sesiones.
 */
@Component({
  selector: 'app-tabla-grafica',
  imports: [HlmButtonImports],
  template: `
    <!-- Con el foco dentro se desplaza con las flechas -->
    <div class="hoja" tabindex="0" role="region" [attr.aria-label]="ficha().nombre">
      <table>
        <thead>
          <tr class="ayuda">
            <th scope="col">{{ nombrarGrupo(ficha()) }}</th>
            @for (nombre of nombres(); track $index) {
              <th scope="col">{{ nombre }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (fila of filas(); track $index) {
            <tr [class.elegida]="elegido()">
              <th scope="row">
                @if (fila.punto.color; as color) {
                  <span class="muestra" [style.--color]="color"></span>
                }
                @if (elegido()) {
                  {{ fila.nombre }}
                } @else {
                  <button
                    type="button"
                    data-sonido="abrir"
                    [title]="verSesiones(fila.nombre)"
                    (click)="pulsado.emit(fila.punto)"
                  >
                    {{ fila.nombre }}
                  </button>
                }
              </th>
              @for (valor of fila.valores; track $index) {
                <td>{{ valor }}</td>
              }
            </tr>
          }
        </tbody>
        @if (elegido() && elemento(); as elemento) {
          <tbody class="sesiones">
            <tr class="ayuda">
              <th scope="rowgroup" [attr.colspan]="nombres().length + 1">{{ textos.sesiones }}</th>
            </tr>
            @for (sesion of sesiones(); track sesion.id) {
              <tr>
                <th scope="row">
                  <span class="muestra" [style.--color]="sesion.color"></span>
                  {{ sesion.proyecto }}
                  <span class="ayuda cuando">
                    {{ fechaYHora(sesion.inicio) }} – {{ hora(sesion.fin) }}
                    @if (sesion.plantilla) {
                      · {{ sesion.plantilla }}
                    }
                  </span>
                </th>
                @for (valor of escribir(sesion.valores); track $index) {
                  <td>{{ valor }}</td>
                }
              </tr>
            } @empty {
              <tr>
                <td class="ayuda ninguna" [attr.colspan]="nombres().length + 1">
                  {{ textos.sinSesiones }}
                </td>
              </tr>
            }
            @if (elemento.a_mano; as valores) {
              <tr>
                <th scope="row">{{ textos.aMano }}</th>
                @for (valor of escribir(valores); track $index) {
                  <td>{{ valor }}</td>
                }
              </tr>
            }
          </tbody>
        }
      </table>
      @if (quedan() > 0) {
        <button
          type="button"
          hlmBtn
          variant="outline"
          size="sm"
          data-sonido="abrir"
          (click)="mas()"
        >
          {{ textoVerMas() }}
        </button>
      }
    </div>
  `,
  styleUrl: './tabla-grafica.css',
})
export class TablaGrafica {
  readonly ficha = input.required<FichaGrafica>();
  readonly serie = input.required<Serie>();
  /** Los de sus medidas. */
  readonly nombres = input.required<readonly string[]>();
  /** El único del que se quiere saber. */
  readonly elegido = input<Punto | null>(null);
  /** Lo que hay detrás del elegido, cuando llega. */
  readonly elemento = input<Elemento | null>(null);
  readonly pulsado = output<Punto>();

  protected readonly textos = TEXTOS.panel.graficas;
  protected readonly fechaYHora = fechaYHora;
  protected readonly hora = hora;
  protected readonly nombrarGrupo = nombrarGrupo;

  protected readonly filas = computed(() => {
    const [serie, elegido] = [this.serie(), this.elegido()];
    const { agrupacion, tipo } = this.ficha();
    // De las 168 horas de una semana, las que tienen algo.
    const todos =
      tipo === 'mapa_calor' ? serie.puntos.filter(({ valores: [valor] }) => valor) : serie.puntos;
    return (elegido ? [elegido] : todos).map((punto) => ({
      punto,
      nombre: nombreLargo(punto, agrupacion, serie),
      valores: this.escribir(punto.valores),
    }));
  });
  /** Vuelve a la primera tanda al elegir otro. */
  private readonly cuantas = linkedSignal({
    source: () => this.elegido()?.clave,
    computation: () => TANDA,
  });
  protected readonly sesiones = computed(
    () => this.elemento()?.sesiones.slice(0, this.cuantas()) ?? [],
  );
  protected readonly quedan = computed(
    () => (this.elemento()?.sesiones.length ?? 0) - this.sesiones().length,
  );

  protected escribir(valores: readonly (number | null)[]): string[] {
    const { medidas } = this.ficha();
    // Con varias columnas no caben las unidades: las dicen los totales, encima de la tabla.
    const decir = medidas.length > 1 ? sinUnidad : conUnidad;
    return medidas.map(({ medida }, lugar) => decir(valores[lugar], medida));
  }

  protected verSesiones(nombre: string): string {
    return rellenar(this.textos.verSesiones, { nombre });
  }

  protected textoVerMas(): string {
    return rellenar(this.textos.verMas, { cuantas: Math.min(TANDA, this.quedan()) });
  }

  protected mas(): void {
    this.cuantas.update((cuantas) => cuantas + TANDA);
  }
}
