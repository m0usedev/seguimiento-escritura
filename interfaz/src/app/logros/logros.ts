import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { esperarAnimaciones } from '../movimiento/animar';
import { PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { contar } from './frases-logro';
import { LogrosService } from './logros.service';
import { DIBUJOS, Tarjeta } from './tipos';

/** Las que se ven a la vez. Las demás esperan a que quede un hueco. */
const MAXIMO = 3;
/** Lo que ocupa cada una con su separación, en píxeles. Coincide con `--paso` en `logros.css`. */
const PASO = 72;
const SEPARACION = 8;

/**
 * Las tarjetas de los logros, apiladas en una esquina de la pantalla. Cada una se va sola al
 * cabo de unos segundos, o al pulsarla. Con la última se cierra la ventana.
 */
@Component({
  selector: 'app-logros',
  templateUrl: './logros.html',
  styleUrl: './logros.css',
  host: {
    'aria-live': 'polite',
    '[class.izquierda]': "esquina().endsWith('izquierda')",
    '[class.arriba]': "esquina().startsWith('arriba')",
  },
})
export class Logros {
  private readonly logros = inject(LogrosService);
  private readonly preferencias = inject(PreferenciasService).actuales;
  private readonly sonido = inject(SonidoService);
  private readonly inyector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly textos = TEXTOS.logros;
  protected readonly esquina = computed(() => this.preferencias().esquina_logros);
  /** De la más antigua, que es la que está junto a la esquina, a la más nueva. */
  private readonly tarjetas = signal<Tarjeta[]>([]);
  protected readonly visibles = computed(() =>
    this.tarjetas().map((tarjeta) => ({
      ...tarjeta,
      ...contar(tarjeta, tarjeta.sin_cifras),
      dibujo: DIBUJOS[tarjeta.tipo],
    })),
  );

  private enEspera: Tarjeta[] = [];
  private cerrando = false;
  /** Lo que se le quita a cada una cuando le toca irse. */
  private readonly relojes = new Map<number, ReturnType<typeof setTimeout>>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.relojes.forEach((reloj) => clearTimeout(reloj)));
    const recoger = () => this.intentar(() => this.recoger());
    // Primero se escucha y después se pregunta, para no perder ninguno entre medias.
    this.intentar(async () => {
      await this.logros.alLlegar(recoger);
      await this.recoger();
    });
  }

  protected quitar(numero: number): void {
    clearTimeout(this.relojes.get(numero));
    this.relojes.delete(numero);
    this.tarjetas.update((todas) => todas.filter((una) => una.numero !== numero));
    this.colocar();
  }

  private async recoger(): Promise<void> {
    // Mientras se cierra no: si han llegado más, el núcleo no la cierra o abre otra.
    if (this.cerrando) return;
    this.enEspera.push(...(await this.logros.recoger()));
    this.colocar();
  }

  /** Enseña las que quepan y ajusta la ventana a las que haya. */
  private colocar(): void {
    const habia = this.tarjetas().length;
    const nuevas = this.enEspera.splice(0, MAXIMO - habia);
    if (nuevas.length) this.tarjetas.update((todas) => [...todas, ...nuevas]);
    for (const { numero, suena } of nuevas) {
      const segundos = this.preferencias().segundos_logro;
      this.relojes.set(
        numero,
        setTimeout(() => this.quitar(numero), segundos * 1000),
      );
      if (suena) this.sonido.tocar('hito', numero);
    }
    // Al crecer, la ventana tiene que estar lista antes que la tarjeta.
    if (nuevas.length) this.medir();
    afterNextRender(() => this.intentar(() => this.recortar()), { injector: this.inyector });
  }

  /** Cuando todo se ha quedado quieto, la ventana deja de ocupar lo que ya no usa. */
  private async recortar(): Promise<void> {
    await esperarAnimaciones(this.elemento);
    if (this.cerrando) return;
    if (this.tarjetas().length) return this.medir();
    this.cerrando = true;
    try {
      if (await this.logros.cerrar()) return;
    } catch (error) {
      console.error(error);
    }
    this.cerrando = false;
    await this.recoger();
  }

  private medir(): void {
    const alto = this.tarjetas().length * PASO - SEPARACION;
    this.intentar(() => this.logros.medir(alto));
  }

  /** Si algo falla, los logros siguen guardados: no se molesta a quien escribe. */
  private intentar(accion: () => Promise<void>): void {
    accion().catch((error: unknown) => console.error(error));
  }
}
