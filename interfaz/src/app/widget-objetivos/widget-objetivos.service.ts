import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Objetivo } from '../objetivos/tipos';

/** Lo que un widget de objetivos pide al núcleo, que sabe cuál es por el nombre de su ventana. */
@Injectable({ providedIn: 'root' })
export class WidgetObjetivosService {
  /** Los objetivos que enseña, con cómo van hoy. */
  objetivos(): Promise<Objetivo[]> {
    return invoke('objetivos_del_widget');
  }

  /** Empieza una sesión con lo que queda hoy de un objetivo. */
  iniciar(id: number): Promise<void> {
    return invoke('iniciar_objetivo', { id });
  }

  /** Dice cuánto ocupa de alto, para que su ventana mida lo mismo. */
  medir(alto: number): Promise<void> {
    return invoke('medir_widget', { alto });
  }

  /** Avisa cuando se guarda lo escrito o cambia algún objetivo. */
  async alCambiar(accion: () => void): Promise<void> {
    await listen('guardado', accion);
    await listen('objetivos', accion);
  }
}
