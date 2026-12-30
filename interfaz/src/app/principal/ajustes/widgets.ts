import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { Objetivo } from '../../objetivos/tipos';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { DatosService, WidgetGuardado } from '../datos.service';
import { EdicionService } from '../edicion.service';
import { LugarWidget } from './lugar-widget';

/**
 * Los widgets: cuáles hay, qué objetivos enseña cada uno y dónde aparece. Debajo, lo que es
 * igual para todos: si se pueden arrastrar y cuánto dejan ver lo que tienen detrás.
 */
@Component({
  selector: 'app-widgets',
  imports: [Cargando, Fallo, HlmButtonImports, LugarWidget],
  templateUrl: './widgets.html',
  styleUrl: './widgets.css',
})
export class Widgets implements OnInit {
  private readonly datos = inject(DatosService);
  private readonly servicio = inject(PreferenciasService);
  private readonly edicion = inject(EdicionService);
  private readonly inyector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly textos = TEXTOS.widgets;
  protected readonly preferencias = this.servicio.actuales;
  protected readonly peticion = new Peticion();

  protected readonly widgets = signal<WidgetGuardado[]>([]);
  /** Los que se pueden elegir: los que no están archivados. */
  protected readonly objetivos = signal<Objetivo[]>([]);
  /** El que se ha pedido cambiar. Puede haberse borrado después. */
  protected readonly pedido = signal<number | null>(null);
  protected readonly elegido = computed(() => {
    const widgets = this.widgets();
    return widgets.find(({ id }) => id === this.pedido()) ?? widgets.at(0);
  });

  constructor() {
    // Enseña el que ha pedido él mismo, en cuanto se han leído.
    effect(() => {
      const pedida = this.edicion.pedida();
      if (pedida?.tipo !== 'widget' || !this.widgets().length) return;
      this.edicion.pedida.set(null);
      this.pedido.set(pedida.id);
      afterNextRender(() => this.elemento.scrollIntoView({ block: 'start' }), {
        injector: this.inyector,
      });
    });
  }

  ngOnInit(): void {
    void this.peticion.ejecutar(() => this.leer());
  }

  private async leer(): Promise<void> {
    const [widgets, objetivos] = await Promise.all([this.datos.widgets(), this.datos.objetivos()]);
    this.objetivos.set(objetivos.filter(({ archivado }) => !archivado));
    this.widgets.set(widgets);
  }

  /** Se llama como lo que enseña: «Novela, 500 al día». */
  protected nombre({ de_sesion, objetivos }: WidgetGuardado): string {
    if (de_sesion) return this.textos.deSesion;
    const suyos = this.objetivos().filter(({ id }) => objetivos.includes(id));
    return suyos.map(({ nombre }) => nombre).join(', ') || this.textos.sinObjetivos;
  }

  /** Nace con todos los objetivos, para que se vea algo. Después se quitan los que sobren. */
  protected crear(): void {
    void this.peticion.ejecutar(async () => {
      this.pedido.set(await this.datos.crearWidget(this.objetivos().map(({ id }) => id)));
      await this.leer();
    });
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(async () => {
      await this.datos.borrarWidget(id);
      await this.leer();
    });
  }

  /** Pone un objetivo en un widget o, si ya estaba, lo quita. */
  protected marcarObjetivo({ id, objetivos }: WidgetGuardado, objetivo: number): void {
    const quedan = objetivos.filter((uno) => uno !== objetivo);
    const nuevos = quedan.length < objetivos.length ? quedan : [...objetivos, objetivo];
    void this.peticion.ejecutar(async () => {
      await this.datos.cambiarWidget(id, nuevos);
      await this.leer();
    });
  }

  protected marcar(cual: 'bloquear_widget' | 'cambiar_opacidad_encima', suceso: Event): void {
    const { checked } = suceso.target as HTMLInputElement;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [cual]: checked }));
  }

  protected cambiarOpacidad(
    cual: 'opacidad_widget' | 'opacidad_widget_encima',
    suceso: Event,
  ): void {
    const { value } = suceso.target as HTMLInputElement;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [cual]: Number(value) }));
  }
}
