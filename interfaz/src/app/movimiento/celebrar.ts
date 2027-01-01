import { Recompensa } from '../nucleo.service';
import { SonidoService } from '../sonido.service';
import { bote, papelitos } from './animar';

/** Celebra la meta principal: suena, la cifra del avance bota y hay papelitos. */
export function celebrar(
  { en_silencio }: Recompensa,
  cifra: Element | undefined,
  sonido: SonidoService,
): void {
  if (!en_silencio) sonido.tocar('premio');
  if (!cifra) return;
  void bote(cifra, 1.2);
  papelitos(cifra);
}
