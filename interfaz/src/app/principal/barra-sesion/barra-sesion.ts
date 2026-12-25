import { Component, computed, effect, inject, output, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSettings2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares, fechaYHora } from '../../formato';
import { marcadorDe } from '../../marcador';
import { Cifra } from '../../movimiento/cifra';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Apartado } from '../barra-lateral/barra-lateral';
import { BorradoService } from '../borrado.service';
import { Aviso } from '../comun/aviso';
import { Fallo } from '../comun/fallo';
import { DatosService } from '../datos.service';
import { leerFormulario } from '../formularios';
import { PlantillasService } from '../plantillas.service';

/** La sesión, siempre a la vista: cómo va y los botones para empezarla, pararla y acabarla. */
@Component({
  selector: 'app-barra-sesion',
  imports: [Aviso, Cifra, Fallo, HlmButtonImports, HlmInputImports, NgIcon],
  viewProviders: [provideIcons({ lucideSettings2 })],
  templateUrl: './barra-sesion.html',
  styleUrl: './barra-sesion.css',
})
export class BarraSesion {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);
  private readonly almacen = inject(PlantillasService);
  private readonly borrado = inject(BorradoService);

  /** Se ha pedido ir a un apartado. */
  readonly ir = output<Apartado>();
  /** Se ha pedido empezar eligiendo cada opción. */
  readonly configurar = output();

  protected readonly textos = TEXTOS.barraSesion;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly fechaYHora = fechaYHora;

  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly plantillas = computed(() => this.almacen.todas() ?? []);
  protected readonly peticion = new Peticion();
  protected readonly motivoGuardado = signal(false);

  private readonly situacion = computed(() => this.sesion().situacion);

  constructor() {
    void this.peticion.ejecutar(() => this.almacen.cargar());
    // El motivo es de una pausa concreta: en la siguiente se empieza de cero.
    effect(() => {
      this.situacion();
      this.motivoGuardado.set(false);
    });
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.datos.elegirPlantilla(valor ? Number(valor) : null));
  }

  /** Inicia la sesión. Antes acaba lo que se está borrando, por si era su plantilla. */
  protected iniciar(): void {
    void this.peticion.ejecutar(async () => {
      await this.borrado.terminarTodo();
      await this.nucleo.iniciar();
    });
  }

  protected pausar(): void {
    void this.peticion.ejecutar(() => this.nucleo.pausar());
  }

  protected seguir(): void {
    void this.peticion.ejecutar(() => this.nucleo.seguir());
  }

  protected finalizar(): void {
    void this.peticion.ejecutar(() => this.nucleo.abrirResumen());
  }

  protected async guardarMotivo(suceso: SubmitEvent): Promise<void> {
    const motivo = String(leerFormulario(suceso).get('motivo'));
    this.motivoGuardado.set(await this.peticion.ejecutar(() => this.datos.anotarMotivo(motivo)));
  }
}
