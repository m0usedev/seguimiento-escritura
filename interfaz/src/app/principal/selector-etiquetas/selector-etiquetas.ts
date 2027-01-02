import { Component, computed, inject, input, output } from '@angular/core';
import { TEXTOS } from '../../textos';
import { EtiquetasService } from '../etiquetas.service';
import { Elemento, SelectorFichas, Sitio } from '../selector-fichas/selector-fichas';

/**
 * Las etiquetas de algo, que además se pueden crear al buscarlas.
 *
 * Solo ofrece las generales y las del proyecto indicado. Las de otro, aunque estuvieran
 * puestas, no se ven ni se envían.
 */
@Component({
  selector: 'app-selector-etiquetas',
  imports: [SelectorFichas],
  template: `
    <app-selector-fichas
      campo="etiquetas"
      [titulo]="titulo()"
      [buscar]="conCrear() ? textos.buscar : textos.soloBuscar"
      [sinOpciones]="textos.sinOpciones"
      [elementos]="disponibles()"
      [marcados]="marcadas()"
      [sitios]="sitios()"
      (cambio)="cambio.emit($event)"
    />
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class SelectorEtiquetas {
  private readonly almacen = inject(EtiquetasService);

  readonly titulo = input.required<string>();
  /** Con qué proyecto se está trabajando. Vacío: con ninguno en concreto. */
  readonly proyecto = input.required<number | null>();
  /** Las que tiene puestas al abrirse. */
  readonly marcadas = input.required<readonly number[]>();
  /** Si se puede crear la que falte. Al filtrar no tiene sentido: no la tendría ninguna sesión. */
  readonly conCrear = input(true);
  /** Todas las elegidas, cada vez que cambian. */
  readonly cambio = output<number[]>();

  protected readonly textos = TEXTOS.selectorEtiquetas;

  /** Primero las del proyecto y después las generales. */
  protected readonly disponibles = computed<Elemento[]>(() => {
    const todas = this.almacen.todas();
    const proyecto = this.proyecto();
    const suyas = todas.filter(
      ({ proyecto_id }) => proyecto_id !== null && proyecto_id === proyecto,
    );
    const generales = todas.filter(({ proyecto_id }) => proyecto_id === null);
    return [
      ...suyas.map(({ id, nombre }) => ({ id, nombre, grupo: this.textos.deProyecto })),
      ...generales.map(({ id, nombre }) => ({ id, nombre, grupo: this.textos.generales })),
    ];
  });

  /** Dónde se puede crear una: en el proyecto, si hay uno, o en todos. */
  protected readonly sitios = computed<Sitio[]>(() => {
    if (!this.conCrear()) return [];
    const proyecto = this.proyecto();
    const crearEn = (texto: string, donde: number | null): Sitio => ({
      texto,
      crear: (nombre) => this.almacen.crear(nombre, donde),
    });
    const general = crearEn(this.textos.paraTodos, null);
    return proyecto === null ? [general] : [crearEn(this.textos.paraEste, proyecto), general];
  });
}
