import { Component } from '@angular/core';
import { TEXTOS } from '../../textos';
import { Aplicaciones } from '../aplicaciones/aplicaciones';
import { Copias } from '../copias/copias';
import { Aspecto } from './aspecto';
import { DiasPapelera } from './dias-papelera';
import { HitosYMetas } from './hitos-y-metas';
import { SonidoYMovimiento } from './sonido-y-movimiento';

/** Los ajustes: aplicaciones, aspecto, hitos y metas, sonido y movimiento, papelera y copias. */
@Component({
  selector: 'app-ajustes',
  imports: [Aplicaciones, Aspecto, Copias, DiasPapelera, HitosYMetas, SonidoYMovimiento],
  template: `
    <div class="cabecera">
      <h1 class="titulo">{{ textos.ajustes }}</h1>
    </div>
    <div class="por-piezas grid gap-8">
      <app-aplicaciones />
      <app-aspecto />
      <app-hitos-y-metas />
      <app-sonido-y-movimiento ventana="principal" />
      <app-sonido-y-movimiento ventana="widget" />
      <app-dias-papelera />
      <app-copias />
    </div>
  `,
})
export class Ajustes {
  protected readonly textos = TEXTOS.principal;
}
