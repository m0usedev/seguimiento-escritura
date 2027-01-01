import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Tarjeta } from './tipos';

/** Lo que la ventana de los logros habla con el núcleo. */
@Injectable({ providedIn: 'root' })
export class LogrosService {
  /** Avisa cuando hay logros nuevos que recoger. */
  async alLlegar(accion: () => void): Promise<void> {
    await listen('logros', accion);
  }

  /** Los que hay que enseñar. Solo se pueden recoger una vez. */
  recoger(): Promise<Tarjeta[]> {
    return invoke('recoger_logros');
  }

  /** Dice cuánto ocupan de alto, para que su ventana mida lo mismo, y la enseña. */
  medir(alto: number): Promise<void> {
    return invoke('medir_logros', { alto });
  }

  /** Cierra la ventana, salvo que hayan llegado más. Entonces dice que no. */
  cerrar(): Promise<boolean> {
    return invoke('cerrar_logros');
  }
}
