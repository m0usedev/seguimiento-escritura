import { Component, inject } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { Peticion } from '../../peticion';
import { PizarraService } from '../../pizarra/pizarra.service';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { LugarWidget } from './lugar-widget';

/**
 * El widget: cómo se cambia lo que enseña, dónde aparece, si se puede arrastrar y cuánto deja ver lo que
 * tiene detrás.
 */
@Component({
  selector: 'app-ajustes-widget',
  imports: [Fallo, HlmButtonImports, LugarWidget],
  templateUrl: './ajustes-widget.html',
})
export class AjustesWidget {
  private readonly servicio = inject(PreferenciasService);
  private readonly pizarra = inject(PizarraService);

  protected readonly textos = TEXTOS.ajustesWidget;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

  /** Lo que enseña se elige en el propio widget: se trae y se abre editando. */
  protected editar(): void {
    void this.peticion.ejecutar(() => this.pizarra.editarWidget());
  }

  protected marcar(cual: 'bloquear_widget' | 'cambiar_opacidad_encima', suceso: Event): void {
    const { checked } = suceso.target as HTMLInputElement;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [cual]: checked }));
  }

  protected cambiarOpacidad(
    cual: 'opacidad_widget' | 'opacidad_widget_encima',
    suceso: Event,
  ): void {
    const { value } = suceso.target as HTMLInputElement;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [cual]: Number(value) }));
  }
}
