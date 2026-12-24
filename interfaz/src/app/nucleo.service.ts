import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** El proyecto elegido, tal como se enseña en el widget. */
export interface ProyectoElegido {
  id: number;
  nombre: string;
  color: string;
}

/** Cómo está la sesión. Coincide con `Vista` en `src-tauri/src/estado.rs`. */
export interface VistaSesion {
  activa: boolean;
  contando: boolean;
  escritas: number;
  borradas: number;
  avance: number;
  proyecto: ProyectoElegido | null;
  fallo_al_guardar: boolean;
}

export const SIN_SESION: VistaSesion = {
  activa: false,
  contando: false,
  escritas: 0,
  borradas: 0,
  avance: 0,
  proyecto: null,
  fallo_al_guardar: false,
};

/** La sesión: la sigue en directo y permite iniciarla y finalizarla. */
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

  /** Inicia una sesión. Si no hay proyecto, el núcleo abre la ventana principal. */
  iniciar(): Promise<void> {
    return invoke('iniciar_sesion');
  }

  /** Finaliza la sesión. El resultado llega como aviso. */
  finalizar(): Promise<void> {
    return invoke('finalizar_sesion');
  }

  /** Abre la ventana principal. */
  abrirPrincipal(): Promise<void> {
    return invoke('abrir_principal');
  }
}
