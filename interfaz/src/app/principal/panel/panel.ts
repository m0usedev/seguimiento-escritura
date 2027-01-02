import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy } from '../../formato';
import { NucleoService } from '../../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../../objetivos/lineas';
import { Peticion } from '../../peticion';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService, Plantilla, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { AsaTarjeta } from './asa-tarjeta';
import { BotonesTarjeta } from './botones-tarjeta';
import { CalendarioPanel } from './calendario-panel';
import { Conocido, seVe } from './casar';
import { DetalleDias } from './detalle-dias';
import { DE_PARTIDA, FiltroFechas } from './filtro-fechas';
import { FiltrosPanel } from './filtros-panel';
import { FormularioCalendario } from './formulario-calendario';
import { decirFiltros } from './frases-del-panel';
import { GraficasPanel } from './graficas/graficas-panel';
import { Fechas } from './graficas/tipos';
import { calendarioNuevo } from './leer-calendario';
import { ListaDeTarjetas, Tarjeta } from './lista-de-tarjetas';
import { PanelService } from './panel.service';
import { ANTES_DE_PEDIR, Seleccion } from './seleccion';
import { TiradoresTarjeta } from './tiradores-tarjeta';
import { DetalleDeDias, FichaCalendario, Filtros, SIN_FILTROS, Vista } from './tipos';

/** Cómo voy: los calendarios, el detalle de los días que se elijan y las gráficas. */
@Component({
  selector: 'app-panel',
  imports: [
    AsaTarjeta,
    BotonesTarjeta,
    CalendarioPanel,
    Cargando,
    DetalleDias,
    Fallo,
    FiltroFechas,
    FiltrosPanel,
    FormularioCalendario,
    GraficasPanel,
    HlmButtonImports,
    NgIcon,
    TiradoresTarjeta,
  ],
  viewProviders: [provideIcons({ lucidePlus })],
  templateUrl: './panel.html',
  styleUrls: ['./tarjetas.css', './panel.css'],
  // Con la ventana abierta de un día para otro, hoy ya no sería hoy.
  host: { '(window:focus)': 'releer()' },
})
export class Panel {
  private readonly panel = inject(PanelService);
  private readonly datos = inject(DatosService);
  private readonly etiquetas = inject(EtiquetasService);
  private readonly vista = inject(ChangeDetectorRef);
  private readonly sesion = inject(NucleoService).sesion;

  protected readonly titulo = TEXTOS.principal.panel;
  protected readonly textos = TEXTOS.panel;
  protected readonly peticion = new Peticion();
  protected readonly seleccion = new Seleccion();

  protected readonly filtros = signal<Filtros>(SIN_FILTROS);
  /** Solo limitan las gráficas. */
  protected readonly fechas = signal<Fechas>(DE_PARTIDA);
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly plantillas = signal<Plantilla[]>([]);
  protected readonly campos = signal<Campo[]>([]);
  protected readonly objetivos = signal<ReadonlyMap<number, string>>(new Map());
  /** Lo que cuenta en cada objetivo. */
  private readonly deObjetivos = signal<ReadonlyMap<number, Filtros>>(new Map());
  protected readonly detalle = signal<{ dias: readonly string[]; suyo: DetalleDeDias } | null>(
    null,
  );
  /** Sube cada vez que hay que volver a leer los días. */
  protected readonly version = signal(0);
  private espera?: ReturnType<typeof setTimeout>;
  private readonly situacion = computed(() => this.sesion().situacion);

  protected readonly conocido = computed<Conocido>(() => ({
    proyectos: this.proyectos(),
    plantillas: this.plantillas(),
    etiquetas: this.etiquetas.todas(),
    objetivos: this.deObjetivos(),
    campos: this.campos(),
  }));
  protected readonly ofuscado = computed(
    () => this.sesion().ofuscada && this.seleccion.dias().includes(hoy()),
  );

  private readonly cuadricula = viewChild.required<ElementRef<HTMLElement>>('cuadricula');
  protected readonly lista = new ListaDeTarjetas<FichaCalendario>({
    ordenes: {
      listar: () => this.panel.calendarios(),
      guardar: (id, ficha) => this.panel.guardarCalendario(id, ficha),
      cambiarTamano: (id, tamano) => this.panel.cambiarTamano(id, tamano),
      ordenar: (ids) => this.panel.ordenar(ids),
      borrar: (id) => this.panel.borrar(id),
      recuperar: (id) => this.panel.recuperar(id),
    },
    peticion: this.peticion,
    sonido: inject(SonidoService),
    pintar: () => this.vista.detectChanges(),
    cuadricula: () => this.cuadricula().nativeElement,
    seVe: (uno) => seVe(uno, this.filtros(), this.conocido()),
    borrada: this.textos.borrado,
  });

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
      this.lista.dejar();
      clearTimeout(this.espera);
      void escucha.then((dejar) => dejar());
    });
  }

  private async cargar(): Promise<void> {
    const [filtros, fechas, proyectos, plantillas, campos, objetivos] = await Promise.all([
      this.panel.filtros(),
      this.panel.fechas(),
      this.datos.proyectos(),
      this.datos.plantillas(),
      this.datos.campos(),
      this.datos.objetivos(),
      this.etiquetas.cargar(),
    ]);
    this.filtros.set(filtros);
    this.fechas.set(fechas);
    this.proyectos.set(proyectos);
    this.plantillas.set(plantillas);
    this.campos.set(campos);
    this.deObjetivos.set(new Map(objetivos.map((objetivo) => [objetivo.id, objetivo])));
    this.objetivos.set(new Map(objetivos.map(({ id, nombre }) => [id, nombre])));
    await this.lista.cargar();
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

  protected filtrarFechas(fechas: Fechas): void {
    this.fechas.set(fechas);
    void this.peticion.ejecutar(() => this.panel.guardarFechas(fechas));
  }

  protected nota({ filtros }: FichaCalendario): string | null {
    return decirFiltros(filtros, this.conocido());
  }

  // --- Cambiar los calendarios ---

  protected crear(): void {
    this.lista.crear(calendarioNuevo());
  }

  /** Mientras se configura se guarda con lo demás. Si no, en el momento. */
  protected cambiarVista({ id, ficha, editando }: Tarjeta<FichaCalendario>, vista: Vista): void {
    if (editando) this.lista.probar({ ...ficha, vista });
    else if (id !== null) void this.lista.cambiar(() => this.panel.cambiarVista(id, vista));
  }
}
