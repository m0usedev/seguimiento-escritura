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

/** La sesión en el widget: su plantilla, el tiempo, el avance, las metas y sus botones. */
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
  /** Si están callados todos los sonidos, también los de la aplicación. */
  protected readonly silencio = computed(() => this.preferencias.actuales().silencio);
  /** La sesión se ha parado sola al cumplir la meta: hay que decidir si seguir. */
  protected readonly cumplida = computed(() => this.sesion().cumplida);

  protected pedir(orden: Orden): void {
    void this.peticion.ejecutar(() => this.nucleo[orden]());
  }

  protected alternarSilencio(): void {
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ silencio: !this.silencio() }));
  }

  protected ofuscar(): void {
    void this.peticion.ejecutar(() => this.nucleo.ofuscar(!this.sesion().ofuscada));
  }

  protected editar(tipo: 'plantilla' | 'proyecto', id: number): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo, id }));
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.nucleo.elegirPlantilla(valor ? Number(valor) : null));
  }
}
