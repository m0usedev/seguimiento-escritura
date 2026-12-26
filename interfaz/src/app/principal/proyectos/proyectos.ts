import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares, hoy } from '../../formato';
import { Cifra } from '../../movimiento/cifra';
import { Recolocar } from '../../movimiento/recolocar';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Casillas } from '../campos/casillas';
import { BorradoService } from '../borrado.service';
import { Aviso } from '../comun/aviso';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { DatosService, FichaProyecto, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { Etiquetas } from '../etiquetas/etiquetas';
import { leerFormulario, marcadas } from '../formularios';

/** Qué formulario está abierto: el de crear, o uno de un proyecto concreto. */
type Formulario = { tipo: 'nuevo' } | { tipo: 'editar' | 'a-mano'; id: number };

/** El color que se propone a un proyecto nuevo. */
const COLOR_INICIAL = '#0f766e';

/** Lista de proyectos, con sus formularios. */
@Component({
  selector: 'app-proyectos',
  imports: [
    Aviso,
    Cargando,
    Casillas,
    Cifra,
    Etiquetas,
    Fallo,
    HlmBadgeImports,
    HlmButtonImports,
    HlmInputImports,
    NgIcon,
    NgTemplateOutlet,
    Recolocar,
  ],
  viewProviders: [provideIcons({ lucideCheck })],
  templateUrl: './proyectos.html',
  styleUrl: './proyectos.css',
})
export class Proyectos {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.proyectos;
  protected readonly comun = TEXTOS.comun;
  protected readonly COLOR_INICIAL = COLOR_INICIAL;
  protected readonly conMillares = conMillares;
  protected readonly hoy = hoy;
  protected readonly peticion = new Peticion();

  private readonly todos = signal<Proyecto[] | null>(null);
  protected readonly cargados = computed(() => this.todos() !== null);
  protected readonly activos = computed(() => (this.todos() ?? []).filter((p) => !p.archivado));
  protected readonly archivados = computed(() => (this.todos() ?? []).filter((p) => p.archivado));
  protected readonly haySesion = computed(() => this.nucleo.sesion().situacion !== 'ninguna');
  protected readonly enUso = computed(() => this.nucleo.sesion().proyecto?.id);
  private readonly almacen = inject(EtiquetasService);
  /** Las carga la lista de etiquetas, que está en este mismo apartado. */
  protected readonly etiquetas = this.almacen.todas;
  protected readonly formulario = signal<Formulario | null>(null);

  constructor() {
    // Se carga al abrir y otra vez al empezar o terminar una sesión, que cambia los totales,
    // y al borrar o recuperar una etiqueta, que cambia quién la lleva.
    effect(() => {
      this.haySesion();
      this.almacen.borradas();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  /** Si está abierto ese formulario en ese proyecto. */
  protected abierto(tipo: 'editar' | 'a-mano', id: number): boolean {
    const formulario = this.formulario();
    return formulario?.tipo === tipo && formulario.id === id;
  }

  /** Los nombres de las etiquetas de un proyecto. */
  protected nombres(proyecto: Proyecto): string {
    return this.etiquetas()
      .filter(({ id }) => proyecto.etiquetas.includes(id))
      .map(({ nombre }) => nombre)
      .join(', ');
  }

  protected elegir(id: number): void {
    void this.cambiar(() => this.nucleo.elegirProyecto(id));
  }

  protected archivar(id: number, archivado: boolean): void {
    void this.cambiar(() => this.datos.archivarProyecto(id, archivado));
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.borrado.borrar('proyecto', id, () => this.cargar()));
  }

  /** Crea un proyecto o, si se indica cuál, guarda sus cambios. */
  protected guardarFicha(suceso: SubmitEvent, id?: number): void {
    const campos = leerFormulario(suceso);
    const ficha: FichaProyecto = {
      nombre: String(campos.get('nombre')),
      color: String(campos.get('color')),
      palabras_iniciales: Number(campos.get('iniciales')),
      etiquetas: marcadas(campos, 'etiquetas'),
    };
    void this.cambiar(() =>
      id === undefined ? this.datos.crearProyecto(ficha) : this.datos.editarProyecto(id, ficha),
    );
  }

  protected guardarAMano(suceso: SubmitEvent, id: number): void {
    const campos = leerFormulario(suceso);
    const dia = String(campos.get('dia'));
    const palabras = Number(campos.get('palabras'));
    void this.cambiar(() => this.datos.anadirAMano(id, dia, palabras));
  }

  /** Hace un cambio, vuelve a leer la lista y cierra el formulario si ha ido bien. */
  private async cambiar(accion: () => Promise<void>): Promise<void> {
    const correcto = await this.peticion.ejecutar(async () => {
      await accion();
      await this.cargar();
    });
    if (correcto) this.formulario.set(null);
  }

  private async cargar(): Promise<void> {
    this.todos.set(await this.datos.proyectos());
  }
}
