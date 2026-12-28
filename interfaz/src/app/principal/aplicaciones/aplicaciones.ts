import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { Recolocar } from '../../movimiento/recolocar';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { Aviso } from '../comun/aviso';
import { Cargando } from '../comun/cargando';
import { Confirmar } from '../comun/confirmar';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, Papel, ProgramaAbierto } from '../datos.service';

/** Elige en qué programas se escribe y cuáles son de apoyo. */
@Component({
  selector: 'app-aplicaciones',
  imports: [Aviso, Cargando, Confirmar, Fallo, HlmButtonImports, HlmInputImports, Recolocar],
  templateUrl: './aplicaciones.html',
  styleUrl: './aplicaciones.css',
})
export class Aplicaciones implements OnInit {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);

  protected readonly textos = TEXTOS.aplicaciones;
  protected readonly peticion = new Peticion();
  protected readonly haySesion = computed(() => this.nucleo.sesion().situacion !== 'ninguna');

  protected readonly elegidas = signal<Aplicacion[] | null>(null);
  private readonly abiertos = signal<ProgramaAbierto[]>([]);

  /** Programas abiertos que todavía no están en la lista. */
  protected readonly disponibles = computed(() => {
    const ya = new Set((this.elegidas() ?? []).map((app) => app.ejecutable.toLowerCase()));
    return this.abiertos().filter((programa) => !ya.has(programa.ejecutable.toLowerCase()));
  });

  protected readonly guardaProgramas = signal(true);
  /** Sin el nombre de los programas, tampoco se guardan las webs. */
  protected readonly guardaWebs = signal(false);

  ngOnInit(): void {
    this.actualizar();
  }

  /** Vuelve a leer la lista y los programas abiertos. */
  protected actualizar(): void {
    this.cambiar(() => Promise.resolve());
  }

  protected anadir(programa: ProgramaAbierto): void {
    this.cambiar(() => this.datos.anadirAplicacion(programa, 'escritura'));
  }

  protected cambiarPapel(id: number, suceso: Event): void {
    const papel = (suceso.target as HTMLSelectElement).value as Papel;
    this.cambiar(() => this.datos.cambiarPapel(id, papel));
  }

  protected cambiarGuardarProgramas(suceso: Event): void {
    const guardar = (suceso.target as HTMLInputElement).checked;
    this.cambiar(() => this.datos.cambiarGuardarProgramas(guardar));
  }

  protected cambiarGuardarWebs(suceso: Event): void {
    const guardar = (suceso.target as HTMLInputElement).checked;
    this.cambiar(() => this.datos.cambiarGuardarWebs(guardar));
  }

  protected quitar(id: number): void {
    this.cambiar(() => this.datos.quitarAplicacion(id));
  }

  /** Hace un cambio y lee de nuevo las dos listas. */
  private cambiar(accion: () => Promise<void>): void {
    void this.peticion.ejecutar(async () => {
      await accion();
      const [elegidas, abiertos, guardaProgramas, guardaWebs] = await Promise.all([
        this.datos.aplicaciones(),
        this.datos.programasAbiertos(),
        this.datos.guardaProgramas(),
        this.datos.guardaWebs(),
      ]);
      this.elegidas.set(elegidas);
      this.abiertos.set(abiertos);
      this.guardaProgramas.set(guardaProgramas);
      this.guardaWebs.set(guardaWebs);
    });
  }
}
