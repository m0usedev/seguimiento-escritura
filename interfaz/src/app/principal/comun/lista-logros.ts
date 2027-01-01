import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideFlag,
  lucideFlame,
  lucideStar,
  lucideTarget,
  lucideTrendingUp,
  lucideTrophy,
  lucideUndo2,
} from '@ng-icons/lucide';
import { fechaYHora, hora } from '../../formato';
import { cuanto, deQuien } from '../../logros/frases-logro';
import { DIBUJOS, Dibujo, Logro, encendido } from '../../logros/tipos';
import { NucleoService } from '../../nucleo.service';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { DatosService, DeLogros } from '../datos.service';

const textos = TEXTOS.logros;

const ICONOS: Record<Dibujo, string> = {
  bandera: 'lucideFlag',
  marca: 'lucideCheck',
  estrella: 'lucideStar',
  llama: 'lucideFlame',
  diana: 'lucideTarget',
  subida: 'lucideTrendingUp',
  trofeo: 'lucideTrophy',
  vuelta: 'lucideUndo2',
};

/** Los logros de una sesión, de un objetivo o de un día. Si no hay ninguno, no ocupa nada. */
@Component({
  selector: 'app-lista-logros',
  imports: [NgIcon],
  viewProviders: [
    provideIcons({
      lucideCheck,
      lucideFlag,
      lucideFlame,
      lucideStar,
      lucideTarget,
      lucideTrendingUp,
      lucideTrophy,
      lucideUndo2,
    }),
  ],
  template: `
    @if (filas().length) {
      <h3 class="rotulo">{{ textos.titulo }}</h3>
      <!-- Con muchos se desplaza: el tabulador permite hacerlo sin ratón -->
      <ul tabindex="0" [attr.aria-label]="textos.titulo">
        @for (fila of filas(); track $index) {
          <li>
            <ng-icon [name]="fila.icono" />
            <span class="que" [class.ofuscado]="fila.tapado" [attr.aria-hidden]="fila.tapado">
              {{ fila.que }}
            </span>
            <span class="ayuda">{{ fila.cuando }}</span>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      flex-basis: 100%;
      width: 100%;
    }
    :host:not(:has(ul)) {
      display: none;
    }
    ul {
      max-height: 200px;
      margin-bottom: 12px;
      overflow-y: auto;
      font-variant-numeric: tabular-nums;
    }
    li {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 24px;
    }
    ng-icon {
      flex: none;
      color: var(--prize);
    }
    .que {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class ListaLogros {
  private readonly datos = inject(DatosService);
  private readonly sesion = inject(NucleoService).sesion;
  private readonly preferencias = inject(PreferenciasService).actuales;

  /** De qué son. */
  readonly tipo = input.required<DeLogros['tipo']>();
  readonly de = input.required<number | string>();
  /** Algo que cambia cuando puede haber nuevos, para volver a leerlos. */
  readonly version = input<unknown>();

  /** Solo los de los grupos encendidos en los ajustes, o solo los de los apagados. */
  readonly solo = input<'encendidos' | 'apagados'>();

  protected readonly textos = textos;
  private readonly logros = signal<Logro[]>([]);
  protected readonly filas = computed(() => {
    const { numero, ofuscada } = this.sesion();
    const solo = this.solo();
    const suyos = this.logros().filter(
      ({ tipo }) => !solo || encendido(tipo, this.preferencias()) === (solo === 'encendidos'),
    );
    return suyos.map((logro) => ({
      icono: ICONOS[DIBUJOS[logro.tipo]],
      que: this.decir(logro),
      cuando: this.tipo() === 'objetivo' ? fechaYHora(logro.momento) : hora(logro.momento),
      tapado: ofuscada && logro.sesion === numero,
    }));
  });

  constructor() {
    effect((alLimpiar) => {
      const de = { tipo: this.tipo(), id: this.de() } as DeLogros;
      this.version();
      // Si se pide otra cosa antes de que llegue, la respuesta vieja ya no vale.
      let vale = true;
      alLimpiar(() => (vale = false));
      this.datos.logros(de).then(
        (logros) => vale && this.logros.set(logros),
        // Es un añadido: si falla, lo demás de la pantalla se ve igual.
        (error: unknown) => console.error(error),
      );
    });
  }

  /** «Hito: 500 palabras» y de qué es, si no es lo que ya se está viendo. */
  private decir(logro: Logro): string {
    const que = `${textos.enLista[logro.tipo]}: ${cuanto(logro)}`;
    const nombre = logro.objetivo || this.tipo() === 'dia' ? deQuien(logro) : null;
    return nombre && this.tipo() !== 'objetivo' ? `${que} · ${nombre}` : que;
  }
}
