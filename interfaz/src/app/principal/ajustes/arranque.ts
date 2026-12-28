import { Component, OnInit, inject, signal } from '@angular/core';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { DatosService } from '../datos.service';

/** Si la aplicación se abre al encender el equipo. Lo guarda Windows, no la aplicación. */
@Component({
  selector: 'app-arranque',
  imports: [Fallo],
  template: `
    <h2 class="subtitulo mb-2">{{ textos.titulo }}</h2>
    <app-fallo [texto]="peticion.fallo()" />
    <div class="tarjeta">
      <label class="ajuste">
        <span>
          {{ textos.conWindows }}
          <span class="ayuda block">{{ textos.ayuda }}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="interruptor"
          name="arranque"
          [disabled]="arranca() === null"
          [checked]="arranca()"
          (change)="cambiar($event)"
        />
      </label>
    </div>
  `,
  styles: `
    .tarjeta {
      padding-block: 8px;
    }
  `,
})
export class Arranque implements OnInit {
  private readonly datos = inject(DatosService);

  protected readonly textos = TEXTOS.arranque;
  protected readonly peticion = new Peticion();
  /** Vacío hasta que se sabe. */
  protected readonly arranca = signal<boolean | null>(null);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => this.arranca.set(await this.datos.arrancaConWindows()));
  }

  protected cambiar(suceso: Event): void {
    const arrancar = (suceso.target as HTMLInputElement).checked;
    void this.peticion.ejecutar(async () => {
      await this.datos.cambiarArranque(arrancar);
      this.arranca.set(await this.datos.arrancaConWindows());
    });
  }
}
