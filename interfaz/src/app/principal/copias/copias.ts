import { Component, OnInit, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { fechaCorta } from '../../formato';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Cargando } from '../comun/cargando';
import { Fallo } from '../comun/fallo';
import { DatosService, VistaCopias } from '../datos.service';

/** Dónde se guardan las copias de seguridad y cuándo se hizo la última. */
@Component({
  selector: 'app-copias',
  imports: [Cargando, Fallo, HlmButtonImports],
  templateUrl: './copias.html',
  styleUrl: './copias.css',
})
export class Copias implements OnInit {
  private readonly datos = inject(DatosService);

  protected readonly textos = TEXTOS.copias;
  protected readonly fechaCorta = fechaCorta;
  protected readonly peticion = new Peticion();
  protected readonly copias = signal<VistaCopias | null>(null);

  ngOnInit(): void {
    this.cambiar(() => Promise.resolve());
  }

  protected copiar(): void {
    this.cambiar(() => this.datos.copiarAhora());
  }

  /** Pide una carpeta. Si se cancela, no cambia nada. */
  protected cambiarCarpeta(actual: string): void {
    this.cambiar(async () => {
      const carpeta = await this.datos.elegirCarpeta(actual);
      if (carpeta !== null) await this.datos.cambiarCarpetaCopias(carpeta);
    });
  }

  /** Hace un cambio y vuelve a leer el estado de las copias. */
  private cambiar(accion: () => Promise<void>): void {
    void this.peticion.ejecutar(async () => {
      await accion();
      this.copias.set(await this.datos.copias());
    });
  }
}
