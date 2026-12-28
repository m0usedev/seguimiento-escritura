import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  TemplateRef,
  afterNextRender,
  computed,
  contentChild,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { hoy, masDias } from '../../formato';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Arrastre } from './arrastre';

/** Un día del mes, tal como se ve. */
export interface Casilla {
  dia: string;
  /** Todo lo que se sabe de él, para quien no ve la pantalla y al dejar el ratón encima. */
  nombre: string;
  /** Las de `mes.css`: «toca», «libre», «no-toca» o, en un campo de fecha, «elegida». */
  clases?: string;
  /** El sonido al pulsarlo. */
  sonido?: string;
  /** Si es uno de los elegidos. Vacío si no se pueden elegir. */
  pulsada?: boolean;
  desactivada?: boolean;
}

/** Un clic en un día. `origen` es lo que se ha pulsado dentro de él. */
export interface Pulsacion {
  dia: string;
  mayus: boolean;
  origen: Element;
}

/** Un mes entero. `primero` es su día 1. Cada calendario añade a las casillas lo que necesite. */
export interface Mes<C extends Casilla = Casilla> {
  primero: string;
  casillas: C[];
}

/** Cuántos días mueve cada flecha del teclado. */
const FLECHAS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const NOMBRE = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** El primer día del mes de una fecha. */
export function primeroDe(dia: string): string {
  return `${dia.slice(0, 7)}-01`;
}

/** Todos los días del mes de una fecha. */
export function diasDelMes(dia: string): string[] {
  const primero = primeroDe(dia);
  const dias: string[] = [];
  for (let otro = primero; primeroDe(otro) === primero; otro = masDias(otro, 1)) dias.push(otro);
  return dias;
}

/**
 * Un mes en una cuadrícula, con sus botones para pasar a otro. Lo usan los calendarios de los
 * objetivos y el campo de fecha: aquí está lo que tienen en común, que es moverse por él con
 * el teclado, deslizarse al cambiar de mes y arrastrar un día a otro.
 *
 * Lo que sale dentro de cada día lo pone quien lo usa, con una plantilla `<ng-template let-dia>`.
 */
@Component({
  selector: 'app-mes',
  imports: [HlmButtonImports, NgIcon, NgTemplateOutlet],
  viewProviders: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  templateUrl: './mes.html',
  styleUrl: './mes.css',
  host: { '[class.compacto]': 'compacto()' },
})
export class MesEnCuadricula {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly inyector = inject(Injector);
  private readonly sonido = inject(SonidoService);

  readonly mes = input.required<Mes>();
  /** Días pequeños, solo con su número. */
  readonly compacto = input(false);
  /** Si un día se puede llevar a otro. */
  readonly arrastrable = input(false);
  /** Se quiere ver otro mes: su primer día. */
  readonly pasar = output<string>();
  readonly pulsar = output<Pulsacion>();
  readonly mover = output<{ uno: string; otro: string }>();

  protected readonly contenido = contentChild<TemplateRef<unknown>>('casilla');
  protected readonly textos = TEXTOS.mes;
  /** Se vuelve a mirar con cada mes que llega: la ventana puede seguir abierta mañana. */
  protected readonly hoy = computed(() => {
    this.mes();
    return hoy();
  });

  /** El mes con el lado por el que llega: 1 por la derecha y -1 por la izquierda. */
  protected readonly visible = linkedSignal<Mes, Mes & { sentido: number }>({
    source: this.mes,
    computation: (mes, antes) => ({
      ...mes,
      sentido: antes && mes.primero < antes.value.primero ? -1 : 1,
    }),
  });
  protected readonly titulo = computed(() => NOMBRE.format(Date.parse(this.mes().primero)));

  /** El día en el que se ha estado con el teclado. */
  private readonly visitado = signal<string | null>(null);
  /** Al que se entra con el tabulador. Los demás se alcanzan desde él con las flechas. */
  protected readonly entrada = computed(() => {
    const { casillas } = this.mes();
    const esta = (dia: string | null | undefined) => casillas.find((una) => una.dia === dia)?.dia;
    const elegida = casillas.find(({ clases }) => clases === 'elegida')?.dia;
    return esta(this.visitado()) ?? elegida ?? esta(this.hoy()) ?? casillas[0]?.dia;
  });
  /** El día que tiene que recibir el foco cuando llegue su mes. */
  private pendiente: string | null = null;

  private readonly arrastre = new Arrastre(this.elemento, {
    alCoger: () => this.sonido.tocar('coger'),
    alPasar: () => this.sonido.tocar('hueco'),
    alSoltar: (uno, otro) => {
      this.sonido.tocar('soltar');
      if (otro) this.mover.emit({ uno, otro });
    },
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.arrastre.cancelar());
    effect(() => {
      this.mes();
      untracked(() => {
        if (this.pendiente) this.enfocar(this.pendiente);
      });
    });
  }

  /** Va al mes anterior o al siguiente. */
  protected ir(sentido: 1 | -1): void {
    this.pasar.emit(this.vecino(sentido));
  }

  private vecino(sentido: 1 | -1): string {
    const dias = diasDelMes(this.mes().primero);
    return primeroDe(masDias(sentido === 1 ? dias[dias.length - 1] : dias[0], sentido));
  }

  protected coger(suceso: PointerEvent, dia: string): void {
    // Con Mayús se eligen varios días: no se arrastra nada.
    if (this.arrastrable() && !suceso.shiftKey) this.arrastre.preparar(suceso, dia);
  }

  protected elegir(suceso: MouseEvent, dia: string): void {
    this.visitado.set(dia);
    // El navegador da por pulsado el día en el que se suelta lo arrastrado.
    if (this.arrastre.acabaDeSoltar()) return;
    this.pulsar.emit({ dia, mayus: suceso.shiftKey, origen: suceso.target as Element });
  }

  /** Pasar el ratón por los días suena, más agudo cuanto más avanza la semana. */
  protected sonar({ pointerType }: PointerEvent, { dia, desactivada }: Casilla): void {
    if (pointerType !== 'mouse' || desactivada || this.arrastre.enMarcha()) return;
    this.sonido.tocar('dia', this.columna(dia) - 1);
  }

  /** Las flechas pasan de un día a otro, también de otro mes. Con Ctrl, se llevan el día. */
  protected atenderTecla(suceso: KeyboardEvent, dia: string): void {
    const pasos = FLECHAS[suceso.key];
    if (!pasos) return;
    suceso.preventDefault();
    const destino = masDias(dia, pasos);
    if (suceso.ctrlKey && this.arrastrable()) {
      this.sonido.tocar('soltar');
      this.mover.emit({ uno: dia, otro: destino });
    }
    this.enfocar(destino);
  }

  /** Lleva el foco a un día. Si es de otro mes, lo pide y espera a que llegue. */
  enfocar(dia: string): void {
    this.visitado.set(dia);
    if (primeroDe(dia) !== this.mes().primero) {
      this.pendiente = dia;
      this.pasar.emit(primeroDe(dia));
      return;
    }
    this.pendiente = null;
    const buscar = () => this.elemento.querySelector<HTMLElement>(`[data-dia="${dia}"]`);
    // Si ya está pintado no se espera: así el foco no se queda atrás al ir deprisa.
    const casilla = buscar();
    if (casilla) casilla.focus();
    else afterNextRender(() => buscar()?.focus(), { injector: this.inyector });
  }

  /** En qué columna va un día: 1 si es lunes. */
  protected columna(dia: string): number {
    return ((new Date(Date.parse(dia)).getUTCDay() + 6) % 7) + 1;
  }
}
