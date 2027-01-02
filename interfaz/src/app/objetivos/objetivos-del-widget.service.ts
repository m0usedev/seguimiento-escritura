import { Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { MesDeObjetivo, Objetivo } from './tipos';

/** Un mes ya leído, con los objetivos que salen en él. */
export interface MesLeido {
  primero: string;
  objetivos: Objetivo[];
  meses: MesDeObjetivo[];
}

/** Los objetivos que están puestos en el widget y los días de su calendario. */
@Injectable({ providedIn: 'root' })
export class ObjetivosDelWidget {
  private readonly leidos = signal<Objetivo[] | null>(null);
  /** Los de todas las pestañas, con cómo van hoy. Vacío hasta que se leen. */
  readonly objetivos = this.leidos.asReadonly();

  /** Los vuelve a leer. */
  async leer(): Promise<void> {
    this.leidos.set(await invoke<Objetivo[]>('objetivos_del_widget'));
  }

  /** Lee un mes de todos los objetivos en marcha, los enseñe el widget o no. */
  async leerMes(primero: string): Promise<MesLeido> {
    const [objetivos, meses] = await Promise.all([
      invoke<Objetivo[]>('listar_objetivos'),
      invoke<MesDeObjetivo[]>('calendario_de_todos', { mes: primero }),
    ]);
    return { primero, objetivos, meses };
  }

  /** Empieza una sesión con lo que queda hoy de un objetivo. */
  iniciar(id: number): Promise<void> {
    return invoke('iniciar_objetivo', { id });
  }

  /** Avisa cuando cambia algún objetivo o la pizarra. Devuelve cómo dejar de escuchar. */
  alCambiar(accion: () => void): Promise<() => void> {
    return listen('objetivos', accion);
  }

  /** Avisa cuando se guarda lo escrito. Devuelve cómo dejar de escuchar. */
  alGuardar(accion: () => void): Promise<() => void> {
    return listen('guardado', accion);
  }
}
