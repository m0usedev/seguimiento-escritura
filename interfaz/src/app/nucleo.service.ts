import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Cómo está la sesión. Coincide con `Vista` en `src-tauri/src/estado.rs`. */
export interface VistaSesion {
  activa: boolean;
  contando: boolean;
  palabras: number;
}

const SIN_SESION: VistaSesion = { activa: false, contando: false, palabras: 0 };

/** Única puerta entre la interfaz y el núcleo en Rust. */
@Injectable({ providedIn: 'root' })
export class NucleoService {
  private readonly vista = signal<VistaSesion>(SIN_SESION);

  /** Estado de la sesión, siempre al día. */
  readonly sesion = this.vista.asReadonly();

  /** Empieza a recibir los avisos del núcleo y pide el estado actual. */
  async conectar(): Promise<void> {
    // Primero se escucha y después se pregunta, para no perder un cambio entre medias.
    await listen<VistaSesion>('sesion', (aviso) => this.vista.set(aviso.payload));
    this.vista.set(await invoke<VistaSesion>('consultar_sesion'));
  }

  /** Inicia una sesión. El resultado llega como aviso. */
  iniciar(): Promise<void> {
    return invoke('iniciar_sesion');
  }

  /** Finaliza la sesión. El resultado llega como aviso. */
  finalizar(): Promise<void> {
    return invoke('finalizar_sesion');
  }
}
