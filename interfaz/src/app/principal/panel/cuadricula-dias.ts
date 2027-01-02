import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { conMillares, diaDeLaSemana, duracion, hoy, masDias } from '../../formato';
import { SonidoService } from '../../sonido.service';
import { TEXTOS } from '../../textos';
import { Casilla } from '../comun/mes';
import { pasosDe } from './tramos';

/** Un día con lo que hace falta para pintarlo. */
export interface DiaPintado extends Casilla {
  fondo: string;
  escritas: number;
  segundos: number;
  /** Si sus cifras no se pueden leer: es hoy y la sesión abierta está ofuscada. */
  tapado: boolean;
}

const NOMBRE_CORTO = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' });

/**
 * Los días de una semana, con sus cifras a la vista, o los de un año en columnas de semanas.
 * El mes no está aquí: se ve con `app-mes`, como en el resto de la aplicación.
 */
@Component({
  selector: 'app-cuadricula-dias',
  templateUrl: './cuadricula-dias.html',
  styleUrl: './cuadricula-dias.css',
})
export class CuadriculaDias {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly sonido = inject(SonidoService);

  readonly dias = input.required<readonly DiaPintado[]>();
  readonly vista = input.required<'semana' | 'anio'>();
  /** Las flechas llevan a un día que no está a la vista. */
  readonly pasar = output<string>();

  protected readonly textos = TEXTOS.panel;
  protected readonly iniciales = TEXTOS.mes.dias;
  protected readonly conMillares = conMillares;
  protected readonly duracion = duracion;
  protected readonly hoy = computed(() => {
    this.dias();
    return hoy();
  });

  /** El día en el que se ha estado con el teclado. */
  private readonly visitado = signal<string | null>(null);
  /** Al que se entra con el tabulador. Los demás se alcanzan desde él con las flechas. */
  protected readonly entrada = computed(() => {
    const esta = (dia: string | null) => this.dias().find((uno) => uno.dia === dia)?.dia;
    return esta(this.visitado()) ?? esta(this.hoy()) ?? this.dias()[0]?.dia;
  });
  /** El día que tiene que recibir el foco cuando llegue su semana o su año. */
  private pendiente: string | null = null;

  /** Dónde va el nombre de cada mes: en la columna de su día 1. */
  protected readonly meses = computed(() => {
    const dias = this.dias();
    const antes = dias.length ? diaDeLaSemana(dias[0].dia) : 0;
    return dias
      .map(({ dia }, lugar) => ({ dia, columna: Math.floor((antes + lugar) / 7) + 1 }))
      .filter(({ dia }) => dia.endsWith('-01'))
      .map(({ dia, columna }) => ({ nombre: NOMBRE_CORTO.format(Date.parse(dia)), columna }));
  });

  constructor() {
    afterRenderEffect(() => {
      const dias = this.dias();
      if (this.pendiente && dias.some(({ dia }) => dia === this.pendiente)) {
        this.enfocar(this.pendiente);
      }
    });
    // Si el año no cabe, se abre por el día de hoy y no por enero.
    afterRenderEffect(() => {
      if (this.vista() !== 'anio') return;
      const caja = this.elemento.querySelector<HTMLElement>('.anio');
      const dia = this.casilla(hoy());
      if (caja && dia) caja.scrollLeft = dia.offsetLeft - caja.clientWidth / 2;
    });
  }

  protected columna(dia: string): number {
    return diaDeLaSemana(dia) + 1;
  }

  /** Pasar el ratón por los días suena, más agudo cuanto más avanza la semana. */
  protected sonar({ pointerType }: PointerEvent, dia: string): void {
    if (pointerType === 'mouse') this.sonido.tocar('dia', diaDeLaSemana(dia));
  }

  protected teclear(suceso: KeyboardEvent, dia: string): void {
    const pasos = pasosDe(this.vista(), suceso.key);
    if (!pasos) return;
    suceso.preventDefault();
    this.enfocar(masDias(dia, pasos));
  }

  private casilla(dia: string): HTMLElement | null {
    return this.elemento.querySelector<HTMLElement>(`[data-dia="${dia}"]`);
  }

  private enfocar(dia: string): void {
    this.visitado.set(dia);
    const casilla = this.casilla(dia);
    this.pendiente = casilla ? null : dia;
    if (casilla) casilla.focus();
    else this.pasar.emit(dia);
  }
}
