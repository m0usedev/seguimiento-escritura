import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendarDays } from '@ng-icons/lucide';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { diasDelMes, fechaCorta, hoy, primeroDe } from '../../formato';
import { TEXTOS } from '../../textos';
import { Casilla, Mes, MesEnCuadricula } from './mes';

/** Las teclas con las que Windows abriría su propio calendario. */
const abreElDeWindows = ({ key, altKey }: KeyboardEvent) =>
  key === 'F4' || key === ' ' || (altKey && key === 'ArrowDown');

/**
 * Un campo de fecha con nuestro calendario en lugar del de Windows. Por dentro es el `<input>`
 * de siempre: se puede escribir en él y el formulario lo lee con `FormData`.
 */
@Component({
  selector: 'app-campo-fecha',
  imports: [HlmInputImports, MesEnCuadricula, NgIcon],
  viewProviders: [provideIcons({ lucideCalendarDays })],
  template: `
    <input
      hlmInput
      required
      [id]="identificador()"
      [name]="nombre()"
      [type]="conHora() ? 'datetime-local' : 'date'"
      [step]="conHora() ? 1 : null"
      [attr.aria-label]="etiqueta()"
      [min]="minimo()"
      [max]="maximo()"
      [value]="valor()"
      (keydown)="atenderTecla($event)"
      #campo
    />
    <button
      type="button"
      data-sonido="abrir"
      [attr.aria-label]="textos.abrirCalendario"
      [title]="textos.abrirCalendario"
      (click)="abrir()"
      #boton
    >
      <ng-icon name="lucideCalendarDays" />
    </button>
    <div class="globo" popover="auto" #globo>
      @if (mes(); as mes) {
        <app-mes
          [compacto]="true"
          [mes]="mes"
          (pasar)="visible.set($event)"
          (pulsar)="elegir($event.dia)"
        />
      }
    </div>
  `,
  styles: `
    :host {
      position: relative;
      display: block;
    }
    input {
      padding-right: 40px;
    }
    /* El botón del calendario de Windows */
    input::-webkit-calendar-picker-indicator {
      display: none;
    }
    button {
      position: absolute;
      top: 2px;
      right: 2px;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--radius);
      color: var(--muted-foreground);
      font-size: 16px;
    }
    button:hover {
      color: var(--primary);
    }
    .globo {
      padding: 12px;
    }
  `,
})
export class CampoFecha {
  readonly nombre = input.required<string>();
  /** Para unirlo con un `<label for>`. */
  readonly identificador = input<string>();
  /** El nombre para el lector de pantalla, si no hay ningún `<label>`. */
  readonly etiqueta = input<string>();
  /** Si además lleva la hora, que se escribe. El calendario solo cambia el día. */
  readonly conHora = input(false);
  /** Con lo que sale relleno. */
  readonly valor = input<string | number>('');
  readonly minimo = input<string>();
  readonly maximo = input<string>();

  protected readonly textos = TEXTOS.comun;
  private readonly inyector = inject(Injector);
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');
  private readonly boton = viewChild.required<ElementRef<HTMLElement>>('boton');
  private readonly globo = viewChild.required<ElementRef<HTMLElement>>('globo');
  private readonly cuadricula = viewChild(MesEnCuadricula);

  /** El día que tiene el campo al abrir el calendario. */
  private readonly elegido = signal('');
  /** El mes que se ve. Vacío hasta que se abre por primera vez: así no ocupa nada. */
  protected readonly visible = signal<string | null>(null);

  protected readonly mes = computed<Mes | null>(() => {
    const primero = this.visible();
    if (!primero) return null;
    const [minimo, maximo] = [this.minimo()?.slice(0, 10), this.maximo()?.slice(0, 10)];
    const casillas = diasDelMes(primero).map<Casilla>((dia) => ({
      dia,
      nombre: fechaCorta(dia),
      sonido: 'elegir',
      clases: dia === this.elegido() ? 'elegida' : '',
      desactivada: (!!minimo && dia < minimo) || (!!maximo && dia > maximo),
    }));
    return { primero, casillas };
  });

  /** Cambia el valor desde fuera, como si se hubiera elegido. */
  poner(valor: string): void {
    this.campo().nativeElement.value = valor;
  }

  protected abrir(): void {
    const dia = this.campo().nativeElement.value.slice(0, 10) || hoy();
    this.elegido.set(dia);
    this.visible.set(primeroDe(dia));
    this.globo().nativeElement.showPopover({ source: this.boton().nativeElement });
    // La primera vez, el mes todavía no está pintado.
    afterNextRender(() => this.cuadricula()?.enfocar(dia), { injector: this.inyector });
  }

  protected atenderTecla(suceso: KeyboardEvent): void {
    if (!abreElDeWindows(suceso)) return;
    suceso.preventDefault();
    this.abrir();
  }

  protected elegir(dia: string): void {
    const campo = this.campo().nativeElement;
    // Con hora, se conserva la que hubiera: «2026-12-24» y «T09:05:00».
    campo.value = dia + (this.conHora() ? campo.value.slice(10) || 'T00:00' : '');
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    this.globo().nativeElement.hidePopover();
    campo.focus();
  }
}
