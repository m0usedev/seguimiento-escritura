import { Recompensa } from '../nucleo.service';
import { SonidoService } from '../sonido.service';
import { bote, papelitos } from './animar';

/** Celebra un hito o una meta: suena, la cifra del avance bota y, en una meta, hay papelitos. */
export function celebrar(
  { tipo, hito, en_silencio }: Recompensa,
  cifra: Element | undefined,
  sonido: SonidoService,
): void {
  const esMeta = tipo === 'meta';
  if (!en_silencio) sonido.tocar(esMeta ? 'premio' : 'hito', hito);
  if (!cifra) return;
  void bote(cifra, esMeta ? 1.2 : 1.12);
  if (esMeta) papelitos(cifra);
}
