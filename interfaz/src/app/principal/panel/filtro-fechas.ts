import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares, hoy, masDias, rellenar } from '../../formato';
import { TEXTOS } from '../../textos';
import { CampoFecha } from '../comun/campo-fecha';
import { Fechas, Periodo } from './graficas/tipos';

/** Las que hay hasta que responde el núcleo, que son las de fábrica. */
export const DE_PARTIDA: Fechas = { periodo: 'ultimos30', desde: null, hasta: null };

/** Lo que se ve la primera vez que se pide «entre dos fechas»: los últimos 30 días. */
const DIAS_PROPUESTOS = 30;
/** Mientras se teclea el año, el campo da fechas como 0002-12-24. */
const PRIMERA = '1970-01-01';

/** Las fechas de las gráficas. Los días elegidos en un calendario mandan sobre ellas. */
@Component({
  selector: 'app-filtro-fechas',
  imports: [CampoFecha, HlmInputImports],
  template: `
    <label class="campo">
      {{ textos.titulo }}
      <select hlmInput class="de-fechas" (change)="cambiarPeriodo($event)">
        @for (periodo of periodos; track periodo[0]) {
          <option [value]="periodo[0]" [selected]="periodo[0] === fechas().periodo">
            {{ periodo[1] }}
          </option>
        }
      </select>
    </label>
    @if (fechas().periodo === 'entre') {
      <div class="campo" (change)="cambiarDia('desde', $event)">
        <label for="panel-desde">{{ textos.desde }}</label>
        <app-campo-fecha
          nombre="desde"
          identificador="panel-desde"
          [minimo]="primera"
          [valor]="fechas().desde ?? ''"
        />
      </div>
      <div class="campo" (change)="cambiarDia('hasta', $event)">
        <label for="panel-hasta">{{ textos.hasta }}</label>
        <app-campo-fecha
          nombre="hasta"
          identificador="panel-hasta"
          [minimo]="primera"
          [valor]="fechas().hasta ?? ''"
        />
      </div>
    }
    @if (aviso(); as aviso) {
      <p class="ayuda" role="status">{{ aviso }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 12px 16px;
    }
    p {
      align-self: center;
    }
  `,
})
export class FiltroFechas {
  readonly fechas = input.required<Fechas>();
  /** Los elegidos en un calendario. */
  readonly dias = input.required<readonly string[]>();
  readonly cambio = output<Fechas>();

  protected readonly textos = TEXTOS.panel.fechas;
  protected readonly periodos = Object.entries(this.textos.periodos);
  protected readonly primera = PRIMERA;
  /** Lo escrito en los dos campos, si todavía no vale. Se olvida si las fechas cambian desde fuera. */
  readonly alReves = linkedSignal<Fechas, Fechas | null>({
    source: () => this.fechas(),
    computation: () => null,
  });

  protected readonly aviso = computed(() => {
    const cuantos = this.dias().length;
    if (this.alReves()) return this.textos.alReves;
    if (!cuantos) return null;
    const texto = this.textos.mandan[cuantos === 1 ? 0 : 1];
    return rellenar(texto, { dias: conMillares(cuantos) });
  });

  protected cambiarPeriodo(suceso: Event): void {
    const periodo = (suceso.target as HTMLSelectElement).value as Periodo;
    const { desde, hasta } = this.fechas();
    this.alReves.set(null);
    // Las dos fechas se conservan, por si se vuelve a ellas.
    const propuesta =
      periodo === 'entre' && !(desde && hasta)
        ? { desde: masDias(hoy(), 1 - DIAS_PROPUESTOS), hasta: hoy() }
        : { desde, hasta };
    this.cambio.emit({ periodo, ...propuesta });
  }

  /** Solo avisa fuera cuando las dos fechas valen. */
  protected cambiarDia(cual: 'desde' | 'hasta', suceso: Event): void {
    const { value } = suceso.target as HTMLInputElement;
    if (value < PRIMERA) return;
    const fechas = { ...(this.alReves() ?? this.fechas()), [cual]: value };
    const mal = (fechas.desde ?? '') > (fechas.hasta ?? '');
    this.alReves.set(mal ? fechas : null);
    if (!mal) this.cambio.emit(fechas);
  }
}
