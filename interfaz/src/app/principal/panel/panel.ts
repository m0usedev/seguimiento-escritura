import { NgTemplateOutlet } from '@angular/common';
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
import { BarraFiltros, Eleccion, sonIguales } from './barra-filtros';
import { BotonesTarjeta } from './botones-tarjeta';
import { CalendarioPanel } from './calendario-panel';
import { Conocido, seVe, seVeGrafica } from './casar';
import { DetalleDias } from './detalle-dias';
import { DE_PARTIDA } from './filtro-fechas';
import { FormularioCalendario } from './formulario-calendario';
import { decirFiltros } from './frases-del-panel';
import { graficaNueva } from './graficas/combinaciones';
import { FormularioGrafica } from './graficas/formulario-grafica';
import { decirMedidas } from './graficas/frases-de-graficas';
import { GraficaPanel } from './graficas/grafica-panel';
import { Fechas, FichaGrafica } from './graficas/tipos';
import { calendarioNuevo } from './leer-calendario';
import { ListaDeTarjetas } from './lista-de-tarjetas';
import { NuevaTarjeta } from './nueva-tarjeta';
import { PanelService } from './panel.service';
import { ANTES_DE_PEDIR, Seleccion } from './seleccion';
import { TiradoresTarjeta } from './tiradores-tarjeta';
import { Clase, DetalleDeDias, FichaCalendario, Filtros, SIN_FILTROS, Vista } from './tipos';

/** Cómo voy: los calendarios y las gráficas, mezclados, y el detalle de los días que se elijan. */
@Component({
  selector: 'app-panel',
  imports: [
    AsaTarjeta,
    BarraFiltros,
    BotonesTarjeta,
    CalendarioPanel,
    Cargando,
    DetalleDias,
    Fallo,
    FormularioCalendario,
    FormularioGrafica,
    GraficaPanel,
    NgTemplateOutlet,
    NuevaTarjeta,
    TiradoresTarjeta,
  ],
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
  /** Las dos cosas juntas. Si se vuelven a leer iguales, lo elegido sin aplicar no se pierde. */
  protected readonly puesto = computed<Eleccion>(
    () => ({ filtros: this.filtros(), fechas: this.fechas() }),
    { equal: sonIguales },
  );
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly plantillas = signal<Plantilla[]>([]);
  protected readonly campos = signal<Campo[]>([]);
  protected readonly objetivos = signal<ReadonlyMap<number, string>>(new Map());
  /** Lo que cuenta en cada objetivo. */
  private readonly deObjetivos = signal<ReadonlyMap<number, Filtros>>(new Map());
  protected readonly detalle = signal<{ dias: readonly string[]; suyo: DetalleDeDias } | null>(
    null,
  );
  /** Los días elegidos, cuando se deja de arrastrar: las gráficas solo cuentan esos. */
  protected readonly diasQuietos = signal<readonly string[]>([]);
  /** Sube cada vez que hay que volver a leer los días y las gráficas. */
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
  protected readonly lista = new ListaDeTarjetas({
    panel: this.panel,
    peticion: this.peticion,
    sonido: inject(SonidoService),
    pintar: () => this.vista.detectChanges(),
    cuadricula: () => this.cuadricula().nativeElement,
    seVe: (una) =>
      una.clase === 'calendario'
        ? seVe(una.ficha, this.filtros(), this.conocido())
        : seVeGrafica(una.ficha, this.filtros(), this.conocido()),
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
    effect((alRepetir) => {
      const dias = this.seleccion.dias();
      const espera = setTimeout(() => this.diasQuietos.set(dias), ANTES_DE_PEDIR);
      alRepetir(() => clearTimeout(espera));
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

  protected filtrar({ filtros, fechas }: Eleccion): void {
    this.filtros.set(filtros);
    this.fechas.set(fechas);
    void this.peticion.ejecutar(async () => {
      await this.panel.guardarFiltros(filtros);
      await this.panel.guardarFechas(fechas);
    });
  }

  protected notaDeCalendario({ filtros }: FichaCalendario): string | null {
    return decirFiltros(filtros, this.conocido());
  }

  /** «Palabras escritas por día · Solo: Novela». */
  protected notaDeGrafica(ficha: FichaGrafica): string {
    const partes = [
      decirMedidas(ficha, this.campos()),
      ficha.desvinculada ? this.textos.graficas.desvinculada : null,
      decirFiltros(ficha.filtros, this.conocido()),
    ];
    return partes.filter(Boolean).join(' · ');
  }

  // --- Cambiar las tarjetas ---

  protected crear(clase: Clase): void {
    this.lista.crear(
      clase === 'calendario'
        ? { clase, ficha: calendarioNuevo() }
        : { clase, ficha: graficaNueva() },
    );
  }

  /** Mientras se configura se guarda con lo demás. Si no, en el momento. */
  protected cambiarVista(
    { id, ficha, editando }: { id: number | null; ficha: FichaCalendario; editando: boolean },
    vista: Vista,
  ): void {
    if (editando) {
      this.lista.probar({ clase: 'calendario', ficha: { ...ficha, vista } });
    } else if (id !== null) {
      void this.lista.cambiar(() => this.panel.cambiarVista(id, vista));
    }
  }
}
