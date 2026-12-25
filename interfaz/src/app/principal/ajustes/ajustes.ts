import { Component } from '@angular/core';
import { TEXTOS } from '../../textos';
import { Aplicaciones } from '../aplicaciones/aplicaciones';
import { Copias } from '../copias/copias';
import { SonidoYMovimiento } from './sonido-y-movimiento';

/** Los ajustes: aplicaciones, sonido y movimiento, y copias. */
@Component({
  selector: 'app-ajustes',
  imports: [Aplicaciones, Copias, SonidoYMovimiento],
  template: `
    <div class="cabecera">
      <h1 class="titulo">{{ textos.ajustes }}</h1>
    </div>
    <div class="por-piezas grid gap-8">
      <app-aplicaciones />
      <app-sonido-y-movimiento />
      <app-copias />
    </div>
  `,
})
export class Ajustes {
  protected readonly textos = TEXTOS.principal;
}
