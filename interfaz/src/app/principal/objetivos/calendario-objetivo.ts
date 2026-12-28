import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideChevronLeft,
  lucideChevronRight,
  lucideCoffee,
  lucideFlag,
  lucideUmbrella,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { fechaCorta, hoy, masDias } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService } from '../datos.service';
import { Compartidas } from './compartidas';
import { Unidad, cantidad, cifraCorta } from './frases';
import { DiaDeObjetivo, Objetivo } from './tipos';

/** El mes que se ve. `sentido` dice hacia dónde se ha ido para llegar: 1 o -1. */
interface Mes {
  primero: string;
  dias: DiaDeObjetivo[];
  sentido: number;
}

/** Lo último que se ha hecho al pulsar un día, que es lo que repite Mayús + clic. */
interface Marca {
  dia: string;
  libre: boolean;
  objetivo: number | null;
}

/** Cuántos días mueve cada flecha del teclado. */
const FLECHAS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const NOMBRE_DEL_MES = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Un mes de un objetivo: lo hecho cada día y los días libres, que se marcan pulsando. */
@Component({
  selector: 'app-calendario-objetivo',
  imports: [Cargando, Compartidas, Fallo, HlmButtonImports, HlmInputImports, NgIcon],
  viewProviders: [
    provideIcons({
      lucideCheck,
      lucideChevronLeft,
      lucideChevronRight,
      lucideCoffee,
      lucideFlag,
      lucideUmbrella,
    }),
  ],
  templateUrl: './calendario-objetivo.html',
  styleUrl: './calendario-objetivo.css',
})
export class CalendarioObjetivo {
  private readonly datos = inject(DatosService);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly objetivo = input.required<Objetivo>();
  readonly unidad = input.required<Unidad>();
  readonly campos = input.required<readonly Campo[]>();
  /** Si no se tiene que ver lo hecho hoy. */
  readonly ofuscado = input(false);
  /** Ha cambiado un día libre o lo que cuenta: el plan es otro. */
  readonly cambio = output();

  protected readonly textos = TEXTOS.objetivos.libres;
  protected readonly peticion = new Peticion();
  protected readonly mes = signal<Mes | null>(null);
  /** El primer día del mes que se ha pedido, que puede estar todavía por llegar. */
  private pedido = `${hoy().slice(0, 7)}-01`;
  /** Si lo que se marca es para todos los objetivos. */
  protected readonly paraTodos = signal(false);
  protected readonly hoy = hoy();
  private ultima: Marca | null = null;

  protected readonly titulo = computed(() =>
    NOMBRE_DEL_MES.format(Date.parse(this.mes()?.primero ?? this.hoy)),
  );
  private readonly limite = computed(
    () => this.objetivo().plazos.find(({ tipo }) => tipo === 'fecha')?.valor,
  );

  constructor() {
    // Al abrirse, y otra vez cuando el objetivo cambia porque se está escribiendo.
    effect(() => {
      this.objetivo();
      void this.peticion.ejecutar(() => this.cargar());
    });
  }

  /** Pasa al mes anterior o al siguiente. */
  protected pasar(sentido: 1 | -1): void {
    const mes = this.mes();
    if (!mes) return;
    const { dia } = sentido === 1 ? mes.dias[mes.dias.length - 1] : mes.dias[0];
    this.pedido = `${masDias(dia, sentido).slice(0, 7)}-01`;
    void this.peticion.ejecutar(() => this.cargar());
  }

  /**
   * Pulsar un día lo hace libre o, si ya lo era, deja de serlo donde lo fuera. Con Mayús se
   * hace lo mismo que en el último pulsado, con todos los que hay entre los dos.
   */
  protected marcar({ dia, libre }: DiaDeObjetivo, hastaAqui: boolean): void {
    const { id } = this.objetivo();
    let desde = dia;
    if (hastaAqui && this.ultima) {
      desde = this.ultima.dia;
      this.ultima = { ...this.ultima, dia };
    } else {
      const paraTodos = libre ? libre === 'todos' : this.paraTodos();
      this.ultima = { dia, libre: !libre, objetivo: paraTodos ? null : id };
    }
    const marca = this.ultima;
    const [primero, ultimo] = [desde, dia].sort();
    void this.peticion.ejecutar(async () => {
      await this.datos.marcarLibres(marca.objetivo, primero, ultimo, marca.libre);
      // El objetivo llega cambiado desde fuera, y eso vuelve a leer el mes.
      this.cambio.emit();
    });
  }

  /** Las flechas mueven el foco por los días, sin salir del mes. */
  protected mover(suceso: KeyboardEvent, dia: string): void {
    const pasos = FLECHAS[suceso.key];
    if (!pasos) return;
    suceso.preventDefault();
    const destino = `[data-dia="${masDias(dia, pasos)}"]`;
    this.elemento.querySelector<HTMLElement>(destino)?.focus();
  }

  protected esLimite({ dia }: DiaDeObjetivo): boolean {
    return dia === this.limite();
  }

  /** En qué columna va el primer día del mes: 1 si es lunes. */
  protected columna(primero: string): number {
    return ((new Date(Date.parse(primero)).getUTCDay() + 6) % 7) + 1;
  }

  protected cifra({ hecho }: DiaDeObjetivo): string {
    return Math.floor(hecho) ? cifraCorta(hecho, this.objetivo().medida) : '';
  }

  /** Todo lo que se sabe de un día, para quien no ve los iconos. */
  protected describir(dia: DiaDeObjetivo): string {
    const partes = [fechaCorta(dia.dia)];
    if (Math.floor(dia.hecho) && !this.tapado(dia)) {
      partes.push(cantidad(Math.floor(dia.hecho), this.unidad()));
    }
    if (dia.cumplido) partes.push(this.textos.cumplido);
    if (dia.libre) partes.push(this.textos[dia.libre === 'todos' ? 'libreTodos' : 'libreEste']);
    if (!dia.de_escritura) partes.push(this.textos.noToca);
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
    if (primero !== this.pedido) return;
    const antes = this.mes()?.primero ?? primero;
    this.mes.set({ primero, dias, sentido: primero < antes ? -1 : 1 });
  }
}
