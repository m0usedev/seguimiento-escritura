import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { HlmTabsImports } from '@spartan-ng/helm/tabs';
import { Indicador } from '../../movimiento/indicador';
import { NucleoService } from '../../nucleo.service';
import { TEXTOS } from '../../textos';
import { AMano } from '../a-mano/a-mano';
import { Historial } from '../historial/historial';
import { PlantillasService } from '../plantillas.service';
import { Plantillas } from '../plantillas/plantillas';
import { Resumen } from '../resumen/resumen';

/**
 * Lo que se ha hecho y con qué se empieza: el historial y las plantillas. En su sitio
 * salen el resumen, al finalizar, y el formulario para empezar a mano.
 */
@Component({
  selector: 'app-sesiones',
  imports: [AMano, Historial, HlmTabsImports, Indicador, Plantillas, Resumen],
  templateUrl: './sesiones.html',
})
export class Sesiones {
  /** Si se está configurando una sesión a mano. */
  readonly aMano = input.required<boolean>();
  readonly cerrarAMano = output();

  protected readonly textos = TEXTOS.principal;
  protected readonly pestana = signal('historial');

  private readonly sesion = inject(NucleoService).sesion;
  protected readonly enResumen = computed(() => this.sesion().situacion === 'resumen');

  constructor() {
    const { porEditar } = inject(PlantillasService);
    effect(() => {
      if (porEditar() !== null) this.pestana.set('plantillas');
    });
  }
}
