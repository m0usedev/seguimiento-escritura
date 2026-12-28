import { Component } from '@angular/core';
import { TEXTOS } from '../../textos';
import { Aplicaciones } from '../aplicaciones/aplicaciones';
import { Copias } from '../copias/copias';
import { Arranque } from './arranque';
import { Aspecto } from './aspecto';
import { DiasPapelera } from './dias-papelera';
import { HitosYMetas } from './hitos-y-metas';
import { LugarWidget } from './lugar-widget';
import { SonidoYMovimiento } from './sonido-y-movimiento';

/**
 * Los ajustes: aplicaciones, aspecto, widget, hitos y metas, sonido y movimiento, arranque,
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
    LugarWidget,
    SonidoYMovimiento,
  ],
  template: `
    <div class="cabecera">
      <h1 class="titulo">{{ textos.ajustes }}</h1>
    </div>
    <div class="por-piezas grid gap-8">
      <app-aplicaciones />
      <app-aspecto />
      <app-lugar-widget />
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
