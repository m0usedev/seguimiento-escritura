import { VistaSesion } from '../nucleo.service';

/** Lo que decide si se cambia de pestaña. */
type Momento = Pick<VistaSesion, 'situacion' | 'cumplida'>;

/**
 * Lo que hace el widget por su cuenta cuando cambia la sesión: abrir su pestaña, volver a la de
 * antes o nada. `antes` está vacío la primera vez, al abrirse.
 */
export function trasSesion(antes: Momento | null, ahora: Momento): 'abrir' | 'volver' | null {
  // Al abrirse con una sesión a medias, para continuarla o finalizarla.
  if (!antes) return ahora.situacion === 'ninguna' ? null : 'abrir';
  const empieza = !enMarcha(antes) && enMarcha(ahora);
  const daLaNoticia = !antes.cumplida && ahora.cumplida;
  if (empieza || daLaNoticia) return 'abrir';
  // Se ha guardado y cerrado el resumen.
  return antes.situacion !== 'ninguna' && ahora.situacion === 'ninguna' ? 'volver' : null;
}

function enMarcha({ situacion }: Momento): boolean {
  return situacion === 'activa' || situacion === 'en_pausa';
}
