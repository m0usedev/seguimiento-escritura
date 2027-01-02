import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { Peticion } from '../../../peticion';
import { SonidoService } from '../../../sonido.service';
import { TEXTOS } from '../../../textos';
import { Fallo } from '../../comun/fallo';
import { AsaTarjeta } from '../asa-tarjeta';
import { BotonesTarjeta } from '../botones-tarjeta';
import { Conocido, seVeGrafica } from '../casar';
import { decirFiltros } from '../frases-del-panel';
import { ListaDeTarjetas } from '../lista-de-tarjetas';
import { PanelService } from '../panel.service';
import { ANTES_DE_PEDIR } from '../seleccion';
import { TiradoresTarjeta } from '../tiradores-tarjeta';
import { Filtros } from '../tipos';
import { graficaNueva } from './combinaciones';
import { FormularioGrafica } from './formulario-grafica';
import { decirMedida } from './frases-de-graficas';
import { GraficaPanel } from './grafica-panel';
import { Fechas, FichaGrafica } from './tipos';

/** Las gráficas del panel, debajo de los calendarios. */
@Component({
  selector: 'app-graficas-panel',
  imports: [
    AsaTarjeta,
    BotonesTarjeta,
    Fallo,
    FormularioGrafica,
    GraficaPanel,
    HlmButtonImports,
    NgIcon,
    TiradoresTarjeta,
  ],
  viewProviders: [provideIcons({ lucidePlus })],
  templateUrl: './graficas-panel.html',
  styleUrls: ['../tarjetas.css', './graficas-panel.css'],
})
export class GraficasPanel {
  private readonly panel = inject(PanelService);
  private readonly vista = inject(ChangeDetectorRef);

  readonly conocido = input.required<Conocido>();
  /** Los de la barra. */
  readonly filtros = input.required<Filtros>();
  readonly fechas = input.required<Fechas>();
  /** Los elegidos en los calendarios. */
  readonly dias = input.required<readonly string[]>();
  /** Sube cuando hay que volver a leer las cifras. */
  readonly version = input(0);

  protected readonly textos = TEXTOS.panel.graficas;
  protected readonly peticion = new Peticion();
  /** Los días elegidos, cuando se deja de arrastrar. */
  protected readonly diasQuietos = signal<readonly string[]>([]);

  private readonly cuadricula = viewChild.required<ElementRef<HTMLElement>>('cuadricula');
  protected readonly lista = new ListaDeTarjetas<FichaGrafica>({
    ordenes: {
      listar: () => this.panel.graficas(),
      guardar: (id, ficha) => this.panel.guardarGrafica(id, ficha),
      cambiarTamano: (id, tamano) => this.panel.cambiarTamanoDeGrafica(id, tamano),
      ordenar: (ids) => this.panel.ordenarGraficas(ids),
      borrar: (id) => this.panel.borrarGrafica(id),
      recuperar: (id) => this.panel.recuperarGrafica(id),
    },
    peticion: this.peticion,
    sonido: inject(SonidoService),
    pintar: () => this.vista.detectChanges(),
    cuadricula: () => this.cuadricula().nativeElement,
    seVe: (una) => seVeGrafica(una, this.filtros(), this.conocido()),
    borrada: this.textos.borrada,
  });

  constructor() {
    // Al abrirse, y cada vez que el panel vuelve a leer lo demás.
    effect(() => {
      this.conocido();
      void untracked(() => this.peticion.ejecutar(() => this.lista.cargar()));
    });
    effect((alRepetir) => {
      const dias = this.dias();
      const espera = setTimeout(() => this.diasQuietos.set(dias), ANTES_DE_PEDIR);
      alRepetir(() => clearTimeout(espera));
    });
    inject(DestroyRef).onDestroy(() => this.lista.dejar());
  }

  protected crear(): void {
    this.lista.crear(graficaNueva());
  }

  /** «Palabras escritas por día · Solo: Novela». */
  protected nota(ficha: FichaGrafica): string {
    const partes = [
      decirMedida(ficha, this.conocido().campos),
      ficha.desvinculada ? this.textos.desvinculada : null,
      decirFiltros(ficha.filtros, this.conocido()),
    ];
    return partes.filter(Boolean).join(' · ');
  }
}
