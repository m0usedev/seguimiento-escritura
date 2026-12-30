import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Aviso } from '../comun/aviso';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { Cuadro, DatosService, LugarWidget as Lugar, Monitor } from '../datos.service';

/** Los cuadros de cada monitor, por filas. */
const CUADROS = [
  'arriba_izquierda',
  'arriba',
  'arriba_derecha',
  'izquierda',
  'centro',
  'derecha',
  'abajo_izquierda',
  'abajo',
  'abajo_derecha',
] as const satisfies readonly Cuadro[];

/** Lo que mide como poco un cuadro del dibujo, con sus bordes, para poder pulsarlo. */
const LADO_MINIMO = 36;

/** Dónde aparece un widget: en qué cuadro de qué monitor. */
@Component({
  selector: 'app-lugar-widget',
  imports: [Aviso, Cargando, Fallo],
  templateUrl: './lugar-widget.html',
  styleUrl: './lugar-widget.css',
})
export class LugarWidget {
  private readonly datos = inject(DatosService);

  /** El número del widget. */
  readonly widget = input.required<number>();

  protected readonly textos = TEXTOS.lugarWidget;
  protected readonly cuadros = CUADROS;
  protected readonly peticion = new Peticion();
  protected readonly lugar = signal<Lugar | null>(null);

  /** El monitor elegido no está conectado. */
  protected readonly falta = computed(() => {
    const lugar = this.lugar();
    return !!lugar?.monitor && !lugar.monitores.some((monitor) => monitor.id === lugar.monitor);
  });

  /** El monitor en el que aparece ahora: el elegido o, si no está, el principal. */
  private readonly destino = computed(() => {
    const monitores = this.lugar()?.monitores ?? [];
    return (
      monitores.find((monitor) => monitor.id === this.lugar()?.monitor) ??
      monitores.find((monitor) => monitor.principal)
    );
  });

  /** El rectángulo que ocupan todos los monitores juntos, y lo que mide como poco el dibujo. */
  protected readonly caja = computed(() => {
    const monitores = this.lugar()?.monitores ?? [];
    const x = Math.min(...monitores.map((monitor) => monitor.x));
    const y = Math.min(...monitores.map((monitor) => monitor.y));
    const ancho = Math.max(...monitores.map((monitor) => monitor.x + monitor.ancho)) - x;
    const alto = Math.max(...monitores.map((monitor) => monitor.y + monitor.alto)) - y;
    const menor = Math.min(...monitores.flatMap((monitor) => [monitor.ancho, monitor.alto]));
    return { x, y, ancho, alto, minimo: Math.ceil((LADO_MINIMO * 3 * ancho) / menor) };
  });

  constructor() {
    effect(() => {
      this.widget();
      void this.leer();
    });
    // Al conectar o quitar un monitor, el dibujo cambia.
    const escucha = this.datos.alCambiarMonitores(() => void this.leer());
    inject(DestroyRef).onDestroy(() => void escucha.then((dejar) => dejar()));
  }

  protected elegido(monitor: Monitor, cuadro: Cuadro): boolean {
    return this.lugar()?.cuadro === cuadro && this.destino()?.id === monitor.id;
  }

  /** El nombre de un cuadro para el lector de pantalla: «Monitor 2, abajo a la derecha». */
  protected nombre(numero: number, cuadro: (typeof CUADROS)[number]): string {
    return `${this.textos.monitor} ${numero}, ${this.textos.cuadros[cuadro]}`;
  }

  protected elegir(cuadro: Cuadro, monitor: string | null): void {
    void this.peticion.ejecutar(async () => {
      await this.datos.elegirLugarWidget(this.widget(), cuadro, monitor);
      this.lugar.set(await this.datos.lugarWidget(this.widget()));
    });
  }

  private leer(): Promise<boolean> {
    const widget = this.widget();
    return this.peticion.ejecutar(async () => {
      const lugar = await this.datos.lugarWidget(widget);
      // Si entre medias se ha elegido otro, manda el nuevo.
      if (widget === this.widget()) this.lugar.set(lugar);
    });
  }
}
