import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rellenar } from '../formato';
import { NucleoService } from '../nucleo.service';
import { BarraObjetivo } from '../objetivos/barra-objetivo';
import { COLOR_DE_ESTADO } from '../objetivos/estados';
import { Unidad, paraHoy, progreso } from '../objetivos/frases';
import { Objetivo } from '../objetivos/tipos';
import { Peticion } from '../peticion';
import { TEXTOS } from '../textos';
import { NOMBRE_VENTANA } from '../ventana';
import { Marco } from '../widget/marco';
import { WidgetObjetivosService } from './widget-objetivos.service';

/** Widget del escritorio con las barras de los objetivos que se le hayan elegido. */
@Component({
  selector: 'app-widget-objetivos',
  imports: [BarraObjetivo],
  templateUrl: './widget-objetivos.html',
  styleUrls: ['../widget/marco.css', './widget-objetivos.css'],
  hostDirectives: [Marco],
  host: {
    // Por si el equipo ha estado suspendido al cambiar de día.
    '(window:focus)': 'refrescar()',
  },
})
export class WidgetObjetivos implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly servicio = inject(WidgetObjetivosService);
  private readonly destruccion = inject(DestroyRef);
  private readonly numero = Number(inject(NOMBRE_VENTANA).split('-')[1]);
  private readonly pagina = viewChild.required<ElementRef<HTMLElement>>('pagina');
  private readonly lista = viewChild.required<ElementRef<HTMLElement>>('lista');
  private readonly barras = viewChild.required<ElementRef<HTMLElement>>('barras');

  protected readonly marco = inject(Marco);
  protected readonly peticion = this.marco.peticion;
  /** La de leerlos otra vez sola: aparte, para no desactivar los botones mientras se escribe. */
  private readonly refresco = new Peticion();
  protected readonly fallo = computed(() => this.peticion.fallo() ?? this.refresco.fallo());

  protected readonly textos = TEXTOS.widgetObjetivos;
  protected readonly deWidget = TEXTOS.widget;
  protected readonly estados = TEXTOS.objetivos.estados;
  protected readonly colores = COLOR_DE_ESTADO;

  protected readonly objetivos = signal<Objetivo[] | null>(null);
  // Calculados aparte: la sesión avisa cada segundo, y así solo se redibuja si cambia algo de esto.
  private readonly situacion = computed(() => this.nucleo.sesion().situacion);
  protected readonly conSesion = computed(() => this.situacion() !== 'ninguna');
  private readonly ofuscada = computed(() => this.nucleo.sesion().ofuscada);

  constructor() {
    // Al empezar o acabar una sesión. La primera vez la lee `ngOnInit`.
    effect(() => {
      this.situacion();
      if (untracked(this.objetivos)) this.refrescar();
    });
    afterNextRender(() => this.seguirMedida());
    this.esperarMedianoche();
  }

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      await this.servicio.alCambiar(() => this.refrescar());
      await this.marco.aparecer(async () => {
        await this.nucleo.conectar();
        await this.leer();
      });
    });
  }

  private async leer(): Promise<void> {
    this.objetivos.set(await this.servicio.objetivos());
  }

  protected refrescar(): void {
    void this.refresco.ejecutar(() => this.leer());
  }

  /** Con el día cambia lo que toca. Un solo aviso, a las doce. */
  private esperarMedianoche(): void {
    const ahora = new Date();
    const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
    const espera = setTimeout(() => {
      this.refrescar();
      this.esperarMedianoche();
    }, manana.getTime() - ahora.getTime());
    this.destruccion.onDestroy(() => clearTimeout(espera));
  }

  /** Cada vez que las barras ocupan otra cosa, la ventana cambia de alto. */
  private seguirMedida(): void {
    const barras = this.barras().nativeElement;
    const vigia = new ResizeObserver(() => {
      if (!this.objetivos()) return;
      // Lo que no es la lista, más lo que mediría la lista entera.
      const resto =
        this.pagina().nativeElement.clientHeight - this.lista().nativeElement.clientHeight;
      this.servicio
        .medir(Math.ceil(resto + barras.offsetHeight))
        .catch((error: unknown) => console.error(error));
    });
    vigia.observe(barras);
    this.destruccion.onDestroy(() => vigia.disconnect());
  }

  // --- Lo que se enseña de cada uno ---

  protected unidad({ medida, nombre_campo }: Objetivo): Unidad {
    return { medida, campo: nombre_campo ?? undefined };
  }

  protected color({ color, color_proyecto }: Objetivo): string {
    return color ?? color_proyecto ?? 'var(--primary)';
  }

  protected progreso(objetivo: Objetivo): string {
    return progreso(objetivo.situacion, objetivo.formato, this.unidad(objetivo));
  }

  protected paraHoy(objetivo: Objetivo): string | null {
    return paraHoy(objetivo.situacion, objetivo, this.unidad(objetivo));
  }

  /** Si la sesión abierta cuenta en él y se ha pedido no ver sus datos. */
  protected ofuscado({ en_la_sesion }: Objetivo): boolean {
    return en_la_sesion && this.ofuscada();
  }

  /** El nombre de un botón para el lector de pantalla, con el del objetivo. */
  protected conNombre(texto: string, { nombre }: Objetivo): string {
    return rellenar(texto, { nombre });
  }

  // --- Los botones ---

  protected abrir({ id }: Objetivo): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'objetivo', id }));
  }

  protected empezar({ id }: Objetivo): void {
    void this.peticion.ejecutar(() => this.servicio.iniciar(id));
  }

  /** Lleva a los ajustes de este widget. */
  protected elegir(): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo: 'widget', id: this.numero }));
  }
}
