import { Injectable, signal } from '@angular/core';
import { Edicion } from '../nucleo.service';

/** Lo que se ha pedido editar desde el widget o desde la barra de la sesión. */
@Injectable({ providedIn: 'root' })
export class EdicionService {
  /** Lo borra el apartado que abre su formulario. */
  readonly pedida = signal<Edicion | null>(null);
}
