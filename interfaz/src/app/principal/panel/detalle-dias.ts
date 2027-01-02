import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { conMillares, duracion, fechaYHora, hora, rellenar } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { DetalleDeSesion } from '../campos/detalle-sesion';
import { Fallo } from '../comun/fallo';
import { DatosService, DetalleSesion } from '../datos.service';
import { nombrarDias } from './frases-del-panel';
import { DetalleDeDias } from './tipos';

/** Cuántas sesiones se pintan de una vez: en un año puede haber cientos. */
const TANDA = 20;

/** Lo hecho en los días elegidos: los totales y cada una de sus sesiones. */
@Component({
  selector: 'app-detalle-dias',
  imports: [DetalleDeSesion, Fallo, HlmButtonImports],
  templateUrl: './detalle-dias.html',
  styleUrl: './detalle-dias.css',
})
export class DetalleDias {
  private readonly datos = inject(DatosService);

  readonly dias = input.required<readonly string[]>();
  readonly detalle = input.required<DetalleDeDias>();
  /** Si las cifras no se pueden leer todavía. */
  readonly ofuscado = input(false);
  readonly cerrar = output();

  protected readonly textos = TEXTOS.panel.detalle;
  protected readonly historial = TEXTOS.historial;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly duracion = duracion;
  protected readonly fechaYHora = fechaYHora;
  protected readonly hora = hora;
  protected readonly peticion = new Peticion();

  protected readonly titulo = computed(() => nombrarDias(this.dias()));
  protected readonly abierta = signal<{ id: number; detalle: DetalleSesion } | null>(null);
  /** Vuelve a la primera tanda al elegir otros días. */
  private readonly cuantas = linkedSignal({ source: this.dias, computation: () => TANDA });
  protected readonly visibles = computed(() => this.detalle().sesiones.slice(0, this.cuantas()));
  protected readonly quedan = computed(
    () => this.detalle().sesiones.length - this.visibles().length,
  );

  /** Los totales ya escritos. Los que casi siempre son cero solo salen si no lo son. */
  protected readonly cifras = computed(() => {
    const { total, interrupciones } = this.detalle();
    const { pausas, pausa_s, salidas, fuera_s } = interrupciones;
    const conTiempo = (veces: number, segundos: number) =>
      veces ? `${conMillares(veces)} · ${duracion(segundos)}` : '0';
    const todas: [string, string, boolean][] = [
      [this.textos.escritas, conMillares(total.escritas), true],
      [this.textos.avance, conMillares(total.avance), true],
      [this.textos.borradas, conMillares(total.borradas), true],
      [this.textos.modificadas, conMillares(total.modificadas), total.modificadas !== 0],
      [this.textos.pegadas, conMillares(total.pegadas), total.pegadas !== 0],
      [this.textos.trabajado, duracion(total.segundos), true],
      [this.textos.sesiones, conMillares(total.sesiones), true],
      [this.textos.pausas, conTiempo(pausas, pausa_s), true],
      [this.textos.salidas, conTiempo(salidas, fuera_s), true],
      [this.textos.metas, conMillares(total.metas), true],
    ];
    return todas.filter(([, , sale]) => sale).map(([nombre, valor]) => ({ nombre, valor }));
  });

  protected textoVerMas(): string {
    return rellenar(this.textos.verMas, { cuantas: Math.min(TANDA, this.quedan()) });
  }

  protected verMas(): void {
    this.cuantas.update((cuantas) => cuantas + TANDA);
  }

  protected alternar(id: number): void {
    if (this.abierta()?.id === id) {
      this.abierta.set(null);
      return;
    }
    void this.peticion.ejecutar(async () => {
      this.abierta.set({ id, detalle: await this.datos.detalle(id) });
    });
  }
}
