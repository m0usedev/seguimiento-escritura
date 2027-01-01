import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { diasDelMes } from '../formato';
import { NucleoService, SIN_SESION, VistaSesion } from '../nucleo.service';
import { MesLeido, ObjetivosDelWidget } from '../objetivos/objetivos-del-widget.service';
import { DiaDeObjetivo, Objetivo } from '../objetivos/tipos';
import { SonidoService } from '../sonido.service';
import { CalendarioPequeno } from './calendario-pequeno';

describe('CalendarioPequeno', () => {
  const novela = {
    id: 4,
    nombre: 'Novela',
    color: '#7c3aed',
    color_proyecto: null,
    medida: 'avance',
    nombre_campo: null,
    plazos: [{ tipo: 'fecha', valor: '2026-12-30' }],
    en_la_sesion: true,
  } as unknown as Objetivo;

  /** Un mes con 428 palabras cada día desde hoy, el 10, salvo lo que se indique. */
  const mes = (primero: string): MesLeido => ({
    primero,
    objetivos: [novela],
    meses: [
      {
        objetivo: 4,
        dias: diasDelMes(primero).map((dia): DiaDeObjetivo => {
          const suyo = cambios[dia] ?? {};
          const toca = dia >= '2026-12-10' && !suyo.libre;
          return {
            dia,
            de_escritura: true,
            extra: false,
            jornadas: 1,
            libre: null,
            hecho: 0,
            previsto: toca ? 428 : null,
            tocaba: null,
            cumplido: null,
            ...suyo,
          };
        }),
      },
    ],
  });
  let cambios: Record<string, Partial<DiaDeObjetivo>>;

  const sesion = signal<VistaSesion>(SIN_SESION);
  const editar = vi.fn<NucleoService['editar']>();
  const leerMes = vi.fn<(primero: string) => Promise<MesLeido>>();
  let pantalla: ComponentFixture<CalendarioPequeno>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const dia = (fecha: string) => elemento().querySelector<HTMLElement>(`[data-dia="${fecha}"]`)!;
  const marca = (fecha: string) => dia(fecha).dataset['marca'];
  const detalle = () => elemento().querySelector('.detalle');
  const titulo = () => elemento().querySelector('h2')!.textContent;
  const esperar = async () => {
    await vi.advanceTimersByTimeAsync(1);
    await pantalla.whenStable();
  };
  const pulsar = async (boton: HTMLElement) => {
    boton.click();
    await esperar();
  };
  const pasar = (nombre: string) =>
    pulsar(elemento().querySelector<HTMLElement>(`[aria-label="${nombre}"]`)!);

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: new Date(2026, 11, 10, 12) });
    document.documentElement.classList.add('quieto');
    sesion.set(SIN_SESION);
    cambios = {
      '2026-12-09': { hecho: 99, tocaba: 428 },
      '2026-12-12': { libre: 'todos' },
      '2026-12-13': { libre: 'este' },
    };
    leerMes.mockImplementation((primero) => Promise.resolve(mes(primero)));
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: { sesion, editar } },
        { provide: ObjetivosDelWidget, useValue: { leerMes } },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
    pantalla = TestBed.createComponent(CalendarioPequeno);
    document.body.append(elemento());
    await esperar();
  });

  afterEach(() => {
    pantalla.destroy();
    vi.useRealTimers();
  });

  it('cada día lleva el icono de lo que toca, y los pasados ninguno', () => {
    expect(titulo()).toBe('diciembre de 2026');
    expect(marca('2026-12-10')).toBe('toca');
    expect(marca('2026-12-12')).toBe('todos');
    expect(marca('2026-12-13')).toBe('este');
    expect(marca('2026-12-09')).toBeUndefined();
    // La fecha límite manda, pero el día sigue teñido.
    expect(marca('2026-12-30')).toBe('limite');
    expect(dia('2026-12-30').classList).toContain('toca');
    expect(dia('2026-12-12').classList).not.toContain('toca');
    expect(dia('2026-12-10').getAttribute('aria-label')).toContain('Novela: Tocan 428 palabras');
  });

  it('la leyenda explica cada icono con su mismo dibujo', () => {
    const filas = [...elemento().querySelectorAll('.leyenda li')];
    const textos = filas.map((fila) => fila.textContent!.trim());
    expect(textos).toEqual(['Toca escribir', 'Fecha límite', 'Libre en alguno', 'Libre en todos']);
    const dibujo = (donde: Element) => donde.querySelector('path')!.getAttribute('d');
    expect(dibujo(filas[0])).toBe(dibujo(dia('2026-12-10')));
    expect(dibujo(filas[1])).toBe(dibujo(dia('2026-12-30')));
    expect(dibujo(filas[2])).toBe(dibujo(dia('2026-12-13')));
    expect(dibujo(filas[3])).toBe(dibujo(dia('2026-12-12')));
  });

  it('al pulsar un día sale su detalle, y al repetir se cierra', async () => {
    expect(detalle()).toBeNull();
    await pulsar(dia('2026-12-09'));
    expect(detalle()!.textContent).toContain('Miércoles, 9 de diciembre');
    expect(detalle()!.textContent).toContain('99 de 428 palabras');
    await pulsar(dia('2026-12-12'));
    expect(detalle()!.textContent).toContain('Libre en todos los objetivos');
    await pulsar(dia('2026-12-12'));
    expect(detalle()).toBeNull();
  });

  it('el detalle lleva a ese día en la aplicación', async () => {
    await pulsar(dia('2026-12-09'));
    await pasar('Abrir el 9 de diciembre en la aplicación');
    expect(editar).toHaveBeenCalledWith({ tipo: 'dia', id: '2026-12-09' });
    // Sigue abierto: abrir la aplicación no cambia nada en el widget.
    expect(detalle()).not.toBeNull();
  });

  it('pasa de mes, lo lee y cierra el detalle', async () => {
    await pulsar(dia('2026-12-10'));
    await pasar('Mes siguiente');
    expect(titulo()).toBe('enero de 2027');
    expect(leerMes).toHaveBeenLastCalledWith('2027-01-01');
    expect(detalle()).toBeNull();
    await pasar('Mes anterior');
    expect(titulo()).toBe('diciembre de 2026');
  });

  it('no enseña los datos de un mes que ya no se ve', async () => {
    let llegar!: (mes: MesLeido) => void;
    leerMes.mockReturnValueOnce(new Promise((seguir) => (llegar = seguir)));
    await pasar('Mes siguiente');
    // Mientras no llega se ven los números, sin nada más.
    expect(marca('2027-01-04')).toBeUndefined();
    await pasar('Mes anterior');
    llegar(mes('2027-01-01'));
    await esperar();
    expect(marca('2026-12-10')).toBe('toca');
  });

  it('las flechas del teclado pasan de un día a otro, también de mes', async () => {
    expect(dia('2026-12-10').tabIndex).toBe(0);
    const tecla = async (fecha: string, key: string) => {
      dia(fecha).dispatchEvent(new KeyboardEvent('keydown', { key }));
      await esperar();
    };
    await tecla('2026-12-10', 'ArrowRight');
    expect(document.activeElement).toBe(dia('2026-12-11'));
    await tecla('2026-12-28', 'ArrowDown');
    expect(titulo()).toBe('enero de 2027');
    expect(document.activeElement).toBe(dia('2027-01-04'));
  });

  it('con los datos ofuscados tapa solo las cifras de hoy', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', ofuscada: true });
    await pulsar(dia('2026-12-10'));
    expect(detalle()!.querySelector('.ofuscado')).not.toBeNull();
    await pulsar(dia('2026-12-09'));
    expect(detalle()!.querySelector('.ofuscado')).toBeNull();
  });

  it('a medianoche cambia de día', async () => {
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 1));
    pantalla.componentRef.setInput('version', 1);
    await esperar();
    expect(titulo()).toBe('enero de 2027');
    expect(dia('2027-01-01').getAttribute('aria-current')).toBe('date');
  });

  it('si no se puede leer, lo dice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    leerMes.mockRejectedValue('Disco lleno');
    pantalla.componentRef.setInput('version', 1);
    await esperar();
    expect(elemento().querySelector('[role=alert]')!.textContent).toBe('Disco lleno');
  });
});
