import { Component, computed, inject } from '@angular/core';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Peticion } from '../../peticion';
import { Preferencias, PreferenciasService } from '../../preferencias.service';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';

/** Las preferencias que son un interruptor. */
type Interruptor = {
  [Clave in keyof Preferencias]: Preferencias[Clave] extends boolean ? Clave : never;
}[keyof Preferencias];

/** Los sonidos, los hitos y el movimiento. Cada cambio se guarda al momento. */
@Component({
  selector: 'app-sonido-y-movimiento',
  imports: [Fallo, HlmInputImports],
  templateUrl: './sonido-y-movimiento.html',
  styleUrl: './sonido-y-movimiento.css',
})
export class SonidoYMovimiento {
  private readonly servicio = inject(PreferenciasService);
  private readonly sonido = inject(SonidoService);

  protected readonly textos = TEXTOS.sonidoYMovimiento;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

  /** Los grupos de sonidos, que se apagan por separado. */
  protected readonly grupos = ['sonido_hitos', 'sonido_premios', 'sonido_botones'] as const;
  protected readonly enSilencio = computed(() => !this.preferencias().sonido);

  protected alternar(clave: Interruptor, suceso: Event): void {
    const activado = (suceso.target as HTMLInputElement).checked;
    this.cambiar({ [clave]: activado });
  }

  /** Cambia el volumen y toca un hito, para oír cómo queda. */
  protected async cambiarVolumen(suceso: Event): Promise<void> {
    const volumen = Number((suceso.target as HTMLInputElement).value);
    if (await this.cambiar({ volumen })) this.sonido.tocar('hito', 2);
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
