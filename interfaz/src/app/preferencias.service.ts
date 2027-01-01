import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Con qué colores se ve una ventana. «sistema» son los de Windows. */
export type Tema = 'sistema' | 'claro' | 'oscuro';

/** Las dos ventanas de la aplicación. Cada una tiene sus sonidos, su tema y su zoom. */
export type Ventana = 'principal' | 'widget';

/** La esquina de la pantalla en la que salen los logros. */
export type Esquina = 'arriba_izquierda' | 'arriba_derecha' | 'abajo_izquierda' | 'abajo_derecha';

/** Coincide con `Preferencias` en `crates/datos/src/ajustes.rs`. */
export interface Preferencias {
  /** Calla las dos ventanas y las alarmas, sin tocar lo elegido para cada una. */
  silencio: boolean;
  sonido_principal: boolean;
  /** De 0 a 100. */
  volumen_principal: number;
  premios_principal: boolean;
  botones_principal: boolean;
  reducir_movimiento_principal: boolean;
  sonido_widget: boolean;
  volumen_widget: number;
  hitos_widget: boolean;
  premios_widget: boolean;
  botones_widget: boolean;
  reducir_movimiento_widget: boolean;
  /** Cada cuántas palabras hay un hito, si la plantilla no dice otra cosa. Con 0 no hay. */
  palabras_por_hito: number;
  /** Si los logros salen en la pantalla. Sin esto no salen, diga lo que diga la sesión. */
  logros: boolean;
  /** Los grupos de logros de serie que salen. Los demás se guardan igual. */
  logros_rachas: boolean;
  logros_concentracion: boolean;
  logros_superarse: boolean;
  logros_progreso: boolean;
  /** Los segundos que se queda cada uno, de 2 a 30. */
  segundos_logro: number;
  esquina_logros: Esquina;
  /** La que pasa delante al interrumpir una sesión, si el widget está quitado. */
  noticia_sin_widget: Ventana;
  tema_principal: Tema;
  tema_widget: Tema;
  /** En tanto por ciento. */
  zoom_principal: number;
  zoom_widget: number;
  /** En tanto por ciento, del 40 al 100. */
  opacidad_widget: number;
  /** Si con el ratón encima tiene otra opacidad, y cuál. */
  cambiar_opacidad_encima: boolean;
  opacidad_widget_encima: number;
  /** No se puede arrastrar. */
  bloquear_widget: boolean;
  /** Si se ve el calendario en el apartado de los objetivos. */
  calendario_objetivos: boolean;
  /** Los días que se puede recuperar lo borrado. */
  dias_papelera: number;
}

/** Hasta que responde el núcleo, en silencio: es mejor callar que sonar sin permiso. */
export const EN_SILENCIO: Preferencias = {
  silencio: false,
  sonido_principal: false,
  volumen_principal: 0,
  premios_principal: false,
  botones_principal: false,
  reducir_movimiento_principal: false,
  sonido_widget: false,
  volumen_widget: 0,
  hitos_widget: false,
  premios_widget: false,
  botones_widget: false,
  reducir_movimiento_widget: false,
  palabras_por_hito: 100,
  logros: true,
  logros_rachas: true,
  logros_concentracion: true,
  logros_superarse: true,
  logros_progreso: true,
  segundos_logro: 5,
  esquina_logros: 'abajo_derecha',
  noticia_sin_widget: 'widget',
  tema_principal: 'sistema',
  tema_widget: 'oscuro',
  zoom_principal: 100,
  zoom_widget: 100,
  opacidad_widget: 100,
  cambiar_opacidad_encima: false,
  opacidad_widget_encima: 100,
  bloquear_widget: false,
  calendario_objetivos: true,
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
