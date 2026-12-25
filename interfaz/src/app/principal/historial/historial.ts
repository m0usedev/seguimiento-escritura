import { Component, computed, effect, inject, signal } from '@angular/core';
import { conMillares, duracion, fechaYHora, hora } from '../../formato';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposCierre } from '../campos/cierre';
import { CifrasSesion } from '../campos/cifras-sesion';
import { Reparto, nombrePrograma } from '../campos/reparto';
import { DatosService, DetalleSesion, Etiqueta, FichaSesion, Proyecto } from '../datos.service';
import { leerCierre, leerFormulario } from '../formularios';

/** Las últimas sesiones, para consultarlas, corregirlas o borrarlas. */
@Component({
  selector: 'app-historial',
  imports: [CamposCierre, CifrasSesion, Reparto],
  templateUrl: './historial.html',
  styleUrl: './historial.css',
})
export class Historial {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.historial;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly duracion = duracion;
  protected readonly fechaYHora = fechaYHora;
  protected readonly hora = hora;
  protected readonly nombrePrograma = nombrePrograma;
  protected readonly peticion = new Peticion();

  protected readonly sesiones = signal<FichaSesion[] | null>(null);
  protected readonly abierta = signal<{ id: number; detalle: DetalleSesion } | null>(null);
  /** La que se está corrigiendo, con el total del proyecto al acabarla. */
  protected readonly enEdicion = signal<{ id: number; total: number } | null>(null);
  protected readonly porBorrar = signal<number | null>(null);
  protected readonly etiquetas = signal<Etiqueta[]>([]);
  private readonly proyectos = signal<Proyecto[]>([]);
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);

  constructor() {
    // Se carga al abrir y otra vez cuando termina una sesión.
    effect(() => {
      this.situacion();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  private async cargar(): Promise<void> {
    this.etiquetas.set(await this.datos.etiquetas());
    this.proyectos.set(await this.datos.proyectos());
    this.sesiones.set(await this.datos.historial());
  }

  /** Los nombres de las etiquetas de una sesión. */
  protected nombres(ficha: FichaSesion): string {
    return this.etiquetas()
      .filter(({ id }) => ficha.etiquetas.includes(id))
      .map(({ nombre }) => nombre)
      .join(', ');
  }

  /** Abre o cierra el detalle de una sesión. */
  protected alternar(id: number): void {
    if (this.abierta()?.id === id) {
      this.abierta.set(null);
      return;
    }
    void this.peticion.ejecutar(async () => {
      this.abierta.set({ id, detalle: await this.datos.detalle(id) });
    });
  }

  // --- Corregir y borrar ---

  /** Los proyectos sin archivar y el de la sesión, aunque lo esté. */
  protected elegibles(ficha: FichaSesion): Proyecto[] {
    return this.proyectos().filter(({ id, archivado }) => !archivado || id === ficha.proyecto_id);
  }

  protected ayudaTotal(total: number): string {
    return this.textos.ayudaTotal.replace('{total}', conMillares(total));
  }

  protected editar(id: number): void {
    void this.peticion.ejecutar(async () => {
      const { total } = await this.datos.detalle(id);
      this.abierta.set(null);
      this.enEdicion.set({ id, total });
    });
  }

  protected guardar(suceso: SubmitEvent, id: number): void {
    const campos = leerFormulario(suceso);
    const proyecto = Number(campos.get('proyecto'));
    void this.cambiar(() => this.datos.editarSesion(id, proyecto, leerCierre(campos)));
  }

  protected borrar(id: number): void {
    void this.cambiar(() => this.datos.borrarSesion(id));
  }

  /** Hace un cambio, vuelve a leer la lista y cierra lo abierto si ha ido bien. */
  private async cambiar(accion: () => Promise<void>): Promise<void> {
    const correcto = await this.peticion.ejecutar(async () => {
      await accion();
      await this.cargar();
    });
    if (!correcto) return;
    this.abierta.set(null);
    this.enEdicion.set(null);
    this.porBorrar.set(null);
  }

  /** «10:31 – 10:40 · 9:00». Todo lo de una sesión finalizada tiene final. */
  protected tramo(inicio: number, fin: number | null): string {
    const final = fin ?? inicio;
    return `${hora(inicio)} – ${hora(final)} · ${duracion(final - inicio)}`;
  }
}
