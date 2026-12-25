import { Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { conMillares } from '../formato';
import { marcadorDe } from '../marcador';
import { bote, papelitos } from '../movimiento/animar';
import { Cifra } from '../movimiento/cifra';
import { NucleoService, Recompensa } from '../nucleo.service';
import { Peticion } from '../peticion';
import { SonidoService } from '../sonido.service';
import { TEXTOS } from '../textos';

/** Lo que se pide al pulsar cada botón. */
type Orden = 'abrirPrincipal' | 'abrirResumen' | 'iniciar' | 'pausar' | 'seguir';

/** Widget del escritorio: proyecto, tiempo, avance, metas y los botones de la sesión. */
@Component({
  selector: 'app-widget',
  imports: [Cifra],
  templateUrl: './widget.html',
  styleUrl: './widget.css',
})
export class Widget implements OnInit {
  private readonly nucleo = inject(NucleoService);
  private readonly sonido = inject(SonidoService);
  /** La cifra del avance, que es la que bota. */
  private readonly avance = viewChild<ElementRef<HTMLElement>>('avance');

  protected readonly textos = TEXTOS.widget;
  protected readonly comun = TEXTOS.comun;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly conMillares = conMillares;
  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly peticion = new Peticion();
  /** Si la chincheta está puesta. */
  protected readonly fijado = signal(false);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => {
      await this.nucleo.conectar();
      await this.nucleo.alPremiar((recompensa) => this.celebrar(recompensa));
      this.fijado.set(await this.nucleo.fijado());
    });
  }

  /**
   * Celebra un hito o una meta. Solo lo hace esta ventana: si la principal está abierta,
   * no suena dos veces.
   */
  private celebrar({ tipo, hito, en_silencio }: Recompensa): void {
    if (!en_silencio) this.sonido.tocar(tipo === 'meta' ? 'premio' : 'hito', hito);
    const cifra = this.avance()?.nativeElement;
    if (!cifra) return;
    void bote(cifra, tipo === 'meta' ? 1.2 : 1.12);
    if (tipo === 'meta') papelitos(cifra);
  }

  protected pedir(orden: Orden): void {
    void this.peticion.ejecutar(() => this.nucleo[orden]());
  }

  protected cambiarFijado(): void {
    const fijado = !this.fijado();
    void this.peticion.ejecutar(async () => {
      await this.nucleo.fijar(fijado);
      this.fijado.set(fijado);
    });
  }

  protected pasarPlantilla(adelante: boolean): void {
    void this.peticion.ejecutar(() => this.nucleo.pasarPlantilla(adelante));
  }
}
