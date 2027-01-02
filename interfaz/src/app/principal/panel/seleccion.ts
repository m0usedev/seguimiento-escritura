import { signal } from '@angular/core';
import { diasEntreLosDos } from './tramos';

/** Lo que se espera sin elegir otro día antes de pedir nada: al arrastrar cambian muchos. */
export const ANTES_DE_PEDIR = 120;

/** Los días elegidos, los mismos en todos los calendarios del panel. */
export class Seleccion {
  private readonly elegidos = signal<readonly string[]>([]);
  /** En orden y sin repetir. */
  readonly dias = this.elegidos.asReadonly();

  /** Desde dónde se cuenta al arrastrar o con Mayús. */
  private ancla: string | null = null;
  /** Lo que ya estaba elegido y se conserva al arrastrar con Ctrl. */
  private antes: readonly string[] = [];

  /** Un clic: solo ese día o, si ya era el único, ninguno. Con Ctrl, se añade o se quita. */
  pulsar(dia: string, sumar: boolean): void {
    const dias = this.elegidos();
    this.ancla = dia;
    if (sumar) {
      this.poner(dias.includes(dia) ? dias.filter((otro) => otro !== dia) : [...dias, dia]);
    } else {
      this.poner(dias.length === 1 && dias[0] === dia ? [] : [dia]);
    }
  }

  /** Empieza a arrastrar desde un día. Todavía no cambia nada: puede quedarse en un clic. */
  empezar(dia: string, sumar: boolean): void {
    this.antes = sumar ? this.elegidos() : [];
    this.ancla = dia;
  }

  /** Lleva el rango hasta ese día. */
  arrastrar(dia: string): void {
    this.poner([...this.antes, ...diasEntreLosDos(this.ancla ?? dia, dia)]);
  }

  /** Con Mayús: del último día pulsado a ese. `desde` es de dónde salir si no hay ninguno. */
  extender(dia: string, desde = dia): void {
    if (!this.elegidos().length) this.ancla = desde;
    this.ancla ??= desde;
    this.poner(diasEntreLosDos(this.ancla, dia));
  }

  quitar(): void {
    this.ancla = null;
    this.poner([]);
  }

  private poner(dias: readonly string[]): void {
    this.elegidos.set([...new Set(dias)].sort());
  }
}
