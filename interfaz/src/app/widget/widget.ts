import { Component, signal } from '@angular/core';
import { TEXTOS } from '../textos';

/** Widget del escritorio: muestra las palabras escritas en la sesión. */
@Component({
  selector: 'app-widget',
  templateUrl: './widget.html',
  styleUrl: './widget.css',
})
export class Widget {
  protected readonly textos = TEXTOS.widget;
  protected readonly palabras = signal(0);
}
