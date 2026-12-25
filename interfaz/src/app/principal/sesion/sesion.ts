import { Component, computed, effect, inject, output, signal } from '@angular/core';
import { conMillares, desdeCampo, fechaYHora, paraCampo } from '../../formato';
import { marcadorDe } from '../../marcador';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { TEXTOS } from '../../textos';
import { CamposOpciones } from '../campos/opciones';
import { CamposCierre } from '../campos/cierre';
import { CifrasSesion } from '../campos/cifras-sesion';
import { Reparto } from '../campos/reparto';
import {
  Aplicacion,
  DatosService,
  Etiqueta,
  FichaSesion,
  Opciones,
  Plantilla,
  Proyecto,
  TiempoPorPrograma,
} from '../datos.service';
import { leerCierre, leerFormulario, leerOpciones, opcionesNormales } from '../formularios';

/** Empieza, sigue y finaliza la sesión. */
@Component({
  selector: 'app-sesion',
  imports: [CamposCierre, CamposOpciones, CifrasSesion, Reparto],
  templateUrl: './sesion.html',
  styleUrl: './sesion.css',
})
export class ApartadoSesion {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);

  /** Se ha pedido ir a crear un proyecto. */
  readonly irAProyectos = output();

  protected readonly textos = TEXTOS.apartadoSesion;
  protected readonly deSesion = TEXTOS.sesion;
  protected readonly comun = TEXTOS.comun;
  protected readonly conMillares = conMillares;
  protected readonly fechaYHora = fechaYHora;
  protected readonly paraCampo = paraCampo;

  protected readonly sesion = this.nucleo.sesion;
  protected readonly marcador = marcadorDe(this.sesion);
  protected readonly peticion = new Peticion();

  protected readonly proyectos = signal<Proyecto[] | null>(null);
  protected readonly plantillas = signal<Plantilla[]>([]);
  protected readonly aplicaciones = signal<Aplicacion[]>([]);
  protected readonly etiquetas = signal<Etiqueta[]>([]);
  /** Los totales de la sesión, para el resumen. */
  protected readonly ficha = signal<FichaSesion | null>(null);
  /** En qué se ha ido su tiempo, para el resumen. */
  protected readonly reparto = signal<TiempoPorPrograma[]>([]);
  /** Lo que se está configurando a mano. */
  protected readonly aMano = signal<Opciones | null>(null);
  protected readonly motivoGuardado = signal(false);

  /** Total del proyecto según la aplicación. */
  protected readonly total = computed(() => {
    const id = this.sesion().proyecto?.id;
    return this.proyectos()?.find((proyecto) => proyecto.id === id)?.total ?? 0;
  });
  protected readonly ayudaTotal = computed(() =>
    this.textos.ayudaTotal.replace('{total}', conMillares(this.total())),
  );

  private readonly situacion = computed(() => this.sesion().situacion);

  constructor() {
    // Lee los datos al abrir y cada vez que la sesión cambia de situación.
    effect(() => {
      const resumen = this.situacion() === 'resumen';
      this.motivoGuardado.set(false);
      this.ficha.set(null);
      this.aMano.set(null);
      void this.peticion.ejecutar(() => this.cargar(resumen));
    });
  }

  private async cargar(conFicha: boolean): Promise<void> {
    const [proyectos, plantillas, aplicaciones, etiquetas] = await Promise.all([
      this.datos.proyectos(),
      this.datos.plantillas(),
      this.datos.aplicaciones(),
      this.datos.etiquetas(),
    ]);
    this.proyectos.set(proyectos.filter((proyecto) => !proyecto.archivado));
    this.plantillas.set(plantillas);
    this.aplicaciones.set(aplicaciones);
    this.etiquetas.set(etiquetas);
    const numero = this.sesion().numero;
    if (!conFicha || numero === null) return;
    this.reparto.set((await this.datos.detalle(numero)).reparto);
    this.ficha.set(await this.datos.ficha(numero));
  }

  // --- Empezar ---

  protected elegirPlantilla(suceso: Event): void {
    const valor = (suceso.target as HTMLSelectElement).value;
    void this.peticion.ejecutar(() => this.datos.elegirPlantilla(valor ? Number(valor) : null));
  }

  protected iniciar(): void {
    void this.peticion.ejecutar(() => this.nucleo.iniciar());
  }

  /** Abre el formulario con la plantilla elegida o con las opciones normales. */
  protected configurar(): void {
    const elegida = this.plantillas().find(({ id }) => id === this.sesion().plantilla?.id);
    this.aMano.set(elegida ?? opcionesNormales(this.aplicaciones().map(({ id }) => id)));
  }

  protected iniciarAMano(suceso: SubmitEvent): void {
    const campos = leerFormulario(suceso);
    const proyecto = Number(campos.get('proyecto'));
    void this.peticion.ejecutar(() => this.datos.iniciarAMano(proyecto, leerOpciones(campos)));
  }

  // --- Durante la sesión ---

  protected pausar(): void {
    void this.peticion.ejecutar(() => this.nucleo.pausar());
  }

  protected seguir(): void {
    void this.peticion.ejecutar(() => this.nucleo.seguir());
  }

  protected abrirResumen(): void {
    void this.peticion.ejecutar(() => this.nucleo.abrirResumen());
  }

  protected async guardarMotivo(suceso: SubmitEvent): Promise<void> {
    const motivo = String(leerFormulario(suceso).get('motivo'));
    this.motivoGuardado.set(await this.peticion.ejecutar(() => this.datos.anotarMotivo(motivo)));
  }

  // --- Resumen ---

  protected finalizar(suceso: SubmitEvent): void {
    const campos = leerFormulario(suceso);
    const cierre = leerCierre(campos);
    const fin = campos.get('fin');
    void this.peticion.ejecutar(() =>
      this.datos.finalizar(cierre, fin ? desdeCampo(String(fin)) : null),
    );
  }
}
