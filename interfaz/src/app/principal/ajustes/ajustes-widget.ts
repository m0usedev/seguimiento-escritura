import { Component, inject } from '@angular/core';
import { ElegirObjetivos } from '../../objetivos/elegir-objetivos';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { LugarWidget } from './lugar-widget';

/**
 * El widget: qué objetivos enseña, dónde aparece, si se puede arrastrar y cuánto deja ver lo que
 * tiene detrás.
 */
@Component({
  selector: 'app-ajustes-widget',
  imports: [ElegirObjetivos, Fallo, LugarWidget],
  templateUrl: './ajustes-widget.html',
})
export class AjustesWidget {
  private readonly servicio = inject(PreferenciasService);

  protected readonly textos = TEXTOS.ajustesWidget;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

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
