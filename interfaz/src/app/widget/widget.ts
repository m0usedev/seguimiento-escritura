import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { conMillares } from '../formato';
import { marcadorDe } from '../marcador';
import { celebrar } from '../movimiento/celebrar';
import { Cifra } from '../movimiento/cifra';
import { Edicion, NucleoService } from '../nucleo.service';
import { PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';
import { Marco } from './marco';

/** Lo que se pide al pulsar cada botón. */
type Orden = 'abrirInicio' | 'abrirPrincipal' | 'abrirResumen' | 'iniciar' | 'pausar' | 'seguir';

/** Widget del escritorio: proyecto, tiempo, avance, metas y los botones de la sesión. */
@Component({
  selector: 'app-widget',
  imports: [Cifra],
  templateUrl: './widget.html',
  styleUrls: ['./marco.css', './widget.css'],
  hostDirectives: [Marco],
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly inyector = inject(Injector);
  private readonly sonido = inject(SonidoService);
  private readonly preferencias = inject(PreferenciasService);
  /** La cifra del avance, que es la que bota. */
  private readonly avance = viewChild<ElementRef<HTMLElement>>('avance');

  protected readonly marco = inject(Marco);
  protected readonly peticion = this.marco.peticion;
  protected readonly textos = TEXTOS.widget;
  protected readonly comun = TEXTOS.comun;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly conMillares = conMillares;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  /** Si están callados todos los sonidos, también los de la aplicación. */
  protected readonly silencio = computed(() => this.preferencias.actuales().silencio);

  /** La sesión se ha parado sola al cumplir la meta: hay que decidir si seguir. */
  protected readonly cumplida = computed(() => this.sesion().cumplida);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      await this.marco.aparecer(() => this.nucleo.conectar());
      await this.nucleo.alPremiar((recompensa) => {
        // Cuando ya se haya pintado la cifra nueva, que es la que bota.
        const cifra = () => this.avance()?.nativeElement;
        afterNextRender(() => celebrar(recompensa, cifra(), this.sonido), {
          injector: this.inyector,
        });
      });
    });
  }

  protected pedir(orden: Orden): void {
    void this.peticion.ejecutar(() => this.nucleo[orden]());
  }

  protected alternarSilencio(): void {
    void this.peticion.ejecutar(() => this.preferencias.cambiar({ silencio: !this.silencio() }));
  }

  protected ofuscar(): void {
    void this.peticion.ejecutar(() => this.nucleo.ofuscar(!this.sesion().ofuscada));
  }

  protected elegirProyecto(suceso: Event): void {
    const id = Number((suceso.target as HTMLSelectElement).value);
    void this.peticion.ejecutar(() => this.nucleo.elegirProyecto(id));
  }

  protected editar(tipo: Edicion['tipo'], id: number): void {
    void this.peticion.ejecutar(() => this.nucleo.editar({ tipo, id }));
  }

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.nucleo.elegirPlantilla(valor ? Number(valor) : null));
  }
}
