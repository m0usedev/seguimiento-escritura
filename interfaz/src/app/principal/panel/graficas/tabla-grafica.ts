import { Component, computed, input } from '@angular/core';
import { TEXTOS } from '../../../textos';
import { conUnidad, nombreLargo } from './frases-de-graficas';
import { FichaGrafica, Serie } from './tipos';

/** Las cifras de una gráfica, una debajo de otra. */
@Component({
  selector: 'app-tabla-grafica',
  template: `
    <!-- Con el foco dentro se desplaza con las flechas -->
    <div class="hoja" tabindex="0" role="region" [attr.aria-label]="ficha().nombre">
      <table>
        <thead>
          <tr class="ayuda">
            <th scope="col">{{ textos.agrupaciones[ficha().agrupacion] }}</th>
            <th scope="col">{{ textos.valor }}</th>
          </tr>
        </thead>
        <tbody>
          @for (fila of filas(); track $index) {
            <tr>
              <th scope="row">
                @if (fila.color; as color) {
                  <span class="muestra" [style.--color]="color"></span>
                }
                {{ fila.nombre }}
              </th>
              <td>{{ fila.valor }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    .hoja {
      height: 100%;
      overflow-y: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    thead th {
      position: sticky;
      top: 0;
      background: var(--card);
    }
    th,
    td {
      padding: 4px 8px 4px 0;
      border-bottom: 1px solid var(--border);
      font-weight: inherit;
      text-align: left;
      overflow-wrap: anywhere;
    }
    .muestra {
      display: inline-block;
      margin-right: 4px;
    }
    td,
    thead th:last-child {
      font-variant-numeric: tabular-nums;
      text-align: right;
      white-space: nowrap;
    }
  `,
})
export class TablaGrafica {
  readonly ficha = input.required<FichaGrafica>();
  readonly serie = input.required<Serie>();

  protected readonly textos = TEXTOS.panel.graficas;
  protected readonly filas = computed(() => {
    const { medida, agrupacion } = this.ficha();
    const serie = this.serie();
    return serie.puntos.map((punto) => ({
      nombre: nombreLargo(punto, agrupacion, serie),
      color: punto.color,
      valor: conUnidad(punto.valor, medida),
    }));
  });
}
