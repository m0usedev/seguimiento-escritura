import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { conMillares, hoy } from '../../formato';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Casillas } from '../campos/casillas';
import { DatosService, Etiqueta, FichaProyecto, Proyecto } from '../datos.service';
import { Etiquetas } from '../etiquetas/etiquetas';
import { leerFormulario, marcadas } from '../formularios';

/** Qué formulario está abierto: el de crear, o uno de un proyecto concreto. */
type Formulario = { tipo: 'nuevo' } | { tipo: 'editar' | 'a-mano'; id: number };

/** Lista de proyectos, con sus formularios. */
@Component({
  selector: 'app-proyectos',
  imports: [Casillas, Etiquetas, NgTemplateOutlet],
  templateUrl: './proyectos.html',
  styleUrl: './proyectos.css',
})
export class Proyectos {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.proyectos;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly hoy = hoy;
  protected readonly peticion = new Peticion();

  private readonly todos = signal<Proyecto[] | null>(null);
  protected readonly cargados = computed(() => this.todos() !== null);
  protected readonly activos = computed(() => (this.todos() ?? []).filter((p) => !p.archivado));
  protected readonly archivados = computed(() => (this.todos() ?? []).filter((p) => p.archivado));
  protected readonly haySesion = computed(() => this.nucleo.sesion().situacion !== 'ninguna');
  protected readonly enUso = computed(() => this.nucleo.sesion().proyecto?.id);
  protected readonly etiquetas = signal<Etiqueta[]>([]);
  protected readonly formulario = signal<Formulario | null>(null);

  constructor() {
    // Se carga al abrir y otra vez al empezar o terminar una sesión, que cambia los totales.
    effect(() => {
      this.haySesion();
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
    void this.cambiar(() => this.datos.elegirProyecto(id));
  }

  protected archivar(id: number, archivado: boolean): void {
    void this.cambiar(() => this.datos.archivarProyecto(id, archivado));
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
