import { Injectable, inject } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { TEXTOS } from '../textos';
import { DatosService, TipoBorrado } from './datos.service';

/** Lo que dura a la vista el aviso con «Deshacer». Después sigue estando en la papelera. */
const PARA_DESHACER = 6_000;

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
    toast(TEXTOS.papelera.borrado[tipo], {
      duration: PARA_DESHACER,
      action: {
        label: TEXTOS.comun.deshacer,
        onClick: () => void this.deshacer(tipo, id, releer),
      },
    });
  }

  private async deshacer(
    tipo: TipoBorrado,
    id: number,
    releer: () => Promise<void>,
  ): Promise<void> {
    try {
      await this.datos.recuperar(tipo, id);
      await releer();
    } catch (error) {
      console.error(error);
      toast.error(`${String(error)} ${TEXTOS.papelera.sigueAhi}`);
    }
  }
}
