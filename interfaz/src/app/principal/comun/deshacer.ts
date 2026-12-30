import { toast } from '@spartan-ng/brain/sonner';
import { TEXTOS } from '../../textos';

/** Lo que dura a la vista el aviso con «Deshacer». */
const PARA_DESHACER = 6_000;

/**
 * Dice lo que se acaba de hacer, con un botón para deshacerlo. Si deshacerlo falla, lo dice, con
 * `siFalla` detrás.
 */
export function ofrecerDeshacer(hecho: string, deshacer: () => Promise<void>, siFalla = ''): void {
  const intentar = async () => {
    try {
      await deshacer();
    } catch (error) {
      console.error(error);
      toast.error(`${String(error)} ${siFalla}`.trim());
    }
  };
  toast(hecho, {
    duration: PARA_DESHACER,
    action: { label: TEXTOS.comun.deshacer, onClick: () => void intentar() },
  });
}
