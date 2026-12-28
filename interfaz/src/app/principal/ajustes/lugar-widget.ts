import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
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

/** Dónde aparece el widget, si se puede arrastrar y cuánto deja ver lo que tiene detrás. */
@Component({
  selector: 'app-lugar-widget',
  imports: [Aviso, Cargando, Fallo],
  templateUrl: './lugar-widget.html',
  styleUrl: './lugar-widget.css',
})
export class LugarWidget implements OnInit {
  private readonly datos = inject(DatosService);
  private readonly servicio = inject(PreferenciasService);
  private readonly destruccion = inject(DestroyRef);

  protected readonly textos = TEXTOS.lugarWidget;
  protected readonly cuadros = CUADROS;
  protected readonly preferencias = this.servicio.actuales;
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

  ngOnInit(): void {
    void this.leer();
    // Al conectar o quitar un monitor, el dibujo cambia.
    const escucha = this.datos.alCambiarMonitores(() => void this.leer());
    this.destruccion.onDestroy(() => void escucha.then((dejar) => dejar()));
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
      await this.datos.elegirLugarWidget(cuadro, monitor);
      this.lugar.set(await this.datos.lugarWidget());
    });
  }

  protected marcar(cual: 'bloquear_widget' | 'cambiar_opacidad_encima', suceso: Event): void {
    const { checked } = suceso.target as HTMLInputElement;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [cual]: checked }));
  }

  protected cambiarOpacidad(
    cual: 'opacidad_widget' | 'opacidad_widget_encima',
    suceso: Event,
  ): void {
    const { value } = suceso.target as HTMLInputElement;
    void this.peticion.ejecutar(() => this.servicio.cambiar({ [cual]: Number(value) }));
  }

  private leer(): Promise<boolean> {
    return this.peticion.ejecutar(async () => this.lugar.set(await this.datos.lugarWidget()));
  }
}
