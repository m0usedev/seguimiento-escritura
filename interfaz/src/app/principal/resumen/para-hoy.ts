import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { enElResumen } from '../../objetivos/frases';
import { Objetivo } from '../../objetivos/tipos';
import { Peticion } from '../../peticion';
import { Fallo } from '../comun/fallo';
import { DatosService } from '../datos.service';

/** Lo que falta hoy en cada objetivo en el que cuenta una sesión. Sin cuota, no dice nada. */
@Component({
  selector: 'app-para-hoy',
  imports: [Fallo],
  template: `
    <app-fallo [texto]="peticion.fallo()" />
    @if (lineas().length) {
      <ul class="tarjeta">
        @for (linea of lineas(); track linea.id) {
          <li>{{ linea.texto }}</li>
        }
      </ul>
    }
  `,
})
export class ParaHoy {
  private readonly datos = inject(DatosService);

  /** El número de la sesión. */
  readonly sesion = input.required<number>();

  protected readonly peticion = new Peticion();
  private readonly objetivos = signal<Objetivo[]>([]);

  protected readonly lineas = computed(() =>
    this.objetivos().flatMap((objetivo) => {
      const { id, medida, nombre_campo } = objetivo;
      const texto = enElResumen(objetivo, { medida, campo: nombre_campo ?? undefined });
      return texto ? [{ id, texto }] : [];
    }),
  );

  constructor() {
    effect(() => {
      const sesion = this.sesion();
      void this.peticion.ejecutar(async () =>
        this.objetivos.set(await this.datos.objetivosDeSesion(sesion)),
      );
    });
  }
}
