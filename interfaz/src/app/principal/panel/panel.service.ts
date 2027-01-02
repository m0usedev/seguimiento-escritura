import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { Fechas, FichaGrafica, Grafica, Serie } from './graficas/tipos';
import { Tamano } from './tamanos';
import {
  Calendario,
  DetalleDeDias,
  DiaDeCalendario,
  FichaCalendario,
  Filtros,
  Totales,
  Vista,
} from './tipos';

/** Peticiones del panel. Cada una es una orden de `panel.rs` o `graficas.rs`, en `src-tauri/src/ordenes/`. */
@Injectable({ providedIn: 'root' })
export class PanelService {
  /** Los que se dejaron puestos la última vez. */
  filtros(): Promise<Filtros> {
    return invoke('consultar_filtros');
  }

  guardarFiltros(filtros: Filtros): Promise<void> {
    return invoke('guardar_filtros', { filtros });
  }

  calendarios(): Promise<Calendario[]> {
    return invoke('listar_calendarios');
  }

  /** Vale también para un calendario que aún no se ha guardado. */
  dias(
    ficha: FichaCalendario,
    filtros: Filtros,
    desde: string,
    hasta: string,
  ): Promise<DiaDeCalendario[]> {
    return invoke('dias_de_calendario', { ficha, filtros, desde, hasta });
  }

  /** Los datos que enseña junto a esos días. */
  totales(
    ficha: FichaCalendario,
    filtros: Filtros,
    desde: string,
    hasta: string,
  ): Promise<Totales> {
    return invoke('totales_de_calendario', { ficha, filtros, desde, hasta });
  }

  guardarCalendario(id: number | null, ficha: FichaCalendario): Promise<number> {
    return invoke('guardar_calendario', { id, ficha });
  }

  cambiarVista(id: number, vista: Vista): Promise<void> {
    return invoke('cambiar_vista_de_calendario', { id, vista });
  }

  cambiarTamano(id: number, { ancho, alto }: Tamano): Promise<void> {
    return invoke('cambiar_tamano_de_calendario', { id, ancho, alto });
  }

  ordenar(ids: number[]): Promise<void> {
    return invoke('ordenar_calendarios', { ids });
  }

  borrar(id: number): Promise<void> {
    return invoke('borrar_calendario', { id });
  }

  recuperar(id: number): Promise<void> {
    return invoke('recuperar_calendario', { id });
  }

  detalle(filtros: Filtros, dias: readonly string[]): Promise<DetalleDeDias> {
    return invoke('detalle_de_dias', { filtros, dias });
  }

  // --- Las gráficas ---

  fechas(): Promise<Fechas> {
    return invoke('consultar_fechas');
  }

  guardarFechas(fechas: Fechas): Promise<void> {
    return invoke('guardar_fechas', { fechas });
  }

  graficas(): Promise<Grafica[]> {
    return invoke('listar_graficas');
  }

  /** Vale también para una que aún no se ha guardado. Los días elegidos mandan sobre las fechas. */
  serie(
    ficha: FichaGrafica,
    filtros: Filtros,
    fechas: Fechas,
    dias: readonly string[],
  ): Promise<Serie> {
    return invoke('serie_de_grafica', { ficha, filtros, fechas, dias });
  }

  guardarGrafica(id: number | null, ficha: FichaGrafica): Promise<number> {
    return invoke('guardar_grafica', { id, ficha });
  }

  cambiarTamanoDeGrafica(id: number, { ancho, alto }: Tamano): Promise<void> {
    return invoke('cambiar_tamano_de_grafica', { id, ancho, alto });
  }

  ordenarGraficas(ids: number[]): Promise<void> {
    return invoke('ordenar_graficas', { ids });
  }

  borrarGrafica(id: number): Promise<void> {
    return invoke('borrar_grafica', { id });
  }

  recuperarGrafica(id: number): Promise<void> {
    return invoke('recuperar_grafica', { id });
  }
}
