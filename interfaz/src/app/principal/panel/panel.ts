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
import {
  lucideCopy,
  lucideGripVertical,
  lucidePencil,
  lucidePlus,
  lucideTrash2,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy, rellenar } from '../../formato';
import { deslizar } from '../../movimiento/deslizar';
import { FLECHAS } from '../../movimiento/flechas';
import { NucleoService } from '../../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../../objetivos/lineas';
import { llevado } from '../../objetivos/orden-de-lista';
import { Peticion } from '../../peticion';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { ofrecerDeshacer } from '../comun/deshacer';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService, Plantilla, Proyecto } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { CalendarioPanel } from './calendario-panel';
import { seVe } from './casar';
import { DetalleDias } from './detalle-dias';
import { EstirarTarjeta, Tirador } from './estirar-tarjeta';
import { FiltrosPanel } from './filtros-panel';
import { FormularioCalendario } from './formulario-calendario';
import { calendarioNuevo } from './leer-calendario';
import { MoverTarjeta } from './mover-tarjeta';
import { PanelService } from './panel.service';
import { Seleccion } from './seleccion';
import { Tamano, entreLosTres } from './tamanos';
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
      lucideCopy,
      lucideGripVertical,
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
  private readonly sonido = inject(SonidoService);
  private readonly vista = inject(ChangeDetectorRef);
  private readonly sesion = inject(NucleoService).sesion;

  protected readonly titulo = TEXTOS.principal.panel;
  protected readonly textos = TEXTOS.panel;
  protected readonly peticion = new Peticion();
  protected readonly seleccion = new Seleccion();

  protected readonly calendarios = signal<Calendario[] | null>(null);
  protected readonly filtros = signal<Filtros>(SIN_FILTROS);
  protected readonly proyectos = signal<Proyecto[]>([]);
  protected readonly plantillas = signal<Plantilla[]>([]);
  protected readonly campos = signal<Campo[]>([]);
  protected readonly objetivos = signal<ReadonlyMap<number, string>>(new Map());
  /** Lo que cuenta en cada objetivo. */
  private readonly deObjetivos = signal<ReadonlyMap<number, Filtros>>(new Map());
  /** El que se está creando o cambiando, tal como va quedando. */
  private readonly borrador = signal<{ id: number | null; ficha: FichaCalendario } | null>(null);
  protected readonly detalle = signal<{ dias: readonly string[]; suyo: DetalleDeDias } | null>(
    null,
  );
  /** Sube cada vez que hay que volver a leer los días. */
  protected readonly version = signal(0);
  private espera?: ReturnType<typeof setTimeout>;
  private readonly situacion = computed(() => this.sesion().situacion);

  /** Los que no tienen nada que contar con los filtros puestos. El que se cambia se ve siempre. */
  private readonly ocultos = computed(() => {
    const conocido = {
      plantillas: this.plantillas(),
      etiquetas: this.etiquetas.todas(),
      objetivos: this.deObjetivos(),
    };
    return (this.calendarios() ?? []).filter(
      (uno) => uno.id !== this.borrador()?.id && !seVe(uno, this.filtros(), conocido),
    );
  });
  protected readonly aviso = computed(() => {
    const nombres = this.ocultos().map(({ nombre }) => `«${nombre}»`);
    if (!nombres.length) return null;
    const texto = nombres.length === 1 ? this.textos.oculto : this.textos.ocultos;
    return rellenar(texto, { nombres: nombres.join(', ') });
  });

  protected readonly tarjetas = computed<Tarjeta[]>(() => {
    const ocultos = this.ocultos();
    const borrador = this.borrador();
    const guardados = (this.calendarios() ?? [])
      .filter((calendario) => !ocultos.includes(calendario))
      .map((calendario) => {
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

  private readonly cuadricula = viewChild.required<ElementRef<HTMLElement>>('cuadricula');
  /** Si ya se ha cambiado alguna de sitio o de tamaño. */
  protected readonly movidas = signal(false);
  /** Cómo estaban antes de coger una, por si no se puede guardar o se deja a medias. */
  private antes: Calendario[] = [];
  private readonly movimiento = new MoverTarjeta(() => this.cuadricula().nativeElement, {
    alCoger: () => {
      this.recordar();
      this.sonido.tocar('coger');
    },
    alPasar: (una, otra) => {
      this.llevar(una, otra);
      this.sonido.tocar('hueco');
    },
    alSoltar: () => {
      this.sonido.tocar('soltar');
      this.guardarOrden();
    },
    alCancelar: () => this.devolver(),
  });
  private readonly tiron = new EstirarTarjeta(() => this.cuadricula().nativeElement, {
    alCambiar: (id, tamano) => this.medir(id, tamano),
    alSoltar: (id) => this.guardarTamano(id),
    alCancelar: () => this.deslizar(() => this.devolver()),
  });
  protected readonly silueta = this.tiron.silueta;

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
      this.movimiento.cancelar();
      this.tiron.cancelar();
      clearTimeout(this.espera);
      void escucha.then((dejar) => dejar());
    });
  }

  private async cargar(): Promise<void> {
    const [filtros, proyectos, plantillas, campos, objetivos, calendarios] = await Promise.all([
      this.panel.filtros(),
      this.datos.proyectos(),
      this.datos.plantillas(),
      this.datos.campos(),
      this.datos.objetivos(),
      this.panel.calendarios(),
      this.etiquetas.cargar(),
    ]);
    this.filtros.set(filtros);
    this.proyectos.set(proyectos);
    this.plantillas.set(plantillas);
    this.campos.set(campos);
    this.deObjetivos.set(new Map(objetivos.map((objetivo) => [objetivo.id, objetivo])));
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
    const { color, vista, medidas, combinacion, filtros, ancho, alto, datos } = ficha;
    const copia = { color, vista, medidas, combinacion, filtros, ancho, alto, datos };
    const nombre = this.con(this.textos.copia, ficha).slice(0, 120);
    void this.cambiar(async () => {
      await this.panel.guardarCalendario(null, { ...copia, nombre });
    });
  }

  // --- Moverlos ---

  /** Se coge por la cabecera: por el asa o por donde no haya un botón. */
  protected coger(suceso: PointerEvent, { id, editando }: Tarjeta): void {
    const donde = suceso.target as Element;
    const boton = donde.closest('button');
    if (id === null || editando || !donde.closest('.fila')) return;
    if (!boton || boton.classList.contains('asa')) this.movimiento.preparar(suceso, id);
  }

  /** Lo cambia de sitio con el de al lado, de los que se ven. */
  protected moverConTecla(suceso: KeyboardEvent, { id }: Tarjeta): void {
    const pasos = FLECHAS[suceso.key] as number | undefined;
    if (!pasos || id === null) return;
    suceso.preventDefault();
    const visibles = this.tarjetas().map((tarjeta) => tarjeta.id);
    const otra = visibles[visibles.indexOf(id) + Math.sign(pasos)] ?? null;
    if (otra === null) return;
    const asa = suceso.currentTarget as HTMLElement;
    this.recordar();
    this.deslizar(() => this.llevar(id, otra));
    // Al cambiar de sitio pierde el foco.
    asa.focus();
    this.sonido.tocar('hueco');
    this.guardarOrden();
  }

  /** Pone una en el sitio de otra. Las que no se ven por los filtros también están en la lista. */
  private llevar(una: number, otra: number): void {
    const lista = this.calendarios() ?? [];
    const lugar = (id: number) => lista.findIndex((uno) => uno.id === id);
    this.calendarios.set(llevado(lista, lugar(una), lugar(otra)));
    this.vista.detectChanges();
  }

  private guardarOrden(): void {
    const ids = (this.calendarios() ?? []).map(({ id }) => id);
    if (ids.join() === this.antes.map(({ id }) => id).join()) return;
    void this.guardarColocado(() => this.panel.ordenar(ids));
  }

  // --- Cambiar su tamaño ---

  protected tirar(suceso: PointerEvent, { id, ficha }: Tarjeta, tirador: Tirador): void {
    if (id === null) return;
    this.recordar();
    this.tiron.empezar(suceso, id, { ancho: ficha.ancho, alto: ficha.alto }, tirador);
  }

  /** Las flechas de los lados cambian el ancho, y las otras, el alto. */
  protected estirarConTecla(suceso: KeyboardEvent, { id, ficha }: Tarjeta): void {
    const pasos = FLECHAS[suceso.key] as number | undefined;
    if (!pasos || id === null) return;
    suceso.preventDefault();
    const aLoAncho = Math.abs(pasos) === 1;
    const paso = Math.sign(pasos);
    this.recordar();
    this.medir(id, {
      ancho: entreLosTres(ficha.ancho + (aLoAncho ? paso : 0)),
      alto: entreLosTres(ficha.alto + (aLoAncho ? 0 : paso)),
    });
    this.guardarTamano(id);
  }

  private medir(id: number, tamano: Tamano): void {
    this.deslizar(() => {
      this.calendarios.update(
        (todos) => todos && todos.map((uno) => (uno.id === id ? { ...uno, ...tamano } : uno)),
      );
      this.vista.detectChanges();
    });
    this.sonido.tocar('hueco');
  }

  private guardarTamano(id: number): void {
    const suyo = (lista: Calendario[]) => lista.find((uno) => uno.id === id);
    const [ahora, antes] = [suyo(this.calendarios() ?? []), suyo(this.antes)];
    if (!ahora || (ahora.ancho === antes?.ancho && ahora.alto === antes.alto)) return;
    void this.guardarColocado(() => this.panel.cambiarTamano(id, ahora));
  }

  /** «Mediano» o «mediano de ancho, pequeño de alto». */
  protected tamano({ ancho, alto }: Tamano): string {
    const [a, b] = [this.textos.iguales[ancho - 1], this.textos.iguales[alto - 1]];
    return ancho === alto ? a : rellenar(this.textos.distintos, { ancho: a, alto: b });
  }

  protected conTamano(ficha: FichaCalendario): string {
    const datos = { nombre: ficha.nombre, tamano: this.tamano(ficha) };
    return rellenar(this.textos.tamano, datos);
  }

  private recordar(): void {
    this.antes = this.calendarios() ?? [];
    this.movidas.set(true);
  }

  private devolver(): void {
    this.calendarios.set(this.antes);
    this.vista.detectChanges();
  }

  private deslizar(cambio: () => void): void {
    deslizar(this.cuadricula().nativeElement, cambio);
  }

  /** Guarda cómo han quedado. Ya se ven así: si falla, vuelven a como estaban. */
  private async guardarColocado(accion: () => Promise<void>): Promise<void> {
    const antes = this.antes;
    if (!(await this.peticion.ejecutar(accion))) this.calendarios.set(antes);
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
