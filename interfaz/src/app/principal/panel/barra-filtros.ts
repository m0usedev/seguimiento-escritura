import { Component, computed, input, linkedSignal, output, viewChild } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { TEXTOS } from '../../textos';
import { Plantilla, Proyecto } from '../datos.service';
import { DE_PARTIDA, FiltroFechas } from './filtro-fechas';
import { FiltrosPanel } from './filtros-panel';
import { Fechas } from './graficas/tipos';
import { Filtros, SIN_FILTROS } from './tipos';

/** Todo lo que se elige en la barra. */
export interface Eleccion {
  filtros: Filtros;
  fechas: Fechas;
}

const NADA: Eleccion = { filtros: SIN_FILTROS, fechas: DE_PARTIDA };

/**
 * Los filtros del panel. Lo que se toca es un borrador: el panel no cambia hasta que se aplica.
 * Limpiar sí es inmediato, y deja las fechas de fábrica.
 */
@Component({
  selector: 'app-barra-filtros',
  imports: [FiltroFechas, FiltrosPanel, HlmButtonImports],
  template: `
    <app-filtros-panel
      [filtros]="borrador().filtros"
      [proyectos]="proyectos()"
      [plantillas]="plantillas()"
      [conQuitar]="false"
      (cambio)="cambiar({ filtros: $event })"
    />
    <app-filtro-fechas
      [fechas]="borrador().fechas"
      [dias]="dias()"
      (cambio)="cambiar({ fechas: $event })"
    />
    <div class="botones">
      <button
        type="button"
        hlmBtn
        data-sonido="elegir"
        [disabled]="!sePuedeAplicar()"
        (click)="aplicar.emit(borrador())"
      >
        {{ textos.aplicar }}
      </button>
      <button
        type="button"
        hlmBtn
        variant="ghost"
        data-sonido="quitar"
        [disabled]="!hayQueLimpiar()"
        (click)="limpiar()"
      >
        {{ textos.limpiar }}
      </button>
    </div>
  `,
  styles: `
    .botones {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
})
export class BarraFiltros {
  /** Lo que está puesto en el panel. */
  readonly puesto = input.required<Eleccion>();
  readonly proyectos = input.required<readonly Proyecto[]>();
  readonly plantillas = input.required<readonly Plantilla[]>();
  /** Los días elegidos en un calendario. */
  readonly dias = input.required<readonly string[]>();
  readonly aplicar = output<Eleccion>();

  protected readonly textos = TEXTOS.panel.filtros;
  private readonly deFechas = viewChild.required(FiltroFechas);

  /** Lo elegido sin aplicar. Vuelve a lo puesto cuando eso cambia. */
  protected readonly borrador = linkedSignal(() => this.puesto());
  /** Con dos fechas al revés no: se aplicarían otras distintas de las que se ven. */
  protected readonly sePuedeAplicar = computed(
    () => !sonIguales(this.borrador(), this.puesto()) && !this.deFechas().alReves(),
  );
  protected readonly hayQueLimpiar = computed(
    () => !sonIguales(this.borrador(), NADA) || !sonIguales(this.puesto(), NADA),
  );

  protected cambiar(cambios: Partial<Eleccion>): void {
    this.borrador.update((borrador) => ({ ...borrador, ...cambios }));
  }

  protected limpiar(): void {
    this.borrador.set(NADA);
    if (!sonIguales(this.puesto(), NADA)) this.aplicar.emit(NADA);
  }
}

/** Si dicen lo mismo. Las dos fechas solo cuentan si se filtra entre ellas. */
export function sonIguales(una: Eleccion, otra: Eleccion): boolean {
  const clave = ({ filtros, fechas }: Eleccion) =>
    JSON.stringify([
      filtros.proyecto,
      filtros.plantilla,
      [...filtros.etiquetas].sort((a, b) => a - b),
      fechas.periodo,
      fechas.periodo === 'entre' && [fechas.desde, fechas.hasta],
    ]);
  return clave(una) === clave(otra);
}
