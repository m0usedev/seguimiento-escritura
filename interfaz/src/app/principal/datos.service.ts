import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

/** Coincide con `Proyecto` en `crates/datos/src/proyectos.rs`. */
export interface Proyecto {
  id: number;
  nombre: string;
  color: string;
  archivado: boolean;
  palabras_iniciales: number;
  total: number;
}

/** Lo que se rellena al crear o editar un proyecto. */
export interface FichaProyecto {
  nombre: string;
  color: string;
  palabras_iniciales: number;
}

export type Papel = 'escritura' | 'apoyo';

/** Un programa abierto que se puede añadir. */
export interface ProgramaAbierto {
  nombre: string;
  ejecutable: string;
}

/** Una aplicación configurada. */
export interface Aplicacion extends ProgramaAbierto {
  id: number;
  papel: Papel;
}

/** Dónde están las copias y cómo fue la última. */
export interface VistaCopias {
  carpeta: string;
  ultima: string | null;
  fallo: string | null;
}

/** Peticiones de la ventana principal. Cada una es una orden de `src-tauri/src/ordenes`. */
@Injectable({ providedIn: 'root' })
export class DatosService {
  proyectos(): Promise<Proyecto[]> {
    return invoke('listar_proyectos');
  }

  crearProyecto(ficha: FichaProyecto): Promise<void> {
    return invoke('crear_proyecto', { ficha });
  }

  editarProyecto(id: number, ficha: FichaProyecto): Promise<void> {
    return invoke('editar_proyecto', { id, ficha });
  }

  archivarProyecto(id: number, archivado: boolean): Promise<void> {
    return invoke('archivar_proyecto', { id, archivado });
  }

  elegirProyecto(id: number): Promise<void> {
    return invoke('elegir_proyecto', { id });
  }

  /** Suma palabras en un día, o las resta si el número es negativo. */
  anadirAMano(proyecto: number, dia: string, palabras: number): Promise<void> {
    return invoke('anadir_a_mano', { proyecto, dia, palabras });
  }

  aplicaciones(): Promise<Aplicacion[]> {
    return invoke('listar_aplicaciones');
  }

  programasAbiertos(): Promise<ProgramaAbierto[]> {
    return invoke('listar_programas_abiertos');
  }

  anadirAplicacion(programa: ProgramaAbierto, papel: Papel): Promise<void> {
    const { nombre, ejecutable } = programa;
    return invoke('anadir_aplicacion', { nombre, ejecutable, papel });
  }

  cambiarPapel(id: number, papel: Papel): Promise<void> {
    return invoke('cambiar_papel', { id, papel });
  }

  quitarAplicacion(id: number): Promise<void> {
    return invoke('quitar_aplicacion', { id });
  }

  copias(): Promise<VistaCopias> {
    return invoke('consultar_copias');
  }

  copiarAhora(): Promise<void> {
    return invoke('copiar_ahora');
  }

  cambiarCarpetaCopias(carpeta: string): Promise<void> {
    return invoke('cambiar_carpeta_copias', { carpeta });
  }

  /** Abre el selector de carpetas de Windows. `null` si se cancela. */
  elegirCarpeta(inicial: string): Promise<string | null> {
    return open({ directory: true, defaultPath: inicial });
  }
}
