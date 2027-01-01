import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Objetivo } from './tipos';

/** Un objetivo en marcha. Coincide con `Elegible` en `crates/datos/src/widgets.rs`. */
export interface Elegible {
  id: number;
  nombre: string;
  /** Si lo enseña el widget. */
  elegido: boolean;
}

/** Los objetivos que enseña el widget. Se eligen en él y en los ajustes. */
@Injectable({ providedIn: 'root' })
export class ObjetivosDelWidget {
  private readonly leidos = signal<Objetivo[] | null>(null);

  /** Los que enseña, en su orden y con cómo van hoy. Vacío hasta que se leen. */
  readonly objetivos = this.leidos.asReadonly();

  /** Los vuelve a leer. */
  async leer(): Promise<void> {
    this.leidos.set(await invoke<Objetivo[]>('objetivos_del_widget'));
  }

  /** Empieza una sesión con lo que queda hoy de un objetivo. */
  iniciar(id: number): Promise<void> {
    return invoke('iniciar_objetivo', { id });
  }

  /** Todos los que están en marcha: primero los que enseña, en su orden. */
  paraElegir(): Promise<Elegible[]> {
    return invoke('objetivos_para_elegir');
  }

  /** Elige cuáles enseña y en qué orden. */
  elegir(objetivos: number[]): Promise<void> {
    return invoke('elegir_objetivos_del_widget', { objetivos });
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
