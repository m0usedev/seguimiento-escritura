import { Component } from '@angular/core';
import { Widget } from './widget/widget';

/** Componente raíz. En la fase 0 solo existe el widget. */
@Component({
  selector: 'app-root',
  imports: [Widget],
  template: '<app-widget />',
})
export class App {}
