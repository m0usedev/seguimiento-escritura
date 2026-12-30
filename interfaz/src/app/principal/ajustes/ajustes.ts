import { Component } from '@angular/core';
import { TEXTOS } from '../../textos';
import { Aplicaciones } from '../aplicaciones/aplicaciones';
import { Copias } from '../copias/copias';
import { Arranque } from './arranque';
import { Aspecto } from './aspecto';
import { DiasPapelera } from './dias-papelera';
import { HitosYMetas } from './hitos-y-metas';
import { SonidoYMovimiento } from './sonido-y-movimiento';
import { Widgets } from './widgets';

/**
 * Los ajustes: aplicaciones, aspecto, widgets, hitos y metas, sonido y movimiento, arranque,
 * papelera y copias.
 */
@Component({
  selector: 'app-ajustes',
  imports: [
    Aplicaciones,
    Arranque,
    Aspecto,
    Copias,
    DiasPapelera,
    HitosYMetas,
    SonidoYMovimiento,
    Widgets,
  ],
  template: `
    <div class="cabecera">
      <h1 class="titulo">{{ textos.ajustes }}</h1>
    </div>
    <div class="por-piezas grid gap-8">
      <app-aplicaciones />
      <app-aspecto />
      <app-widgets />
      <app-hitos-y-metas />
      <app-sonido-y-movimiento ventana="principal" />
      <app-sonido-y-movimiento ventana="widget" />
      <app-arranque />
      <app-dias-papelera />
      <app-copias />
    </div>
  `,
})
export class Ajustes {
  protected readonly textos = TEXTOS.principal;
}
