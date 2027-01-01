import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { fechaCorta } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { Campo, DatosService } from '../datos.service';
import { cantidad, decir } from '../../objetivos/frases';
import { Compartida } from '../../objetivos/tipos';

const textos = TEXTOS.objetivos.compartidas;

/**
 * Las sesiones que empezaron un día y siguieron en el siguiente, para que cuenten también en
 * el segundo. Sale en el calendario de un objetivo y en el resumen de una sesión. Si no hay
 * ninguna, no enseña nada.
 */
@Component({
  selector: 'app-compartidas',
  imports: [Fallo],
  template: `
    @if (visibles().length) {
      <h3 class="subtitulo">{{ sesion() ? textos.tituloResumen : textos.titulo }}</h3>
      <p class="ayuda">{{ sesion() ? textos.ayudaResumen : textos.ayuda }}</p>
      @for (una of visibles(); track una.objetivo + '-' + una.sesion + '-' + una.dia) {
        <label class="casilla">
          <input
            type="checkbox"
            [checked]="una.marcada"
            [disabled]="peticion.ocupado()"
            (change)="marcar(una, casilla.checked)"
            #casilla
          />
          {{ describir(una) }}
        </label>
      }
    }
    <app-fallo [texto]="peticion.fallo()" />
  `,
  // Sin ninguna, no deja ni el hueco de la tarjeta en la que va.
  host: { '[hidden]': '!visibles().length && !peticion.fallo()' },
})
export class Compartidas {
  private readonly datos = inject(DatosService);

  /** Vacío: de todos los objetivos en marcha. */
  readonly objetivo = input<number | null>(null);
  /** Vacía: cualquier sesión. */
  readonly sesion = input<number | null>(null);
  /** Un día del mes que se está viendo. Vacío: de cualquiera. */
  readonly mes = input<string | null>(null);
  readonly campos = input.required<readonly Campo[]>();
  /** Se ha marcado o desmarcado una. */
  readonly cambio = output();

  protected readonly textos = textos;
  protected readonly peticion = new Peticion();
  private readonly todas = signal<Compartida[]>([]);
  protected readonly visibles = computed(() => {
    const mes = this.mes()?.slice(0, 7) ?? '';
    return this.todas().filter(({ empezo, dia }) => empezo.startsWith(mes) || dia.startsWith(mes));
  });

  constructor() {
    effect(() => {
      const [objetivo, sesion] = [this.objetivo(), this.sesion()];
      void this.peticion.ejecutar(() => this.cargar(objetivo, sesion));
    });
  }

  /** «Sesión del 24/12/2026: sumar 200 palabras al 25/12/2026». */
  protected describir(una: Compartida): string {
    const campo = this.campos().find(({ id }) => id === una.campo)?.nombre;
    return decir(this.sesion() ? textos.deObjetivo : textos.deSesion, {
      nombre: una.nombre,
      empezo: fechaCorta(una.empezo),
      cantidad: cantidad(Math.floor(una.cantidad), { medida: una.medida, campo }),
      cuando: decir(textos.cuando[una.periodo], { dia: fechaCorta(una.dia) }),
    });
  }

  protected async marcar(una: Compartida, cuenta: boolean): Promise<void> {
    const [objetivo, sesion] = [this.objetivo(), this.sesion()];
    const correcto = await this.peticion.ejecutar(async () => {
      await this.datos.marcarCompartida(una, cuenta);
      await this.cargar(objetivo, sesion);
    });
    if (correcto) this.cambio.emit();
  }

  private async cargar(objetivo: number | null, sesion: number | null): Promise<void> {
    const todas = await this.datos.compartidas(objetivo, sesion);
    // Una segunda parte sin nada que sumar no cambia ninguna cuenta.
    this.todas.set(todas.filter(({ cantidad }) => cantidad >= 1));
  }
}
