import { Component, computed, effect, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares, duracion, fechaYHora, hora } from '../../formato';
import { Recolocar } from '../../movimiento/recolocar';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposCierre } from '../campos/cierre';
import { CifrasSesion } from '../campos/cifras-sesion';
import { Reparto, nombrePrograma } from '../campos/reparto';
import { BorradoService } from '../borrado.service';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { ListaLogros } from '../comun/lista-logros';
import { Aviso } from '../comun/aviso';
import {
  Campo,
  DatosService,
  DetalleSesion,
  Etiqueta,
  FichaSesion,
  Proyecto,
} from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { leerCierre, leerFormulario } from '../formularios';

/** Las últimas sesiones, para consultarlas, corregirlas o borrarlas. */
@Component({
  selector: 'app-historial',
  imports: [
    ListaLogros,
    Aviso,
    CamposCierre,
    Cargando,
    CifrasSesion,
    Fallo,
    HlmButtonImports,
    HlmInputImports,
    Recolocar,
    Reparto,
  ],
  templateUrl: './historial.html',
  styleUrl: './historial.css',
})
export class Historial {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly nucleo = inject(NucleoService);
  private readonly almacen = inject(EtiquetasService);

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
  /** La que se está corrigiendo, con el total de su proyecto al acabarla y el que se elija. */
  protected readonly enEdicion = signal<{ id: number; total: number; proyecto: number } | null>(
    null,
  );
  private readonly proyectos = signal<Proyecto[]>([]);
  private readonly campos = signal<Campo[]>([]);
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);

  constructor() {
    // Se carga al abrir y otra vez cuando termina una sesión.
    effect(() => {
      this.situacion();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  private async cargar(): Promise<void> {
    const [proyectos, campos, sesiones] = await Promise.all([
      this.datos.proyectos(),
      this.datos.campos(),
      this.datos.historial(),
      this.almacen.cargar(),
    ]);
    this.proyectos.set(proyectos);
    this.campos.set(campos);
    this.sesiones.set(sesiones);
  }

  /** Los nombres de las etiquetas de una sesión. */
  protected nombres(ficha: FichaSesion): string {
    return this.etiquetasDe(ficha)
      .map(({ nombre }) => nombre)
      .join(', ');
  }

  private etiquetasDe(ficha: FichaSesion): Etiqueta[] {
    return this.almacen.todas().filter(({ id }) => ficha.etiquetas.includes(id));
  }

  /**
   * Lo que perdería una sesión al pasar a otro proyecto: sus etiquetas y campos que son solo
   * del que deja. «borrador-1 · Páginas: 6».
   */
  protected loQuePierde(ficha: FichaSesion, proyecto: number): string {
    if (proyecto === ficha.proyecto_id) return '';
    const propias = this.etiquetasDe(ficha).filter(({ proyecto_id }) => proyecto_id !== null);
    return [...propias.map(({ nombre }) => nombre), this.apuntado(ficha)]
      .filter(Boolean)
      .join(' · ');
  }

  /** Lo apuntado en sus campos propios: «Páginas: 6 · Capítulos: 1». */
  protected apuntado(ficha: FichaSesion): string {
    return ficha.campos
      .map(({ campo, valor }) => {
        const nombre = this.campos().find(({ id }) => id === campo)?.nombre;
        return `${nombre}: ${conMillares(valor)}`;
      })
      .join(' · ');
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

  /** Los campos propios de un proyecto. */
  protected camposDe(proyecto: number): Campo[] {
    return this.campos().filter(({ proyecto_id }) => proyecto_id === proyecto);
  }

  /** Al elegir otro proyecto, los campos que se pueden rellenar son los suyos. */
  protected cambiarProyecto(suceso: Event): void {
    const proyecto = Number((suceso.target as HTMLSelectElement).value);
    this.enEdicion.update((editada) => editada && { ...editada, proyecto });
  }

  protected editar({ id, proyecto_id }: FichaSesion): void {
    void this.peticion.ejecutar(async () => {
      const { total } = await this.datos.detalle(id);
      this.abierta.set(null);
      this.enEdicion.set({ id, total, proyecto: proyecto_id });
    });
  }

  protected guardar(suceso: SubmitEvent, id: number): void {
    const campos = leerFormulario(suceso);
    const proyecto = Number(campos.get('proyecto'));
    void this.cambiar(() => this.datos.editarSesion(id, proyecto, leerCierre(campos)));
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.borrado.borrar('sesion', id, () => this.cargar()));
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
  }

  /** «10:31 – 10:40 · 9:00». Todo lo de una sesión finalizada tiene final. */
  protected tramo(inicio: number, fin: number | null): string {
    const final = fin ?? inicio;
    return `${hora(inicio)} – ${hora(final)} · ${duracion(final - inicio)}`;
  }
}
