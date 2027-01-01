import { VistaSesion } from '../nucleo.service';

/** Lo que puede enseñar el widget. */
export type Vista = 'objetivos' | 'sesion';

/** Lo que decide si cambia de vista. */
type Momento = Pick<VistaSesion, 'situacion' | 'cumplida'>;

/**
 * La vista a la que pasa el widget por su cuenta cuando cambia la sesión. Vacía si se queda en la
 * que esté. `antes` está vacío la primera vez, al abrirse.
 */
export function vistaTras(antes: Momento | null, ahora: Momento): Vista | null {
  // Al abrirse con una sesión a medias, para continuarla o finalizarla.
  if (!antes) return ahora.situacion === 'ninguna' ? 'objetivos' : 'sesion';
  const empieza = !enMarcha(antes) && enMarcha(ahora);
  const daLaNoticia = !antes.cumplida && ahora.cumplida;
  if (empieza || daLaNoticia) return 'sesion';
  // Se ha guardado y cerrado el resumen.
  const acaba = antes.situacion !== 'ninguna' && ahora.situacion === 'ninguna';
  return acaba ? 'objetivos' : null;
}

function enMarcha({ situacion }: Momento): boolean {
  return situacion === 'activa' || situacion === 'en_pausa';
}
