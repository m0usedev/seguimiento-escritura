import { Injectable, computed, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { TEXTOS } from '../textos';
import { Objetivo } from './tipos';

/** El número de un objetivo o, vacío, el calendario. Es `Elemento` en `widgets.rs`. */
export type Elemento = number | null;

/** Algo que puede enseñar el widget. Coincide con `Elegible` en `crates/datos/src/widgets.rs`. */
export interface Elegible {
  id: Elemento;
  nombre: string;
  /** Si lo enseña el widget. */
  elegido: boolean;
}

/** Lo que enseña la vista. Coincide con `VistaDelWidget` en `crates/datos/src/objetivos.rs`. */
interface VistaDelWidget {
  objetivos: Objetivo[];
  calendario: number | null;
}

/** Los objetivos que enseña el widget y su calendario. Se eligen en él y en los ajustes. */
@Injectable({ providedIn: 'root' })
export class ObjetivosDelWidget {
  private readonly leido = signal<VistaDelWidget | null>(null);

  /** Los que enseña, en su orden y con cómo van hoy. Vacío hasta que se leen. */
  readonly objetivos = computed(() => this.leido()?.objetivos ?? null);
  /** Cuántas barras van delante del calendario. Vacío si no se enseña. */
  readonly calendario = computed(() => this.leido()?.calendario ?? null);

  /** Los vuelve a leer. */
  async leer(): Promise<void> {
    this.leido.set(await invoke<VistaDelWidget>('objetivos_del_widget'));
  }

  /** Empieza una sesión con lo que queda hoy de un objetivo. */
  iniciar(id: number): Promise<void> {
    return invoke('iniciar_objetivo', { id });
  }

  /** El calendario y los objetivos en marcha: primero lo que enseña, en su orden. */
  async paraElegir(): Promise<Elegible[]> {
    const elegibles =
      await invoke<(Omit<Elegible, 'nombre'> & { nombre: string | null })[]>(
        'elementos_para_elegir',
      );
    // El calendario llega sin nombre.
    return elegibles.map((uno) => ({
      ...uno,
      nombre: uno.nombre ?? TEXTOS.elegirObjetivos.calendario,
    }));
  }

  /** Elige qué enseña y en qué orden. */
  elegir(elementos: Elemento[]): Promise<void> {
    return invoke('elegir_elementos_del_widget', { elementos });
  }

  /** Avisa cuando cambia algún objetivo o cuáles se enseñan. Devuelve cómo dejar de escuchar. */
  alCambiar(accion: () => void): Promise<() => void> {
    return listen('objetivos', accion);
  }

  /** Avisa cuando se guarda lo escrito. Devuelve cómo dejar de escuchar. */
  alGuardar(accion: () => void): Promise<() => void> {
    return listen('guardado', accion);
  }
}
