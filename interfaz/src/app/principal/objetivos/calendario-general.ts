import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideCoffee,
  lucideFlag,
  lucidePenLine,
  lucideTarget,
  lucideUmbrella,
} from '@ng-icons/lucide';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { fechaCorta, hoy } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Casilla, Mes, MesEnCuadricula, diasDelMes, primeroDe } from '../comun/mes';
import { DatosService } from '../datos.service';
import { Unidad, arriba, cantidad, cifraCorta, queToca, sinReparto } from './frases';
import { MarcadorLibres } from './marcador-libres';
import { DiaDeObjetivo, Libre, MesDeObjetivo, Objetivo } from './tipos';

/** Lo que hace falta de cada objetivo para pintarlo. */
export interface EnCalendario {
  objetivo: Objetivo;
  unidad: Unidad;
  color: string;
  /** Con lo que se reconoce en cada día, porque el color puede repetirse. */
  letra: string;
  ofuscado: boolean;
}

/** Un objetivo en un día. */
interface Linea extends EnCalendario {
  dato: DiaDeObjetivo;
  toca: boolean;
  esLimite: boolean;
  /** Lo hecho. Vacío si no hay nada. */
  cifra: string;
  /** Lo que toca. Vacío si nada. */
  previsto: string;
  tapado: boolean;
}

/** `visibles` son los objetivos de los que hay algo que decir ese día. */
type CasillaDeTodos = Casilla & { lineas: Linea[]; visibles: Linea[]; deTodos: boolean };

/** Un día sin nada hecho ni asignado no se pinta: así se ve de un vistazo dónde hay algo. */
function dicenAlgo({ cifra, previsto, esLimite, dato }: Linea): boolean {
  return !!cifra || !!previsto || esLimite || dato.libre === 'este' || dato.extra;
}

/** Un mes con todos los objetivos a la vez, para organizarlos sin ir de uno en uno. */
@Component({
  selector: 'app-calendario-general',
  imports: [Cargando, Fallo, HlmInputImports, MesEnCuadricula, NgIcon],
  viewProviders: [
    provideIcons({
      lucideCheck,
      lucideCoffee,
      lucideFlag,
      lucidePenLine,
      lucideTarget,
      lucideUmbrella,
    }),
  ],
  templateUrl: './calendario-general.html',
  styleUrl: './calendarios.css',
})
export class CalendarioGeneral {
  private readonly datos = inject(DatosService);

  readonly objetivos = input.required<readonly EnCalendario[]>();
  /** Ha cambiado algún día: los planes son otros. */
  readonly cambio = output();

  protected readonly textos = TEXTOS.objetivos.libres;
  protected readonly peticion = new Peticion();
  private readonly leido = signal<{ primero: string; meses: MesDeObjetivo[] } | null>(null);
  private pedido = primeroDe(hoy());
  private readonly hoy = hoy();
  private readonly marcador = new MarcadorLibres();
  /** En cuál se marca y se mueve. Vacío: en todos. */
  protected readonly elegido = signal<number | null>(null);

  protected readonly mes = computed<Mes<CasillaDeTodos> | null>(() => {
    const leido = this.leido();
    if (!leido) return null;
    const lineas = this.objetivos().flatMap((uno) => {
      const suyo = leido.meses.find(({ objetivo }) => objetivo === uno.objetivo.id);
      return suyo ? suyo.dias.map((dato) => this.linea(uno, dato)) : [];
    });
    const casillas = diasDelMes(leido.primero).map((dia) => {
      const suyas = lineas.filter(({ dato }) => dato.dia === dia);
      return this.casilla(dia, suyas);
    });
    return { primero: leido.primero, casillas };
  });

  /** Los nombres de los que no tienen nada repartido por días. */
  protected readonly sinReparto = computed(() =>
    this.objetivos()
      .filter(({ objetivo }) => sinReparto(objetivo))
      .map(({ objetivo }) => objetivo.nombre)
      .join(', '),
  );

  constructor() {
    // Al abrirse, y otra vez cuando los objetivos cambian porque se está escribiendo.
    effect(() => {
      this.objetivos();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  private linea(uno: EnCalendario, dato: DiaDeObjetivo): Linea {
    const { objetivo } = uno;
    return {
      ...uno,
      dato,
      toca: dato.de_escritura && !dato.libre,
      esLimite: objetivo.plazos.some(({ tipo, valor }) => tipo === 'fecha' && valor === dato.dia),
      cifra: Math.floor(dato.hecho) ? cifraCorta(dato.hecho, objetivo.medida) : '',
      previsto: dato.previsto === null ? '' : cifraCorta(arriba(dato.previsto), objetivo.medida),
      tapado: uno.ofuscado && dato.dia === this.hoy,
    };
  }

  private casilla(dia: string, lineas: Linea[]): CasillaDeTodos {
    const deTodos = lineas.some(({ dato }) => dato.libre === 'todos');
    const pulsada = !!this.libreEn(lineas);
    return {
      dia,
      lineas,
      visibles: lineas.filter(dicenAlgo),
      deTodos,
      nombre: this.describir(dia, lineas, deTodos),
      sonido: pulsada ? 'desmarcar' : 'marcar',
      pulsada,
      clases: this.clases(lineas, deTodos),
    };
  }

  private clases(lineas: readonly Linea[], deTodos: boolean): string {
    if (deTodos) return 'libre';
    if (lineas.some(({ previsto }) => previsto)) return 'toca';
    return lineas.some(({ toca }) => toca) ? '' : 'no-toca';
  }

  /** Si el día es libre para lo que se está marcando: para todos o para el elegido. */
  private libreEn(lineas: readonly Linea[]): Libre {
    if (lineas.some(({ dato }) => dato.libre === 'todos')) return 'todos';
    return lineas.find(({ objetivo }) => objetivo.id === this.elegido())?.dato.libre ?? null;
  }

  /** Una línea por objetivo: «Novela: 500 palabras. Cumplido». */
  private describir(dia: string, lineas: readonly Linea[], deTodos: boolean): string {
    const { textos } = this;
    const titulo = deTodos ? `${fechaCorta(dia)}. ${textos.libreTodos}` : fechaCorta(dia);
    const suyas = lineas.map(({ objetivo, unidad, dato, esLimite, cifra, tapado }) => {
      const partes = [
        cifra && !tapado ? cantidad(Math.floor(dato.hecho), unidad) : '',
        dato.previsto === null ? '' : queToca(dato.previsto, unidad),
        dato.cumplido ? textos.cumplido : '',
        dato.libre === 'este' ? textos.libreEste : '',
        dato.extra ? textos.extra : '',
        !dato.de_escritura && !dato.libre ? textos.noToca : '',
        esLimite ? textos.limite : '',
      ];
      const datos = partes.filter(Boolean).join('. ');
      return datos ? `${objetivo.nombre}: ${datos}` : '';
    });
    return [titulo, ...suyas.filter(Boolean)].join('\n');
  }

  protected elegir(valor: string): void {
    this.elegido.set(valor === '' ? null : Number(valor));
  }

  protected pasar(primero: string): void {
    this.pedido = primero;
    void this.peticion.ejecutar(() => this.cargar());
  }

  protected marcar(dia: string, hastaAqui: boolean): void {
    const lineas = this.mes()?.casillas.find((una) => una.dia === dia)?.lineas ?? [];
    const cambio = this.marcador.pulsar(dia, this.libreEn(lineas), this.elegido(), hastaAqui);
    this.cambiar(() =>
      this.datos.marcarLibres(cambio.objetivo, cambio.desde, cambio.hasta, cambio.libre),
    );
  }

  protected mover(uno: string, otro: string): void {
    this.cambiar(() => this.datos.moverDia(this.elegido(), uno, otro));
  }

  /** Cambia algo. Los objetivos llegan cambiados desde fuera, y eso vuelve a leer el mes. */
  private cambiar(accion: () => Promise<void>): void {
    void this.peticion.ejecutar(async () => {
      await accion();
      this.cambio.emit();
    });
  }

  private async cargar(): Promise<void> {
    const primero = this.pedido;
    const meses = await this.datos.calendarioDeTodos(primero);
    if (primero === this.pedido) this.leido.set({ primero, meses });
  }
}
