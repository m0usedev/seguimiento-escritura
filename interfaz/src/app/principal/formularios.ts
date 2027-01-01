import { MetaPrincipal } from '../nucleo.service';
import { Cierre, Opciones, Valor } from './datos.service';

/** El color que se propone para algo nuevo. */
export const COLOR_INICIAL = '#0f766e';

/** Evita que el navegador recargue la página y devuelve lo que se ha rellenado. */
export function leerFormulario(suceso: SubmitEvent): FormData {
  suceso.preventDefault();
  return new FormData(suceso.target as HTMLFormElement);
}

/** Un número opcional: vacío es `null`. */
export function numeroOpcional(campos: FormData, nombre: string): number | null {
  const valor = campos.get(nombre);
  return valor === null || valor === '' ? null : Number(valor);
}

/** Los números de las casillas marcadas con ese nombre. */
export function marcadas(campos: FormData, nombre: string): number[] {
  return campos.getAll(nombre).map(Number);
}

/** El nombre del `<input>` de un campo propio: «campo_3». */
const PREFIJO_CAMPO = 'campo_';

export function nombreDeCampo(id: number): string {
  return PREFIJO_CAMPO + id;
}

/** Los campos propios que se han rellenado. Los vacíos no se apuntan. */
function leerValores(campos: FormData): Valor[] {
  return [...campos.entries()]
    .filter(([nombre, valor]) => nombre.startsWith(PREFIJO_CAMPO) && valor !== '')
    .map(([nombre, valor]) => ({
      campo: Number(nombre.slice(PREFIJO_CAMPO.length)),
      valor: Number(valor),
    }));
}

/** Lee lo que se ha rellenado en `<app-campos-cierre>`. */
export function leerCierre(campos: FormData): Cierre {
  return {
    nota: String(campos.get('nota')),
    etiquetas: marcadas(campos, 'etiquetas'),
    total: numeroOpcional(campos, 'total'),
    campos: leerValores(campos),
  };
}

/** Lee lo que se ha rellenado en `<app-campos-opciones>`. */
export function leerOpciones(campos: FormData): Opciones {
  return {
    aplicaciones: marcadas(campos, 'aplicaciones'),
    etiquetas: marcadas(campos, 'etiquetas'),
    pausar_al_salir: campos.get('al_salir') === 'pausar',
    margen_salida_s: Number(campos.get('margen')),
    reanudar_al_volver: campos.has('reanudar'),
    meta_minutos: numeroOpcional(campos, 'meta_minutos'),
    meta_palabras: numeroOpcional(campos, 'meta_palabras'),
    meta_principal: (campos.get('meta_principal') ?? 'palabras') as MetaPrincipal,
    interrumpir: campos.has('interrumpir'),
    palabras_por_hito: numeroOpcional(campos, 'palabras_por_hito'),
    ofuscar: campos.has('ofuscar'),
    logros: campos.has('logros'),
    sonido_logros: campos.has('sonido_logros'),
    alarma_tiempo: campos.has('alarma_tiempo'),
    alarma_palabras: campos.has('alarma_palabras'),
    sonido: String(campos.get('sonido') ?? '') || null,
    sonido_palabras: String(campos.get('sonido_palabras') ?? '') || null,
    volumen: Number(campos.get('volumen')),
  };
}

/** Las opciones con las que empieza un formulario nuevo. */
export function opcionesNormales(aplicaciones: number[]): Opciones {
  return {
    aplicaciones,
    etiquetas: [],
    pausar_al_salir: true,
    margen_salida_s: 5,
    reanudar_al_volver: true,
    meta_minutos: null,
    meta_palabras: null,
    meta_principal: 'palabras',
    interrumpir: false,
    palabras_por_hito: null,
    ofuscar: false,
    logros: true,
    sonido_logros: true,
    alarma_tiempo: true,
    alarma_palabras: true,
    sonido: null,
    sonido_palabras: 'tada',
    volumen: 70,
  };
}
