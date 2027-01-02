import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideArrowRight,
  lucideCopy,
  lucidePencil,
  lucidePlus,
  lucideTrash2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy, rellenar } from '../../formato';
import { NucleoService } from '../../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../../objetivos/lineas';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { ofrecerDeshacer } from '../comun/deshacer';
import { Fallo } from '../comun/fallo';
import { DatosService, Plantilla, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { CalendarioPanel } from './calendario-panel';
import { DetalleDias } from './detalle-dias';
import { FiltrosPanel } from './filtros-panel';
import { FormularioCalendario } from './formulario-calendario';
import { calendarioNuevo } from './leer-calendario';
import { PanelService } from './panel.service';
import { Seleccion } from './seleccion';
import { Calendario, DetalleDeDias, FichaCalendario, Filtros, SIN_FILTROS, Vista } from './tipos';

/** Lo que se espera sin elegir otro día antes de pedir el detalle: al arrastrar cambian muchos. */
const ANTES_DE_PEDIR = 120;

/** Una tarjeta: un calendario guardado o, sin número, el que se está creando. */
interface Tarjeta {
  id: number | null;
  ficha: FichaCalendario;
  editando: boolean;
}

/** Cómo voy: los calendarios, sus filtros y el detalle de los días que se elijan. */
@Component({
  selector: 'app-panel',
  imports: [
    CalendarioPanel,
    Cargando,
    DetalleDias,
    Fallo,
    FiltrosPanel,
    FormularioCalendario,
    HlmButtonImports,
    NgIcon,
  ],
  viewProviders: [
    provideIcons({
      lucideArrowLeft,
      lucideArrowRight,
      lucideCopy,
      lucidePencil,
      lucidePlus,
      lucideTrash2,
    }),
  ],
  templateUrl: './panel.html',
  styleUrl: './panel.css',
  // Con la ventana abierta de un día para otro, hoy ya no sería hoy.
  host: { '(window:focus)': 'releer()' },
})
export class Panel {
  private readonly panel = inject(PanelService);
  private readonly datos = inject(DatosService);
  private readonly etiquetas = inject(EtiquetasService);
  private readonly sesion = inject(NucleoService).sesion;

  protected readonly titulo = TEXTOS.principal.panel;
  protected readonly textos = TEXTOS.panel;
  protected readonly peticion = new Peticion();
  protected readonly seleccion = new Seleccion();

  protected readonly calendarios = signal<Calendario[] | null>(null);
  protected readonly filtros = signal<Filtros>(SIN_FILTROS);
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly plantillas = signal<Plantilla[]>([]);
  protected readonly objetivos = signal<ReadonlyMap<number, string>>(new Map());
  /** El que se está creando o cambiando, tal como va quedando. */
  private readonly borrador = signal<{ id: number | null; ficha: FichaCalendario } | null>(null);
  protected readonly detalle = signal<{ dias: readonly string[]; suyo: DetalleDeDias } | null>(
    null,
  );
  /** Sube cada vez que hay que volver a leer los días. */
  protected readonly version = signal(0);
  private espera?: ReturnType<typeof setTimeout>;
  private readonly situacion = computed(() => this.sesion().situacion);

  protected readonly tarjetas = computed<Tarjeta[]>(() => {
    const borrador = this.borrador();
    const guardados = (this.calendarios() ?? []).map((calendario) => {
      const editando = borrador?.id === calendario.id;
      return { id: calendario.id, ficha: editando ? borrador.ficha : calendario, editando };
    });
    if (borrador?.id !== null) return guardados;
    return [...guardados, { id: null, ficha: borrador.ficha, editando: true }];
  });
  protected readonly creando = computed(() => this.borrador()?.id === null);
  protected readonly ofuscado = computed(
    () => this.sesion().ofuscada && this.seleccion.dias().includes(hoy()),
  );

  constructor() {
    // Al abrirse, y otra vez al empezar o acabar una sesión.
    effect(() => {
      this.situacion();
      void untracked(() => this.peticion.ejecutar(() => this.cargar()));
    });
    effect((alRepetir) => {
      const [dias, filtros] = [this.seleccion.dias(), this.filtros()];
      this.version();
      if (!dias.length) {
        this.detalle.set(null);
        return;
      }
      let vigente = true;
      const espera = setTimeout(() => {
        void this.peticion.ejecutar(async () => {
          const suyo = await this.panel.detalle(filtros, dias);
          if (vigente) this.detalle.set({ dias, suyo });
        });
      }, ANTES_DE_PEDIR);
      alRepetir(() => {
        vigente = false;
        clearTimeout(espera);
      });
    });
    // Mientras se escribe, se ponen al día cada pocos segundos como mucho.
    const escucha = this.datos.alGuardar(() => {
      this.espera ??= setTimeout(() => this.releer(), ESPERA_DEL_CALENDARIO);
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.espera);
      void escucha.then((dejar) => dejar());
    });
  }

  private async cargar(): Promise<void> {
    const [filtros, proyectos, plantillas, objetivos, calendarios] = await Promise.all([
      this.panel.filtros(),
      this.datos.proyectos(),
      this.datos.plantillas(),
      this.datos.objetivos(),
      this.panel.calendarios(),
      this.etiquetas.cargar(),
    ]);
    this.filtros.set(filtros);
    this.proyectos.set(proyectos);
    this.plantillas.set(plantillas);
    this.objetivos.set(new Map(objetivos.map(({ id, nombre }) => [id, nombre])));
    this.calendarios.set(calendarios);
    this.releer();
  }

  protected releer(): void {
    clearTimeout(this.espera);
    this.espera = undefined;
    this.version.update((version) => version + 1);
  }

  protected filtrar(filtros: Filtros): void {
    this.filtros.set(filtros);
    void this.peticion.ejecutar(() => this.panel.guardarFiltros(filtros));
  }

  /** Los filtros propios de un calendario, para que se sepa que no cuenta todo. */
  protected nota({ filtros }: FichaCalendario): string | null {
    const { proyecto, plantilla, etiquetas } = filtros;
    const suyo = this.proyectos().find(({ id }) => id === proyecto);
    if (proyecto !== null && !suyo) return this.textos.proyectoPerdido;
    const partes = [
      suyo?.nombre,
      this.plantillas().find(({ id }) => id === plantilla)?.nombre,
      ...this.etiquetas
        .todas()
        .filter(({ id }) => etiquetas.includes(id))
        .map(({ nombre }) => nombre),
    ].filter(Boolean);
    return partes.length ? rellenar(this.textos.solo, { filtros: partes.join(' · ') }) : null;
  }

  protected con(texto: string, { nombre }: FichaCalendario): string {
    return rellenar(texto, { nombre });
  }

  // --- Cambiar los calendarios ---

  protected crear(): void {
    this.borrador.set({ id: null, ficha: calendarioNuevo() });
  }

  protected editar({ id, ficha }: Tarjeta): void {
    this.borrador.set({ id, ficha });
  }

  protected probar(ficha: FichaCalendario): void {
    this.borrador.update((borrador) => borrador && { ...borrador, ficha });
  }

  protected cancelar(): void {
    this.borrador.set(null);
  }

  /** Mientras se configura se guarda con lo demás. Si no, en el momento. */
  protected cambiarVista({ id, ficha, editando }: Tarjeta, vista: Vista): void {
    if (editando) this.probar({ ...ficha, vista });
    else if (id !== null) void this.cambiar(() => this.panel.cambiarVista(id, vista));
  }

  protected async guardar(id: number | null, ficha: FichaCalendario): Promise<void> {
    const bien = await this.cambiar(async () => {
      await this.panel.guardarCalendario(id, ficha);
    });
    if (bien) this.borrador.set(null);
  }

  protected duplicar({ ficha }: Tarjeta): void {
    const { color, vista, medidas, combinacion, filtros } = ficha;
    const copia = { color, vista, medidas, combinacion, filtros };
    const nombre = this.con(this.textos.copia, ficha).slice(0, 120);
    void this.cambiar(async () => {
      await this.panel.guardarCalendario(null, { ...copia, nombre });
    });
  }

  /** Lo cambia de sitio con el de al lado. */
  protected mover({ id }: Tarjeta, sentido: 1 | -1): void {
    const ids = (this.calendarios() ?? []).map((calendario) => calendario.id);
    const lugar = ids.findIndex((otro) => otro === id);
    [ids[lugar], ids[lugar + sentido]] = [ids[lugar + sentido], ids[lugar]];
    void this.cambiar(() => this.panel.ordenar(ids));
  }

  protected async borrar({ id }: Tarjeta): Promise<void> {
    if (id === null) return;
    const bien = await this.cambiar(() => this.panel.borrar(id));
    if (!bien) return;
    ofrecerDeshacer(this.textos.borrado, async () => {
      await this.panel.recuperar(id);
      this.calendarios.set(await this.panel.calendarios());
    });
  }

  /** Hace un cambio y vuelve a leer la lista. Devuelve si ha ido bien. */
  private cambiar(accion: () => Promise<void>): Promise<boolean> {
    return this.peticion.ejecutar(async () => {
      await accion();
      this.calendarios.set(await this.panel.calendarios());
    });
  }
}
