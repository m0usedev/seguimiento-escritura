import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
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
import { CamposPropios } from '../campos-propios/campos-propios';
import { BorradoService } from '../borrado.service';
import { Aviso } from '../comun/aviso';
import { Cargando } from '../comun/cargando';
import { CampoFecha } from '../comun/campo-fecha';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService, FichaProyecto, Proyecto } from '../datos.service';
import { EdicionService } from '../edicion.service';
import { EtiquetasService } from '../etiquetas.service';
import { Etiquetas } from '../etiquetas/etiquetas';
import { COLOR_INICIAL, leerFormulario, marcadas } from '../formularios';
import { PlantillasService } from '../plantillas.service';
import { PlantillasProyecto } from '../plantillas-proyecto/plantillas-proyecto';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';
import { SelectorFichas } from '../selector-fichas/selector-fichas';

/** Los que se abren en la tarjeta de un proyecto. */
type DeProyecto = 'editar' | 'a-mano' | 'campos' | 'plantillas';

/** Qué formulario está abierto: el de crear, o uno de un proyecto concreto. */
type Formulario = { tipo: 'nuevo' } | { tipo: DeProyecto; id: number };

/** Lista de proyectos, con sus formularios. */
@Component({
  selector: 'app-proyectos',
  imports: [
    Aviso,
    CampoFecha,
    CamposPropios,
    Cargando,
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
    SelectorFichas,
  ],
  viewProviders: [provideIcons({ lucideCheck })],
  templateUrl: './proyectos.html',
  styleUrl: './proyectos.css',
})
export class Proyectos {
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly nucleo = inject(NucleoService);
  private readonly edicion = inject(EdicionService);
  private readonly inyector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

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
  protected readonly formulario = signal<Formulario | null>(null);

  constructor() {
    // Se carga al abrir y otra vez al empezar o terminar una sesión, que cambia los totales,
    // y al cambiar o borrar una etiqueta, que cambia quién la lleva.
    effect(() => {
      this.haySesion();
      this.almacen.cambios();
      void this.peticion.ejecutar(() => this.cargar());
    });
    effect(() => this.atenderEdicion());
  }

  /** Abre lo que se ha pedido editar en el widget o en la barra, cuando están los datos. */
  private atenderEdicion(): void {
    const pedida = this.edicion.pedida();
    if (!pedida || !this.cargados()) return;
    if (pedida.tipo === 'proyecto') {
      this.edicion.pedida.set(null);
      this.abrirEn(pedida.id, 'editar');
      return;
    }
    if (pedida.tipo !== 'plantilla') return;
    // La lista de plantillas del proyecto abre después el formulario.
    const plantilla = this.plantillas.todas()?.find(({ id }) => id === pedida.id);
    if (plantilla?.proyecto_id) this.abrirEn(plantilla.proyecto_id, 'plantillas');
  }

  /** Abre un formulario en la tarjeta de un proyecto y la deja a la vista. */
  private abrirEn(id: number, tipo: DeProyecto): void {
    this.formulario.set({ tipo, id });
    const ensenar = () =>
      this.elemento.querySelector(`[data-proyecto="${id}"]`)?.scrollIntoView({ block: 'start' });
    afterNextRender(ensenar, { injector: this.inyector });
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
