import { Component, computed, inject, input } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Peticion } from '../../peticion';
import { Preferencias, PreferenciasService, Ventana } from '../../preferencias.service';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';

/** Las preferencias que son un interruptor. */
type Interruptor = {
  [Clave in keyof Preferencias]: Preferencias[Clave] extends boolean ? Clave : never;
}[keyof Preferencias];

/** Los sonidos que tiene cada ventana, que se apagan por separado. */
const GRUPOS = {
  principal: ['premios_principal', 'botones_principal'],
  widget: ['hitos_widget', 'premios_widget', 'botones_widget'],
} as const;

/** Los sonidos y el movimiento de una de las ventanas. Cada cambio se guarda al momento. */
@Component({
  selector: 'app-sonido-y-movimiento',
  imports: [Fallo, HlmInputImports],
  templateUrl: './sonido-y-movimiento.html',
  styleUrl: './sonido-y-movimiento.css',
})
export class SonidoYMovimiento {
  /** De qué ventana son. */
  readonly ventana = input.required<Ventana>();

  private readonly servicio = inject(PreferenciasService);
  private readonly sonido = inject(SonidoService);

  protected readonly textos = TEXTOS.sonidoYMovimiento;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

  protected readonly grupos = computed(() => GRUPOS[this.ventana()]);
  protected readonly activado = computed(() => this.preferencias()[`sonido_${this.ventana()}`]);

  protected alternar(clave: Interruptor, suceso: Event): void {
    const activado = (suceso.target as HTMLInputElement).checked;
    void this.cambiar({ [clave]: activado });
  }

  /** Cambia el volumen y toca un hito, para oír cómo queda. */
  protected async cambiarVolumen(suceso: Event): Promise<void> {
    const volumen = Number((suceso.target as HTMLInputElement).value);
    if (await this.cambiar({ [`volumen_${this.ventana()}`]: volumen })) {
      this.sonido.probar(volumen);
    }
  }

  /** Vacío o cero desactiva los hitos. */
  protected cambiarHitos(suceso: Event): void {
    const palabras = Number((suceso.target as HTMLInputElement).value);
    void this.cambiar({ palabras_por_hito: palabras });
  }

  private cambiar(cambios: Partial<Preferencias>): Promise<boolean> {
    return this.peticion.ejecutar(() => this.servicio.cambiar(cambios));
  }
}
