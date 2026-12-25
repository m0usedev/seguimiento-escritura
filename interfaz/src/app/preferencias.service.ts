import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Con qué colores se ve una ventana. «sistema» son los de Windows. */
export type Tema = 'sistema' | 'claro' | 'oscuro';

/** Sonido, movimiento, hitos, aspecto y papelera. Coincide con `Preferencias` en `crates/datos/src/ajustes.rs`. */
export interface Preferencias {
  sonido: boolean;
  /** De 0 a 100. */
  volumen: number;
  sonido_botones: boolean;
  sonido_hitos: boolean;
  sonido_premios: boolean;
  reducir_movimiento: boolean;
  /** Cada cuántas palabras hay un hito. Con 0 no hay ninguno. */
  palabras_por_hito: number;
  tema_principal: Tema;
  tema_widget: Tema;
  /** En tanto por ciento. */
  zoom_principal: number;
  zoom_widget: number;
  /** Los días que se puede recuperar lo borrado. */
  dias_papelera: number;
}

/** Hasta que responde el núcleo, en silencio: es mejor callar que sonar sin permiso. */
export const EN_SILENCIO: Preferencias = {
  sonido: false,
  volumen: 0,
  sonido_botones: false,
  sonido_hitos: false,
  sonido_premios: false,
  reducir_movimiento: false,
  palabras_por_hito: 100,
  tema_principal: 'sistema',
  tema_widget: 'oscuro',
  zoom_principal: 100,
  zoom_widget: 100,
  dias_papelera: 5,
};

/** Las preferencias, siempre al día en las dos ventanas. */
@Injectable({ providedIn: 'root' })
export class PreferenciasService {
  private readonly guardadas = signal(EN_SILENCIO);
  readonly actuales = this.guardadas.asReadonly();

  /** Empieza a recibir los cambios y pide las actuales. */
  async conectar(): Promise<void> {
    await listen<Preferencias>('preferencias', (aviso) => this.guardadas.set(aviso.payload));
    this.guardadas.set(await invoke<Preferencias>('consultar_preferencias'));
  }

  /** Cambia algunas y conserva las demás. El núcleo avisa después a las dos ventanas. */
  async cambiar(cambios: Partial<Preferencias>): Promise<void> {
    const preferencias = { ...this.guardadas(), ...cambios };
    await invoke('guardar_preferencias', { preferencias });
    this.guardadas.set(preferencias);
  }
}
