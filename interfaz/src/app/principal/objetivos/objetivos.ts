import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { fechaCorta } from '../../formato';
import { animar, quieto } from '../../movimiento/animar';
import { Recolocar } from '../../movimiento/recolocar';
import { Rachas as DatosRachas } from '../../logros/tipos';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { BorradoService } from '../borrado.service';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { ListaLogros } from '../comun/lista-logros';
import { Aplicacion, Campo, DatosService, Plantilla, Proyecto } from '../datos.service';
import { EdicionService } from '../edicion.service';
import { EtiquetasService } from '../etiquetas.service';
import { BarraObjetivo } from '../../objetivos/barra-objetivo';
import { CalendarioObjetivos } from './calendario-objetivos';
import { ConfiguracionObjetivo, Nombres } from './configuracion-objetivo';
import { EstadoObjetivo } from './estado-objetivo';
import { DatosDelWidget } from './datos-del-widget';
import { Enfocado, FormularioObjetivo } from './formulario-objetivo';
import { Unidad, cifraCorta, explicar, progreso } from '../../objetivos/frases';
import { fichaNueva } from './leer-objetivo';
import { ESPERA_DEL_CALENDARIO, EnCalendario } from '../../objetivos/lineas';
import { PlanObjetivo } from './plan-objetivo';
import { Rachas } from './rachas';
import { FichaObjetivo, Objetivo, Pasado } from '../../objetivos/tipos';

/** Lo que se abre en una tarjeta. */
type Panel = 'plan' | 'editar' | 'widget';

/** Qué está abierto: el formulario de crear o algo de un objetivo concreto. */
type Abierto = { tipo: 'nuevo' } | { tipo: Panel; id: number; enfocar?: Enfocado };

/** Lo que hace falta para rellenar un objetivo. */
interface Opciones {
  proyectos: Proyecto[];
  campos: Campo[];
  plantillas: Plantilla[];
  aplicaciones: Aplicacion[];
}

/** Los objetivos, con su barra y su plan, y al lado su calendario. */
@Component({
  selector: 'app-objetivos',
  imports: [
    ListaLogros,
    BarraObjetivo,
    CalendarioObjetivos,
    Cargando,
    ConfiguracionObjetivo,
    DatosDelWidget,
    EstadoObjetivo,
    Fallo,
    FormularioObjetivo,
    HlmButtonImports,
    NgIcon,
    NgTemplateOutlet,
    PlanObjetivo,
    Rachas,
    Recolocar,
  ],
  viewProviders: [provideIcons({ lucideCheck })],
  templateUrl: './objetivos.html',
  styleUrl: './objetivos.css',
  host: {
    // Con la ventana abierta de un día para otro, la cuota de hoy ya no sería la de hoy.
    '(window:focus)': 'refrescar()',
  },
})
export class Objetivos {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly datos = inject(DatosService);
  private readonly borrado = inject(BorradoService);
  private readonly etiquetas = inject(EtiquetasService);
  private readonly sesion = inject(NucleoService).sesion;
  private readonly preferencias = inject(PreferenciasService);
  private readonly inyector = inject(Injector);
  private readonly edicion = inject(EdicionService);

  protected readonly textos = TEXTOS.objetivos;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  /** La de leerlos otra vez sola: aparte, para no desactivar los botones mientras se escribe. */
  protected readonly refresco = new Peticion();

  protected readonly todos = signal<Objetivo[] | null>(null);
  protected readonly rachas = signal<DatosRachas | null>(null);
  protected readonly opciones = signal<Opciones>({
    proyectos: [],
    campos: [],
    plantillas: [],
    aplicaciones: [],
  });
  protected readonly activos = computed(() => (this.todos() ?? []).filter((o) => !o.archivado));
  protected readonly archivados = computed(() => (this.todos() ?? []).filter((o) => o.archivado));
  protected readonly abierto = signal<Abierto | null>(null);
  /** Sube cada vez que el calendario tiene que volver a leerse. */
  protected readonly version = signal(0);
  /** Si el calendario ya ha terminado de leerse alguna vez. */
  protected readonly calendarioLeido = signal(false);
  private espera?: ReturnType<typeof setTimeout>;
  private readonly situacion = computed(() => this.sesion().situacion);
  protected readonly conSesion = computed(() => this.situacion() !== 'ninguna');

  constructor() {
    // Al abrirse, y otra vez al empezar o acabar una sesión.
    effect(() => {
      this.situacion();
      void this.peticion.ejecutar(() => this.cargar());
    });
    // Enseña el que se ha pedido en el widget, en cuanto todo ocupa su sitio. En una ventana
    // estrecha el calendario va encima: si llegara después, empujaría la tarjeta hacia abajo.
    effect(() => {
      const pedida = this.edicion.pedida();
      if (pedida?.tipo !== 'objetivo' && pedida?.tipo !== 'objetivo_en_widget') return;
      if (!this.todos()) return;
      if (this.conCalendario() && !this.calendarioLeido()) return;
      this.edicion.pedida.set(null);
      if (pedida.tipo === 'objetivo_en_widget') {
        this.abierto.set({ tipo: 'widget', id: pedida.id });
      }
      afterNextRender(() => this.irA(pedida.id), { injector: this.inyector });
    });
    // Lo mismo con un día, que se ve en el calendario.
    effect(() => {
      const pedida = this.edicion.pedida();
      if (pedida?.tipo !== 'dia' || !this.todos()) return;
      this.edicion.pedida.set(null);
      void untracked(() => this.verDia(pedida.id));
    });
    const escucha = this.datos.alGuardar(() => this.avanzar());
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.espera);
      void escucha.then((dejar) => dejar());
    });
  }

  /** Se ha guardado lo que se está escribiendo: la lista avanza ya, y el calendario espera. */
  private avanzar(): void {
    void this.refresco.ejecutar(() => this.leerLista());
    this.espera ??= setTimeout(() => this.releerCalendario(), ESPERA_DEL_CALENDARIO);
  }

  private releerCalendario(): void {
    clearTimeout(this.espera);
    this.espera = undefined;
    this.version.update((version) => version + 1);
  }

  /** Vuelve a leer cómo van, porque ha cambiado algún día o puede ser otro. */
  protected readonly refrescar = (): void => {
    void this.refresco.ejecutar(() => this.leer());
  };

  /** Ha cambiado lo que enseña el widget de uno. Las cuentas siguen igual. */
  protected releer(): void {
    void this.refresco.ejecutar(() => this.leerLista());
  }

  // --- Lo que se enseña de cada uno ---

  protected unidad({ medida, campo }: Objetivo): Unidad {
    return { medida, campo: this.opciones().campos.find(({ id }) => id === campo)?.nombre };
  }

  protected proyecto(objetivo: Objetivo): Proyecto | undefined {
    return this.opciones().proyectos.find(({ id }) => id === objetivo.proyecto);
  }

  protected color(objetivo: Objetivo): string {
    return objetivo.color ?? this.proyecto(objetivo)?.color ?? 'var(--primary)';
  }

  /** Cómo se llama lo que ha elegido, que se guarda con su número. */
  protected nombres(objetivo: Objetivo): Nombres {
    const { plantillas, aplicaciones } = this.opciones();
    const etiquetas = this.etiquetas.todas();
    return {
      proyecto: this.proyecto(objetivo)?.nombre,
      etiquetas: etiquetas
        .filter(({ id }) => objetivo.etiquetas.includes(id))
        .map(({ nombre }) => nombre),
      plantilla: plantillas.find(({ id }) => id === objetivo.plantilla)?.nombre,
      aplicacion: aplicaciones.find(({ id }) => id === objetivo.aplicacion)?.nombre,
    };
  }

  /** Qué cuenta y cada cuánto: «Novela · borrador-1 · Hoy». */
  protected descripcion(objetivo: Objetivo): string {
    const { proyecto, etiquetas, plantilla, aplicacion } = this.nombres(objetivo);
    const cuando = this.textos.ahora[objetivo.periodo];
    const partes = [proyecto, etiquetas.join(', '), plantilla, aplicacion, cuando];
    return partes.filter(Boolean).join(' · ');
  }

  /** Lo que necesita el calendario. */
  protected readonly enCalendario = computed<EnCalendario[]>(() =>
    this.activos().map((objetivo, orden) => ({
      objetivo,
      // A, B, C… y, si se acaban, números.
      letra: orden < 26 ? String.fromCharCode(65 + orden) : String(orden - 25),
      unidad: this.unidad(objetivo),
      color: this.color(objetivo),
      ofuscado: this.ofuscado(objetivo),
    })),
  );

  protected progreso(objetivo: Objetivo): string {
    return progreso(objetivo.situacion, objetivo.formato, this.unidad(objetivo));
  }

  protected frases(objetivo: Objetivo): string[] {
    return explicar(objetivo.situacion, objetivo, this.unidad(objetivo));
  }

  /** Si la sesión abierta cuenta en él y se ha pedido no ver sus datos. */
  protected ofuscado(objetivo: Objetivo): boolean {
    return objetivo.en_la_sesion && this.sesion().ofuscada;
  }

  /** Cuándo fue un periodo que ya ha acabado: su día o el primero de ellos. */
  protected cuando({ desde }: Pasado): string {
    return fechaCorta(desde);
  }

  protected hecho({ hecho }: Pasado, { medida }: Objetivo): string {
    return cifraCorta(hecho, medida);
  }

  // --- Abrir y cerrar ---

  protected esta(tipo: Panel, id: number): boolean {
    const abierto = this.abierto();
    return abierto?.tipo === tipo && abierto.id === id;
  }

  protected enfocado(): Enfocado | null {
    const abierto = this.abierto();
    return abierto?.tipo === 'editar' ? (abierto.enfocar ?? null) : null;
  }

  protected alternar(tipo: Panel, id: number): void {
    this.abierto.set(this.esta(tipo, id) ? null : { tipo, id });
  }

  /** Baja hasta la tarjeta de un objetivo y la señala un momento. */
  protected irA(id: number): void {
    const tarjeta = this.elemento.querySelector<HTMLElement>(`[data-tarjeta="${id}"]`);
    if (!tarjeta) return;
    // Si todavía está entrando, no se sabría dónde va a quedar.
    if (!quieto()) tarjeta.getAnimations().forEach((entrada) => entrada.finish());
    tarjeta.focus({ preventScroll: true });
    this.bajarA(tarjeta);
    this.senalar(tarjeta);
  }

  private bajarA(destino: HTMLElement): void {
    const bajar = () =>
      destino.scrollIntoView({ block: 'start', behavior: quieto() ? 'auto' : 'smooth' });
    bajar();
    // Lo que llega mientras tanto, como los logros del día, lo puede haber empujado. Se mira una
    // vez al acabar, y solo durante un momento: después, quien mueve la página es el usuario.
    document.addEventListener('scrollend', bajar, {
      once: true,
      capture: true,
      signal: AbortSignal.timeout(1_500),
    });
  }

  private senalar(tarjeta: HTMLElement): void {
    const senal = '0 0 0 3px var(--primary)';
    void animar(tarjeta, [{}, { boxShadow: senal, offset: 0.3 }, {}], 1_400, 'ease-out');
  }

  // --- El calendario ---

  private readonly calendario = viewChild(CalendarioObjetivos);
  /** El que se ha pedido ver solo. Puede haberse archivado o borrado después. */
  protected readonly pedido = signal<number | null>(null);
  protected readonly soloUno = computed(() => {
    const pedido = this.pedido();
    return this.activos().some(({ id }) => id === pedido) ? pedido : null;
  });
  protected readonly conCalendario = computed(
    () => this.preferencias.actuales().calendario_objetivos && this.activos().length > 0,
  );
  /** Si se ha mostrado u ocultado: al entrar en el apartado, ya está en su sitio. */
  protected readonly alternado = signal(false);

  protected alternarCalendario(): void {
    void this.mostrarCalendario(!this.conCalendario());
  }

  private mostrarCalendario(calendario_objetivos: boolean): Promise<boolean> {
    this.alternado.set(true);
    return this.peticion.ejecutar(() => this.preferencias.cambiar({ calendario_objetivos }));
  }

  /** Deja solo ese objetivo en el calendario o, si ya lo estaba, vuelve a ponerlos todos. */
  protected async verEnCalendario(id: number): Promise<void> {
    const quitar = this.conCalendario() && this.soloUno() === id;
    this.pedido.set(quitar ? null : id);
    if (quitar) return;
    if (!this.conCalendario() && !(await this.mostrarCalendario(true))) return;
    afterNextRender(() => this.ensenarCalendario(), { injector: this.inyector });
  }

  /** Enseña un día con todos los objetivos, como en el widget. Si no se ve el calendario, lo pone. */
  private async verDia(dia: string): Promise<void> {
    if (!this.activos().length) return;
    this.pedido.set(null);
    if (!this.conCalendario()) {
      if (!(await this.mostrarCalendario(true))) return;
      // En su sitio desde el principio: creciendo, no se sabría hasta dónde bajar.
      this.alternado.set(false);
    }
    afterNextRender(() => void this.calendario()?.verDia(dia), { injector: this.inyector });
  }

  private ensenarCalendario(): void {
    const lado = this.elemento.querySelector<HTMLElement>('.lado');
    if (!lado) return;
    // Al lado de la lista está siempre a la vista. Encima de ella, hay que subir.
    if (getComputedStyle(lado).position !== 'sticky') this.bajarA(lado);
    const tarjeta = lado.querySelector<HTMLElement>('.tarjeta');
    if (tarjeta) this.senalar(tarjeta);
  }

  protected editar(id: number, enfocar?: Enfocado): void {
    this.abierto.set({ tipo: 'editar', id, enfocar });
  }

  /** Con lo que se abre el formulario de crear. */
  protected nuevo = fichaNueva(null);

  protected crear(): void {
    this.nuevo = fichaNueva(this.sesion().proyecto?.id ?? null);
    this.abierto.set({ tipo: 'nuevo' });
  }

  // --- Cambios ---

  protected async guardar(id: number | null, ficha: FichaObjetivo): Promise<void> {
    if (await this.cambiar(() => this.datos.guardarObjetivo(id, ficha))) this.abierto.set(null);
  }

  /** Si se sabe con qué proyecto empezar. Una plantilla puede traer el suyo. */
  protected conProyecto({ proyecto, plantilla }: Objetivo): boolean {
    return proyecto !== null || plantilla !== null || this.sesion().proyecto !== null;
  }

  protected ayudaEmpezar(objetivo: Objetivo): string {
    if (this.conSesion()) return this.textos.haySesion;
    return this.conProyecto(objetivo) ? this.textos.ayudaEmpezar : this.textos.faltaProyecto;
  }

  protected empezar(id: number): void {
    void this.peticion.ejecutar(() => this.datos.iniciarObjetivo(id));
  }

  protected archivar(id: number, archivado: boolean): void {
    void this.cambiar(() => this.datos.archivarObjetivo(id, archivado));
  }

  protected quitarPlazos(id: number): void {
    void this.cambiar(() => this.datos.quitarPlazos(id));
  }

  protected borrar(id: number): void {
    void this.peticion.ejecutar(() => this.borrado.borrar('objetivo', id, () => this.leer()));
  }

  /** Hace un cambio y vuelve a leer la lista. Devuelve si ha ido bien. */
  private cambiar(accion: () => Promise<void>): Promise<boolean> {
    return this.peticion.ejecutar(async () => {
      await accion();
      await this.leer();
    });
  }

  private async leer(): Promise<void> {
    await this.leerLista();
    this.releerCalendario();
  }

  private async leerLista(): Promise<void> {
    // Van juntas: si las rachas llegaran después, empujarían las tarjetas.
    const [todos, rachas] = await Promise.all([
      this.datos.objetivos(),
      // Son un añadido: si fallan, los objetivos se ven igual.
      this.datos.rachas().catch((error: unknown) => (console.error(error), null)),
    ]);
    this.rachas.set(rachas);
    this.todos.set(todos);
  }

  private async cargar(): Promise<void> {
    const [proyectos, campos, plantillas, aplicaciones] = await Promise.all([
      this.datos.proyectos(),
      this.datos.campos(),
      this.datos.plantillas(),
      this.datos.aplicaciones(),
      this.etiquetas.cargar(),
    ]);
    this.opciones.set({ proyectos, campos, plantillas, aplicaciones });
    await this.leer();
  }
}
