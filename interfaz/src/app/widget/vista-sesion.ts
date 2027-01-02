import {
  Component,
  ElementRef,
  ViewEncapsulation,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { conMillares } from '../formato';
import { Marcador } from '../marcador';
import { Cifra } from '../movimiento/cifra';
import { NucleoService } from '../nucleo.service';
import { PreferenciasService } from '../preferencias.service';
import { TEXTOS } from '../textos';
import { Marco } from './marco';

/** Lo que se pide al pulsar cada botón. */
type Orden = 'abrirResumen' | 'iniciar' | 'pausar' | 'seguir';

/** La sesión en el widget: su proyecto y su plantilla, el tiempo, el avance, las metas y sus botones. */
@Component({
  selector: 'app-vista-sesion',
  imports: [Cifra],
  templateUrl: './vista-sesion.html',
  styleUrl: './vista-sesion.css',
  encapsulation: ViewEncapsulation.None,
})
export class VistaSesion {
  private readonly nucleo = inject(NucleoService);
  private readonly preferencias = inject(PreferenciasService);

  /** Lo que se escribe de la sesión. Viene de fuera porque la pestaña usa el mismo. */
  readonly marcador = input.required<Marcador>();
  /** La cifra del avance, que es la que bota. */
  readonly avance = viewChild<ElementRef<HTMLElement>>('avance');

  protected readonly peticion = inject(Marco).peticion;
  protected readonly textos = TEXTOS.widget;
  protected readonly comun = TEXTOS.comun;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly conMillares = conMillares;
  protected readonly sesion = this.nucleo.sesion;
  /** La sesión se ha parado sola al cumplir la meta: hay que decidir si seguir. */
  protected readonly cumplida = computed(() => this.sesion().cumplida);
  /** Los logros pueden estar apagados en los ajustes: entonces da igual lo que diga la sesión. */
  protected readonly conLogros = computed(() => this.preferencias.actuales().logros);
  /** Si salen en la pantalla los de esta sesión. */
  protected readonly salenLogros = computed(() => this.conLogros() && this.sesion().logros);
  protected readonly textoLogros = computed(() => {
    if (!this.conLogros()) return TEXTOS.sesion.logrosApagados;
    return this.sesion().logros ? TEXTOS.sesion.callarLogros : TEXTOS.sesion.mostrarLogros;
  });

  protected pedir(orden: Orden): void {
    void this.peticion.ejecutar(() => this.nucleo[orden]());
  }

  protected ofuscar(): void {
    void this.peticion.ejecutar(() => this.nucleo.ofuscar(!this.sesion().ofuscada));
  }

  protected cambiarLogros(): void {
    if (!this.conLogros()) return;
    void this.peticion.ejecutar(() => this.nucleo.mostrarLogros(!this.sesion().logros));
  }

  protected abrirPrincipal(): void {
    void this.peticion.ejecutar(() => this.nucleo.abrirPrincipal());
  }

  protected elegirProyecto(suceso: Event): void {
    const id = Number((suceso.target as HTMLSelectElement).value);
    void this.peticion.ejecutar(() => this.nucleo.elegirProyecto(id));
  }

  protected editar(tipo: 'plantilla' | 'proyecto', id: number): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo, id }));
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.nucleo.elegirPlantilla(valor ? Number(valor) : null));
  }
}
