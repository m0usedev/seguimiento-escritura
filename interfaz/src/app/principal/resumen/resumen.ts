import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { conMillares, desdeCampo, paraCampo } from '../../formato';
import { volar } from '../../movimiento/volar';
import { NucleoService } from '../../nucleo.service';
import { Peticion } from '../../peticion';
import { PreferenciasService } from '../../preferencias.service';
import { TEXTOS } from '../../textos';
import { CamposCierre } from '../campos/cierre';
import { CifrasSesion } from '../campos/cifras-sesion';
import { Reparto } from '../campos/reparto';
import { Cargando } from '../comun/cargando';
import { CampoFecha } from '../comun/campo-fecha';
import { Fallo } from '../comun/fallo';
import { ListaLogros } from '../comun/lista-logros';
import { Campo, DatosService, DetalleSesion, FichaSesion } from '../datos.service';
import { EtiquetasService } from '../etiquetas.service';
import { leerCierre, leerFormulario } from '../formularios';
import { Compartidas } from '../objetivos/compartidas';
import { ParaHoy } from './para-hoy';
import { Recuento } from './recuento';

/** Lo que se enseña de la sesión que acaba de terminar. */
interface Datos {
  ficha: FichaSesion;
  detalle: DetalleSesion;
  campos: Campo[];
  /** Los días seguidos escribiendo, si son al menos dos y las rachas no están apagadas. */
  racha: number | null;
}

/**
 * El resumen de la sesión que acaba de terminar. Ya está guardada: aquí solo se añaden la
 * nota, las etiquetas, los campos propios y el total. Si se interrumpió, primero se pregunta cuándo acabó.
 */
@Component({
  selector: 'app-resumen',
  imports: [
    CampoFecha,
    CamposCierre,
    Cargando,
    CifrasSesion,
    Compartidas,
    Fallo,
    HlmButtonImports,
    ListaLogros,
    ParaHoy,
    Recuento,
    Reparto,
  ],
  templateUrl: './resumen.html',
})
export class Resumen {
  private readonly datos = inject(DatosService);
  private readonly nucleo = inject(NucleoService);
  private readonly etiquetas = inject(EtiquetasService);
  private readonly preferencias = inject(PreferenciasService).actuales;
  private readonly recuento = viewChild(Recuento);

  protected readonly textos = TEXTOS.resumen;
  protected readonly paraCampo = paraCampo;
  protected readonly peticion = new Peticion();
  protected readonly leidos = signal<Datos | null>(null);

  /** Si todavía hay que elegir a qué hora terminó. */
  protected readonly faltaHora = computed(() => this.nucleo.sesion().fin_editable);
  private readonly numero = computed(() => this.nucleo.sesion().numero);

  /** Si sus logros no han salido en la pantalla. Entonces se ven aquí sin abrir el detalle. */
  protected readonly callados = computed(
    () => !this.preferencias().logros || !this.nucleo.sesion().logros,
  );

  protected readonly ayudaTotal = computed(() =>
    this.textos.ayudaTotal.replace('{total}', conMillares(this.leidos()?.detalle.total ?? 0)),
  );

  constructor() {
    // Al abrirse, y otra vez al confirmar la hora, que cambia el tiempo trabajado.
    effect(() => {
      this.faltaHora();
      const numero = this.numero();
      this.leidos.set(null);
      if (numero !== null) void this.peticion.ejecutar(() => this.cargar(numero));
    });
  }

  private async cargar(numero: number): Promise<void> {
    const [ficha, detalle, todos, racha] = await Promise.all([
      this.datos.ficha(numero),
      this.datos.detalle(numero),
      this.datos.campos(),
      this.leerRacha(numero),
      this.etiquetas.cargar(),
    ]);
    const campos = todos.filter(({ proyecto_id }) => proyecto_id === ficha.proyecto_id);
    this.leidos.set({ ficha, detalle, campos, racha });
  }

  private async leerRacha(numero: number): Promise<number | null> {
    if (!this.preferencias().logros_rachas) return null;
    try {
      const { actual } = (await this.datos.rachas(numero)).escritura;
      return actual > 1 ? actual : null;
    } catch (error) {
      // Es un añadido: si falla, el resumen se ve igual.
      console.error(error);
      return null;
    }
  }

  protected confirmarHora(suceso: SubmitEvent): void {
    const fin = desdeCampo(String(leerFormulario(suceso).get('fin')));
    void this.peticion.ejecutar(() => this.datos.confirmarFin(fin));
  }

  /** Añade lo rellenado y cierra. La cifra vuela hasta «Sesiones», que es donde queda. */
  protected async guardar(suceso: SubmitEvent, ficha: FichaSesion): Promise<void> {
    const cierre = leerCierre(leerFormulario(suceso));
    const desde = this.recuento()?.sitioDelTotal();
    if (!(await this.peticion.ejecutar(() => this.datos.cerrarResumen(cierre)))) return;
    const hasta = document.querySelector('[data-apartado=sesiones]');
    if (desde && hasta) await volar(conMillares(ficha.avance), desde, hasta);
  }

  /** Reabre la sesión. Conserva lo rellenado, menos el total, que se pondrá al acabar. */
  protected seguir(formulario: HTMLFormElement, ficha: FichaSesion): void {
    const cierre = { ...leerCierre(new FormData(formulario)), total: null };
    void this.peticion.ejecutar(async () => {
      await this.datos.editarSesion(ficha.id, ficha.proyecto_id, cierre);
      await this.nucleo.seguir();
    });
  }
}
