import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEye,
  lucideEyeOff,
  lucideFlag,
  lucideFlagOff,
  lucidePencil,
  lucideSettings2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares, fechaYHora } from '../../formato';
import { marcadorDe } from '../../marcador';
import { Cifra } from '../../movimiento/cifra';
import { Edicion, NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Apartado } from '../barra-lateral/barra-lateral';
import { Aviso } from '../comun/aviso';
import { Fallo } from '../comun/fallo';
import { DatosService } from '../datos.service';
import { leerFormulario } from '../formularios';

/** La sesión, siempre a la vista: cómo va y los botones para empezarla, pararla y acabarla. */
@Component({
  selector: 'app-barra-sesion',
  imports: [Aviso, Cifra, Fallo, HlmButtonImports, HlmInputImports, NgIcon],
  viewProviders: [
    provideIcons({
      lucideEye,
      lucideEyeOff,
      lucideFlag,
      lucideFlagOff,
      lucidePencil,
      lucideSettings2,
    }),
  ],
  templateUrl: './barra-sesion.html',
  styleUrl: './barra-sesion.css',
  host: { '[class.cumplida]': 'sesion().cumplida' },
})
export class BarraSesion {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);
  private readonly preferencias = inject(PreferenciasService);
  /** La cifra del avance, que es la que bota al cumplir la meta. */
  readonly avance = viewChild<ElementRef<HTMLElement>>('avance');

  /** Se ha pedido ir a un apartado. */
  readonly ir = output<Apartado>();
  /** Se ha pedido editar el proyecto o la plantilla que están elegidos. */
  readonly editar = output<Edicion>();
  /** Se ha pedido empezar eligiendo cada opción. */
  readonly configurar = output();

  protected readonly textos = TEXTOS.barraSesion;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly fechaYHora = fechaYHora;

  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly peticion = new Peticion();
  protected readonly motivoGuardado = signal(false);
  /** Los logros pueden estar apagados en los ajustes: entonces da igual lo que diga la sesión. */
  protected readonly conLogros = computed(() => this.preferencias.actuales().logros);
  /** Si salen en la pantalla los de esta sesión. */
  protected readonly salenLogros = computed(() => this.conLogros() && this.sesion().logros);
  protected readonly textoLogros = computed(() => {
    if (!this.conLogros()) return TEXTOS.sesion.logrosApagados;
    return this.sesion().logros ? TEXTOS.sesion.callarLogros : TEXTOS.sesion.mostrarLogros;
  });

  private readonly situacion = computed(() => this.sesion().situacion);

  constructor() {
    // El motivo es de una pausa concreta: en la siguiente se empieza de cero.
    effect(() => {
      this.situacion();
      this.motivoGuardado.set(false);
    });
  }

  protected elegirProyecto(suceso: Event): void {
    const id = Number((suceso.target as HTMLSelectElement).value);
    void this.peticion.ejecutar(() => this.nucleo.elegirProyecto(id));
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.datos.elegirPlantilla(valor ? Number(valor) : null));
  }

  protected iniciar(): void {
    void this.peticion.ejecutar(() => this.nucleo.iniciar());
  }

  protected pausar(): void {
    void this.peticion.ejecutar(() => this.nucleo.pausar());
  }

  protected seguir(): void {
    void this.peticion.ejecutar(() => this.nucleo.seguir());
  }

  protected ofuscar(): void {
    void this.peticion.ejecutar(() => this.nucleo.ofuscar(!this.sesion().ofuscada));
  }

  protected cambiarLogros(): void {
    if (!this.conLogros()) return;
    void this.peticion.ejecutar(() => this.nucleo.mostrarLogros(!this.sesion().logros));
  }

  protected finalizar(): void {
    void this.peticion.ejecutar(() => this.nucleo.abrirResumen());
  }

  protected async guardarMotivo(suceso: SubmitEvent): Promise<void> {
    const motivo = String(leerFormulario(suceso).get('motivo'));
    this.motivoGuardado.set(await this.peticion.ejecutar(() => this.datos.anotarMotivo(motivo)));
  }
}
