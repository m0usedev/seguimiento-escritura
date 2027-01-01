import { Signal, computed } from '@angular/core';
import { conMillares, duracion, tiempoConExtra } from './formato';
import { VistaSesion } from './nucleo.service';
import { relojDe } from './reloj';
import { TEXTOS } from './textos';

const textos = TEXTOS.sesion;

/** Lo que enseñan de la sesión el widget y la ventana principal, ya escrito. */
export interface Marcador {
  estado: string;
  tiempo: string;
  /** Lo trabajado sin más, aunque se haya pasado la meta. */
  trabajado: string;
  /** De 0 a 1: la parte hecha de la meta que manda. */
  progreso: number | null;
  /** Lo que falta para cada meta. Vacío si no hay meta. */
  faltaTiempo: string;
  faltaPalabras: string;
}

/** Prepara el marcador y lo mantiene al día. Se crea dentro de un componente. */
export function marcadorDe(sesion: Signal<VistaSesion>): Signal<Marcador> {
  const trabajado = relojDe(sesion);
  return computed(() => {
    const vista = sesion();
    const segundos = trabajado();
    return {
      estado: textoDeEstado(vista),
      tiempo: tiempoConExtra(segundos, vista.meta_minutos),
      trabajado: duracion(segundos),
      progreso: progresoDe(vista, segundos),
      faltaTiempo:
        vista.meta_minutos === null ? '' : falta(vista.meta_minutos * 60 - segundos, duracion),
      faltaPalabras:
        vista.meta_palabras === null ? '' : falta(vista.meta_palabras - vista.avance, conMillares),
    };
  });
}

function progresoDe(vista: VistaSesion, segundos: number): number | null {
  if (vista.meta_principal === 'ninguna') return null;
  const [hecho, meta] = mandaElTiempo(vista)
    ? [segundos, (vista.meta_minutos ?? 0) * 60]
    : [vista.avance, vista.meta_palabras ?? 0];
  return meta ? Math.min(1, Math.max(0, hecho / meta)) : null;
}

/**
 * Si la meta que da la sesión por cumplida es la de tiempo. Es la misma regla que
 * `Metas::principal` en `crates/nucleo/src/metas.rs`: si falta la elegida, manda la otra.
 * Con «ninguna» no manda ninguna de las dos.
 */
export function mandaElTiempo(
  metas: Pick<VistaSesion, 'meta_minutos' | 'meta_palabras' | 'meta_principal'>,
): boolean {
  if (!metas.meta_minutos || metas.meta_principal === 'ninguna') return false;
  return metas.meta_principal === 'tiempo' || !metas.meta_palabras;
}

function falta(cuanto: number, escribir: (numero: number) => string): string {
  return cuanto > 0 ? `${textos.faltan} ${escribir(cuanto)}` : textos.metaCumplida;
}

/** Dice si se está contando y, en pausa, por qué. */
function textoDeEstado(vista: VistaSesion): string {
  switch (vista.situacion) {
    case 'interrumpida':
      return textos.interrumpida;
    case 'resumen':
      return vista.fin_editable ? textos.faltaHora : textos.guardada;
    case 'en_pausa':
      if (vista.cumplida) return textos.cumplida;
      if (vista.pausa === 'suspension') return textos.porSuspension;
      if (vista.pausa !== 'salida') return textos.enPausa;
      return vista.salido_a ? `${textos.porSalidaA} ${vista.salido_a}` : textos.porSalida;
    default:
      return vista.contando ? textos.contando : textos.noContando;
  }
}
