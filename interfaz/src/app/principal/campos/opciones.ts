import { Component, OnInit, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { conMillares } from '../../formato';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { Fallo } from '../comun/fallo';
import { Aplicacion, DatosService, Opciones, Sonido } from '../datos.service';
import { SelectorEtiquetas } from '../selector-etiquetas/selector-etiquetas';
import { Casillas } from './casillas';

/**
 * Los campos de una plantilla o de una sesión a mano, sin el formulario que los rodea.
 * Se leen al enviarlo con `leerOpciones`.
 */
@Component({
  selector: 'app-campos-opciones',
  imports: [Casillas, Fallo, HlmButtonImports, HlmInputImports, SelectorEtiquetas],
  templateUrl: './opciones.html',
  styleUrl: './opciones.css',
})
export class CamposOpciones implements OnInit {
  private readonly datos = inject(DatosService);
  private readonly preferencias = inject(PreferenciasService).actuales;

  readonly opciones = input.required<Opciones>();
  readonly aplicaciones = input.required<readonly Aplicacion[]>();
  /** El proyecto elegido, que añade sus etiquetas a las generales. Vacío: el último usado. */
  readonly proyecto = input.required<number | null>();

  protected readonly textos = TEXTOS.opciones;
  protected readonly comun = TEXTOS.comun;
  protected readonly peticion = new Peticion();
  protected readonly sonidos = signal<Sonido[]>([]);

  /** Lo que vale el campo de los hitos si se deja vacío. */
  protected readonly hitoDeAjustes = computed(() =>
    this.textos.deAjustes.replace('{palabras}', conMillares(this.preferencias().palabras_por_hito)),
  );

  /** Sin una meta que dé la sesión por cumplida no hay nada que la interrumpa. */
  protected readonly sinPrincipal = linkedSignal(
    () => this.opciones().meta_principal === 'ninguna',
  );

  /** Las aplicaciones con su papel a la vista, si son de apoyo. */
  protected readonly conPapel = computed(() =>
    this.aplicaciones().map(({ id, nombre, papel }) => ({
      id,
      nombre: papel === 'apoyo' ? `${nombre} (${this.textos.apoyo})` : nombre,
    })),
  );

  /** El sonido de cada meta. */
  protected readonly alarmas = computed(() => [
    {
      campo: 'sonido',
      titulo: this.textos.sonidoTiempo,
      probar: this.textos.probarTiempo,
      elegido: this.opciones().sonido,
    },
    {
      campo: 'sonido_palabras',
      titulo: this.textos.sonidoPalabras,
      probar: this.textos.probarPalabras,
      elegido: this.opciones().sonido_palabras,
    },
  ]);

  ngOnInit(): void {
    void this.peticion.ejecutar(async () => this.sonidos.set(await this.datos.sonidos()));
  }

  protected elegirPrincipal(suceso: Event): void {
    this.sinPrincipal.set((suceso.target as HTMLSelectElement).value === 'ninguna');
  }

  protected probar(sonido: string, volumen: string): void {
    void this.peticion.ejecutar(() => this.datos.probarSonido(sonido || null, Number(volumen)));
  }
}
