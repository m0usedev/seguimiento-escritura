import { Component } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideClock } from '@ng-icons/lucide';

/** Algo que conviene saber antes de seguir, como que hay una sesión sin finalizar. */
@Component({
  selector: 'app-aviso',
  imports: [NgIcon],
  viewProviders: [provideIcons({ lucideClock })],
  template: `
    <p>
      <ng-icon name="lucideClock" />
      <span><ng-content /></span>
    </p>
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
    }
    p {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 12px 16px;
      border-radius: var(--radius);
      background: var(--card);
      box-shadow: inset 0 0 0 1px var(--warning);
    }
    ng-icon {
      flex: none;
      margin-top: 2px;
      color: var(--warning);
      font-size: 16px;
    }
  `,
})
export class Aviso {}
