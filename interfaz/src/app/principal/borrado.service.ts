import { Injectable, inject } from '@angular/core';
import { TEXTOS } from '../textos';
import { ofrecerDeshacer } from './comun/deshacer';
import { DatosService, TipoBorrado } from './datos.service';

/** Manda cosas a la papelera y enseña un aviso con «Deshacer», que las saca de ella. */
@Injectable({ providedIn: 'root' })
export class BorradoService {
  private readonly datos = inject(DatosService);

  /**
   * Borra algo. `releer` vuelve a cargar la lista en la que estaba, al borrarlo y al
   * deshacerlo. Si no se puede borrar, falla y no enseña ningún aviso.
   */
  async borrar(tipo: TipoBorrado, id: number, releer: () => Promise<void>): Promise<void> {
    await this.datos.borrar(tipo, id);
    await releer();
    const recuperar = async () => {
      await this.datos.recuperar(tipo, id);
      await releer();
    };
    // Aunque falle, sigue estando en la papelera.
    ofrecerDeshacer(TEXTOS.papelera.borrado[tipo], recuperar, TEXTOS.papelera.sigueAhi);
  }
}
