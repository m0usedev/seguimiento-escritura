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
import { CamposPropios } from '../campos-propios/campos-propios';
import { BorradoService } from '../borrado.service';
import { Aviso } from '../comun/aviso';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService, FichaProyecto, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { Etiquetas } from '../etiquetas/etiquetas';
import { leerFormulario, marcadas } from '../formularios';
import { PlantillasService } from '../plantillas.service';
import { PlantillasProyecto } from '../plantillas-proyecto/plantillas-proyecto';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';

/** Los que se abren en la tarjeta de un proyecto. */
type DeProyecto = 'editar' | 'a-mano' | 'campos' | 'plantillas';

/** Qué formulario está abierto: el de crear, o uno de un proyecto concreto. */
type Formulario = { tipo: 'nuevo' } | { tipo: DeProyecto; id: number };

/** El color que se propone a un proyecto nuevo. */
const COLOR_INICIAL = '#0f766e';

/** Lista de proyectos, con sus formularios. */
@Component({
  selector: 'app-proyectos',
  imports: [
    Aviso,
    CamposPropios,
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
    PlantillasProyecto,
    Recolocar,
    SelectorEtiquetas,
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

  protected readonly todos = signal<Proyecto[] | null>(null);
  private readonly campos = signal<Campo[]>([]);
  protected readonly cargados = computed(() => this.todos() !== null);
  protected readonly activos = computed(() => (this.todos() ?? []).filter((p) => !p.archivado));
  protected readonly archivados = computed(() => (this.todos() ?? []).filter((p) => p.archivado));
  protected readonly haySesion = computed(() => this.nucleo.sesion().situacion !== 'ninguna');
  protected readonly enUso = computed(() => this.nucleo.sesion().proyecto?.id);
  private readonly almacen = inject(EtiquetasService);
  protected readonly etiquetas = this.almacen.todas;
  private readonly plantillas = inject(PlantillasService);
  protected readonly generales = computed(() => this.plantillas.generales() ?? []);
  /** Un proyecto nuevo sale con todas las generales marcadas. */
  protected readonly todasLasGenerales = computed(() => this.generales().map(({ id }) => id));
  protected readonly formulario = signal<Formulario | null>(null);

  constructor() {
    // Se carga al abrir y otra vez al empezar o terminar una sesión, que cambia los totales,
    // y al cambiar o borrar una etiqueta, que cambia quién la lleva.
    effect(() => {
      this.haySesion();
      this.almacen.cambios();
      void this.peticion.ejecutar(() => this.cargar());
    });
    // Si en el widget se ha pedido editar una plantilla, abre las de su proyecto. La lista
    // de plantillas se encarga del resto.
    effect(() => {
      const id = this.plantillas.porEditar();
      const pedida = this.plantillas.todas()?.find((una) => una.id === id);
      if (pedida?.proyecto_id) {
        this.formulario.set({ tipo: 'plantillas', id: pedida.proyecto_id });
      }
    });
  }

  /** Si está abierto ese formulario en ese proyecto. */
  protected abierto(tipo: DeProyecto, id: number): boolean {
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

  /** Los campos propios de un proyecto. */
  protected camposDe(proyecto: number): Campo[] {
    return this.campos().filter(({ proyecto_id }) => proyecto_id === proyecto);
  }

  /**
   * Lo que suma un campo: «borrador-1: 200 · borrador-2: 210 · total: 410». Con una sola
   * parte, el total sobra.
   */
  protected totales({ total, por_etiqueta, resto }: Campo): string {
    const { total: enTotal, resto: otras } = TEXTOS.camposPropios;
    const partes = por_etiqueta.map(({ nombre, total }) => `${nombre}: ${conMillares(total)}`);
    if (!partes.length) return conMillares(total);
    if (resto) partes.push(`${otras}: ${conMillares(resto)}`);
    if (partes.length > 1) partes.push(`${enTotal}: ${conMillares(total)}`);
    return partes.join(' · ');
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
      id === undefined
        ? this.datos.crearProyecto(ficha, marcadas(campos, 'plantillas'))
        : this.datos.editarProyecto(id, ficha),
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

  /** Con flecha, porque también se le pasa a la lista de campos para que lo use ella. */
  protected readonly cargar = async (): Promise<void> => {
    const [proyectos, campos] = await Promise.all([
      this.datos.proyectos(),
      this.datos.campos(),
      this.almacen.cargar(),
      this.plantillas.cargar(),
    ]);
    this.todos.set(proyectos);
    this.campos.set(campos);
  };
}
