import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy, masDias, primeroDe } from '../../formato';
import { NucleoService } from '../../nucleo.service';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Mes, MesEnCuadricula } from '../comun/mes';
import { CuadriculaDias, DiaPintado } from './cuadricula-dias';
import { describir, fondoDe } from './frases-del-panel';
import { PanelService } from './panel.service';
import { Seleccion } from './seleccion';
import { DiaDeCalendario, FichaCalendario, Filtros, Vista } from './tipos';
import { diasDe, pasosDe, tituloDe, vecino } from './tramos';

/** Lo que se está viendo: siempre con sus datos, para no enseñar antes un calendario vacío. */
interface Leido {
  vista: Vista;
  dia: string;
  ficha: FichaCalendario;
  dias: DiaDeCalendario[];
}

const NIVELES = [0, 1, 2, 3, 4];

/**
 * Un calendario del panel: cada día, con el color de su nivel. Aquí se eligen los días, igual
 * en las tres vistas: los atiende el elemento que las contiene, que los reconoce por `data-dia`.
 */
@Component({
  selector: 'app-calendario-panel',
  imports: [CuadriculaDias, HlmButtonImports, MesEnCuadricula, NgIcon],
  viewProviders: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  templateUrl: './calendario-panel.html',
  styleUrl: './calendario-panel.css',
  host: { '(window:pointerup)': 'soltar()', '(window:pointercancel)': 'soltar()' },
})
export class CalendarioPanel {
  private readonly panel = inject(PanelService);
  private readonly sonido = inject(SonidoService);
  private readonly sesion = inject(NucleoService).sesion;

  readonly ficha = input.required<FichaCalendario>();
  /** Los del panel, que se suman a los suyos. */
  readonly filtros = input.required<Filtros>();
  readonly seleccion = input.required<Seleccion>();
  /** Sube cuando hay que volver a leerlo. */
  readonly version = input(0);
  /** Cómo se llama cada objetivo. */
  readonly objetivos = input<ReadonlyMap<number, string>>(new Map());
  /** Lo que cuenta, si tiene filtros propios, o por qué no cuenta nada. */
  readonly nota = input<string | null>(null);
  readonly cambiarVista = output<Vista>();

  protected readonly textos = TEXTOS.panel;
  protected readonly vistas = Object.entries(this.textos.vistas) as [Vista, string][];
  protected readonly niveles = computed(() => {
    const { color } = this.ficha();
    return NIVELES.map((nivel) => fondoDe(nivel, color));
  });

  /** Un día de los que se quieren ver. */
  protected readonly dia = signal(hoy());
  protected readonly leido = signal<Leido | null>(null);
  protected readonly fallo = signal<string | null>(null);
  /** El día sobre el que está el ratón o el foco. */
  private readonly senalado = signal<string | null>(null);
  private arrastrando: string | null = null;
  /** Si el clic que llega es el de soltar. */
  private arrastrado = false;
  private vez = 0;

  protected readonly pintados = computed<DiaPintado[]>(() => {
    const leido = this.leido();
    if (!leido) return [];
    const elegidos = new Set(this.seleccion().dias());
    const { color } = this.ficha();
    const tapado = this.sesion().ofuscada ? hoy() : null;
    return leido.dias.map((uno) => ({
      dia: uno.dia,
      nombre: uno.dia === tapado ? this.textos.hoy : this.describir(uno, leido.ficha),
      pulsada: elegidos.has(uno.dia),
      fondo: fondoDe(uno.nivel, color),
      escritas: uno.escritas,
      segundos: uno.segundos,
      tapado: uno.dia === tapado,
    }));
  });
  protected readonly mes = computed<Mes<DiaPintado>>(() => ({
    primero: primeroDe(this.leido()?.dia ?? hoy()),
    casillas: this.pintados(),
  }));
  protected readonly titulo = computed(() => {
    const leido = this.leido();
    return leido ? tituloDe(leido.vista, leido.dia) : '';
  });
  protected readonly conHoy = computed(() => this.leido()?.dias.some(({ dia }) => dia === hoy()));
  /** Lo que se dice del día señalado. */
  protected readonly frase = computed(
    () => this.pintados().find(({ dia }) => dia === this.senalado())?.nombre ?? this.textos.pista,
  );

  constructor() {
    effect(() => {
      const [ficha, filtros, dia] = [this.ficha(), this.filtros(), this.dia()];
      this.version();
      void untracked(() => this.leer(ficha, filtros, dia));
    });
    // Una respuesta que llegue después ya no interesa.
    inject(DestroyRef).onDestroy(() => this.vez++);
  }

  private async leer(ficha: FichaCalendario, filtros: Filtros, dia: string): Promise<void> {
    const vez = ++this.vez;
    const tramo = diasDe(ficha.vista, dia);
    try {
      const dias = await this.panel.dias(ficha, filtros, tramo[0], tramo[tramo.length - 1]);
      if (vez !== this.vez) return;
      this.leido.set({ vista: ficha.vista, dia, ficha, dias });
      this.fallo.set(null);
    } catch (error) {
      if (vez === this.vez) this.fallo.set(String(error));
    }
  }

  private describir(dia: DiaDeCalendario, { medidas }: FichaCalendario): string {
    const nombre = (id: number) => this.objetivos().get(id) ?? this.textos.objetivoPerdido;
    return describir(dia, medidas, nombre);
  }

  protected ir(sentido: 1 | -1): void {
    this.dia.set(vecino(this.ficha().vista, this.dia(), sentido));
  }

  protected irAHoy(): void {
    this.dia.set(hoy());
  }

  // --- Elegir días ---

  protected empezar(suceso: PointerEvent): void {
    const dia = diaDe(suceso);
    this.arrastrado = false;
    if (!dia || suceso.button !== 0 || suceso.shiftKey) return;
    this.arrastrando = dia;
    this.seleccion().empezar(dia, suceso.ctrlKey);
  }

  protected pasarPor(suceso: PointerEvent): void {
    const dia = diaDe(suceso);
    if (!dia) return;
    this.senalado.set(dia);
    if (!this.arrastrando || (dia === this.arrastrando && !this.arrastrado)) return;
    this.arrastrado = true;
    this.seleccion().arrastrar(dia);
  }

  protected soltar(): void {
    this.arrastrando = null;
  }

  protected pulsar(suceso: MouseEvent): void {
    const dia = diaDe(suceso);
    if (!dia || this.arrastrado) return;
    if (suceso.shiftKey) this.seleccion().extender(dia);
    else this.seleccion().pulsar(dia, suceso.ctrlKey);
    this.sonido.tocar('marcar');
  }

  /** Mayús con las flechas alarga lo elegido. Ctrl con Espacio suma un día. Escape lo quita. */
  protected teclear(suceso: KeyboardEvent): void {
    const dia = diaDe(suceso);
    if (!dia) return;
    const pasos = pasosDe(this.ficha().vista, suceso.key);
    if (pasos && suceso.shiftKey) {
      this.seleccion().extender(masDias(dia, pasos), dia);
    } else if (suceso.key === ' ' && suceso.ctrlKey) {
      suceso.preventDefault();
      this.seleccion().pulsar(dia, true);
      this.sonido.tocar('marcar');
    } else if (suceso.key === 'Escape') {
      this.seleccion().quitar();
    }
  }

  protected senalar(suceso: Event): void {
    this.senalado.set(diaDe(suceso));
  }

  protected dejar(): void {
    this.senalado.set(null);
  }
}

/** El día en el que ha pasado algo, si ha sido en uno. */
function diaDe(suceso: Event): string | null {
  return (suceso.target as Element).closest<HTMLElement>('[data-dia]')?.dataset['dia'] ?? null;
}
