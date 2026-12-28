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
import { Casilla, Mes, MesEnCuadricula, primeroDe } from '../comun/mes';
import { Campo, DatosService } from '../datos.service';
import { Compartidas } from './compartidas';
import { Unidad, arriba, cantidad, cifraCorta, queToca, sinReparto } from './frases';
import { MarcadorLibres } from './marcador-libres';
import { DiaDeObjetivo, Objetivo } from './tipos';

/** Un mes de un objetivo: lo hecho cada día y los días libres, que se marcan pulsando. */
@Component({
  selector: 'app-calendario-objetivo',
  imports: [Cargando, Compartidas, Fallo, HlmInputImports, MesEnCuadricula, NgIcon],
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
  templateUrl: './calendario-objetivo.html',
  styleUrl: './calendarios.css',
})
export class CalendarioObjetivo {
  private readonly datos = inject(DatosService);

  readonly objetivo = input.required<Objetivo>();
  readonly unidad = input.required<Unidad>();
  readonly campos = input.required<readonly Campo[]>();
  /** Si no se tiene que ver lo hecho hoy. */
  readonly ofuscado = input(false);
  /** Ha cambiado un día libre o lo que cuenta: el plan es otro. */
  readonly cambio = output();

  protected readonly textos = TEXTOS.objetivos.libres;
  protected readonly peticion = new Peticion();
  private readonly dias = signal<{ primero: string; dias: DiaDeObjetivo[] } | null>(null);
  /** El primer día del mes que se ha pedido, que puede estar todavía por llegar. */
  private pedido = primeroDe(hoy());
  /** Si lo que se marca es para todos los objetivos. */
  protected readonly paraTodos = signal(false);
  private readonly hoy = hoy();
  private readonly marcador = new MarcadorLibres();

  private readonly limite = computed(
    () => this.objetivo().plazos.find(({ tipo }) => tipo === 'fecha')?.valor,
  );

  /** El mes como lo pide la cuadrícula, con el dato de cada día para lo que va dentro. */
  protected readonly mes = computed<Mes<Casilla & { dato: DiaDeObjetivo }> | null>(() => {
    const mes = this.dias();
    if (!mes) return null;
    const casillas = mes.dias.map((dato) => ({
      dia: dato.dia,
      dato,
      nombre: this.describir(dato),
      sonido: dato.libre ? 'desmarcar' : 'marcar',
      pulsada: !!dato.libre,
      clases: this.clases(dato),
    }));
    return { primero: mes.primero, casillas };
  });

  protected readonly sinReparto = computed(() => sinReparto(this.objetivo()));

  constructor() {
    // Al abrirse, y otra vez cuando el objetivo cambia porque se está escribiendo.
    effect(() => {
      this.objetivo();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  protected pasar(primero: string): void {
    this.pedido = primero;
    void this.peticion.ejecutar(() => this.cargar());
  }

  protected marcar(dia: string, hastaAqui: boolean): void {
    const libre = this.dias()?.dias.find((uno) => uno.dia === dia)?.libre ?? null;
    const para = this.paraTodos() ? null : this.objetivo().id;
    const cambio = this.marcador.pulsar(dia, libre, para, hastaAqui);
    this.cambiar(() =>
      this.datos.marcarLibres(cambio.objetivo, cambio.desde, cambio.hasta, cambio.libre),
    );
  }

  protected mover(uno: string, otro: string): void {
    const para = this.paraTodos() ? null : this.objetivo().id;
    this.cambiar(() => this.datos.moverDia(para, uno, otro));
  }

  /** Cambia algo. El objetivo llega cambiado desde fuera, y eso vuelve a leer el mes. */
  private cambiar(accion: () => Promise<void>): void {
    void this.peticion.ejecutar(async () => {
      await accion();
      this.cambio.emit();
    });
  }

  protected esLimite({ dia }: DiaDeObjetivo): boolean {
    return dia === this.limite();
  }

  protected cifra({ hecho }: DiaDeObjetivo): string {
    return Math.floor(hecho) ? cifraCorta(hecho, this.objetivo().medida) : '';
  }

  protected cuanto({ previsto }: DiaDeObjetivo): string {
    return previsto === null ? '' : cifraCorta(arriba(previsto), this.objetivo().medida);
  }

  private clases({ libre, de_escritura, previsto }: DiaDeObjetivo): string {
    if (libre) return 'libre';
    if (previsto !== null) return 'toca';
    return de_escritura ? '' : 'no-toca';
  }

  /** Todo lo que se sabe de un día, para quien no ve los iconos. */
  private describir(dia: DiaDeObjetivo): string {
    const partes = [fechaCorta(dia.dia)];
    if (Math.floor(dia.hecho) && !this.tapado(dia)) {
      partes.push(cantidad(Math.floor(dia.hecho), this.unidad()));
    }
    if (dia.previsto !== null) partes.push(queToca(dia.previsto, this.unidad()));
    if (dia.cumplido) partes.push(this.textos.cumplido);
    if (dia.libre) partes.push(this.textos[dia.libre === 'todos' ? 'libreTodos' : 'libreEste']);
    if (!dia.de_escritura) partes.push(this.textos.noToca);
    if (dia.extra) partes.push(this.textos.extra);
    if (this.esLimite(dia)) partes.push(this.textos.limite);
    return partes.join('. ');
  }

  protected tapado({ dia }: DiaDeObjetivo): boolean {
    return this.ofuscado() && dia === this.hoy;
  }

  private async cargar(): Promise<void> {
    const primero = this.pedido;
    const dias = await this.datos.calendarioObjetivo(this.objetivo().id, primero);
    // Si mientras tanto se ha pasado a otro mes, este ya no hace falta.
    if (primero === this.pedido) this.dias.set({ primero, dias });
  }
}
