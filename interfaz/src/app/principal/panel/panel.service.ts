import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { Elemento, Fechas, FichaGrafica, Grafica, Serie } from './graficas/tipos';
import { Tamano } from './tamanos';
import {
  Calendario,
  CualTarjeta,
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

  /** Lo que hay detrás de una barra, de un punto o de una fila. */
  elemento(
    ficha: FichaGrafica,
    filtros: Filtros,
    fechas: Fechas,
    dias: readonly string[],
    clave: string | null,
  ): Promise<Elemento> {
    return invoke('elemento_de_grafica', { ficha, filtros, fechas, dias, clave });
  }

  // --- Las tarjetas, sean de la clase que sean ---

  cambiarTamano(tarjeta: CualTarjeta, { ancho, alto }: Tamano): Promise<void> {
    return invoke('cambiar_tamano_de_tarjeta', { tarjeta, ancho, alto });
  }

  ordenar(tarjetas: CualTarjeta[]): Promise<void> {
    return invoke('ordenar_tarjetas', { tarjetas });
  }

  borrar(tarjeta: CualTarjeta): Promise<void> {
    return invoke('borrar_tarjeta', { tarjeta });
  }

  recuperar(tarjeta: CualTarjeta): Promise<void> {
    return invoke('recuperar_tarjeta', { tarjeta });
  }
}
