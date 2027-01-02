import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { numerar } from './pizarra';
import { Opcion, Pizarra } from './tipos';

/** La pizarra del widget: sus pestañas y los paneles que hay en cada una. */
@Injectable({ providedIn: 'root' })
export class PizarraService {
  private readonly leida = signal<Pizarra | null>(null);
  /** Lo que se ve. Vacío hasta que se lee. */
  readonly actual = this.leida.asReadonly();
  /** Todo lo que se puede poner. Solo se lee al editar. */
  readonly opciones = signal<Opcion[]>([]);

  /** Se guarda de uno en uno, para que el último cambio sea siempre el que queda. */
  private cola: Promise<unknown> = Promise.resolve();
  private porGuardar = 0;

  /** La vuelve a leer, salvo si hay cambios de camino: entonces manda lo que se ve. */
  async leer(): Promise<void> {
    if (this.porGuardar) return;
    const nueva = await invoke<Pizarra>('consultar_pizarra');
    if (!this.porGuardar) this.leida.set(numerar(nueva, this.leida()));
  }

  async leerOpciones(): Promise<void> {
    this.opciones.set(await invoke<Opcion[]>('opciones_de_la_pizarra'));
  }

  /** Enseña la pizarra nueva y la guarda. Si no se puede, vuelve a la que hay de verdad. */
  guardar(nueva: Pizarra): Promise<void> {
    if (nueva === this.leida()) return Promise.resolve();
    this.leida.set(nueva);
    this.porGuardar++;
    const guardado = this.cola.then(async () => {
      try {
        await invoke('guardar_pizarra', { pizarra: nueva });
      } finally {
        this.porGuardar--;
      }
    });
    this.cola = guardado.catch(() => this.leer()).catch((error: unknown) => console.error(error));
    return guardado;
  }

  /** Si desde los ajustes se ha pedido editarla. Solo se puede recoger una vez. */
  recogerEdicion(): Promise<boolean> {
    return invoke('recoger_edicion_del_widget');
  }

  /** Avisa cuando se pide desde los ajustes con el widget ya abierto. */
  async alPedirEdicion(recoger: () => void): Promise<void> {
    await listen('editar_widget', recoger);
  }

  /** Abre el widget y lo pone a editar. Lo piden los ajustes. */
  editarWidget(): Promise<void> {
    return invoke('editar_widget');
  }
}
