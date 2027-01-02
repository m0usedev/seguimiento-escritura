import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Mocked } from 'vitest';
import { hoy, masDias } from '../../formato';
import { NucleoService, SIN_SESION } from '../../nucleo.service';
import { ESPERA_DEL_CALENDARIO } from '../../objetivos/lineas';
import { Objetivo } from '../../objetivos/tipos';
import { SonidoService } from '../../sonido.service';
import { DatosService, FichaSesion, Plantilla, Proyecto } from '../datos.service';
import { describir, fondoDe, nombrarDias } from './frases-del-panel';
import { DE_FABRICA } from './leer-calendario';
import { Panel } from './panel';
import { PanelService } from './panel.service';
import { Seleccion } from './seleccion';
import { Calendario, DetalleDeDias, DiaDeCalendario, SIN_FILTROS } from './tipos';
import { diasDe, diasEntreLosDos, pasosDe, tituloDe, vecino } from './tramos';

describe('los tramos de un calendario', () => {
  it('da los días de la semana, del mes y del año', () => {
    const semana = diasDe('semana', '2026-12-31');
    expect([semana[0], semana[6]]).toEqual(['2026-12-28', '2027-01-03']);
    expect(tituloDe('semana', '2026-12-31')).toBe('28 de diciembre – 3 de enero de 2027');
    expect(diasDe('mes', '2026-02-10')).toHaveLength(28);
    expect(diasDe('anio', '2028-05-01')).toHaveLength(366);
  });

  it('pasa al de al lado', () => {
    expect(vecino('semana', '2026-12-31', 1)).toBe('2027-01-04');
    expect(vecino('mes', '2026-01-15', -1)).toBe('2025-12-31');
    expect(vecino('anio', '2026-06-15', 1)).toBe('2027-01-01');
  });

  it('en el año, las flechas de los lados saltan una semana', () => {
    expect(pasosDe('mes', 'ArrowRight')).toBe(1);
    expect(pasosDe('anio', 'ArrowRight')).toBe(7);
    expect(pasosDe('anio', 'ArrowUp')).toBe(-1);
    expect(pasosDe('anio', 'a')).toBeUndefined();
  });
});

describe('la selección', () => {
  it('un clic elige un día y otro lo quita', () => {
    const seleccion = new Seleccion();
    seleccion.pulsar('2026-12-10', false);
    seleccion.pulsar('2026-12-12', false);
    expect(seleccion.dias()).toEqual(['2026-12-12']);
    seleccion.pulsar('2026-12-12', false);
    expect(seleccion.dias()).toEqual([]);
  });

  it('con Ctrl suma días sueltos y los quita', () => {
    const seleccion = new Seleccion();
    seleccion.pulsar('2026-12-12', false);
    seleccion.pulsar('2026-12-10', true);
    expect(seleccion.dias()).toEqual(['2026-12-10', '2026-12-12']);
    seleccion.pulsar('2026-12-12', true);
    expect(seleccion.dias()).toEqual(['2026-12-10']);
  });

  it('arrastra un rango hacia los dos lados y con Ctrl conserva lo que había', () => {
    const seleccion = new Seleccion();
    seleccion.pulsar('2026-12-01', false);
    seleccion.empezar('2026-12-10', true);
    seleccion.arrastrar('2026-12-12');
    seleccion.arrastrar('2026-12-09');
    expect(seleccion.dias()).toEqual(['2026-12-01', '2026-12-09', '2026-12-10']);
  });

  it('con Mayús alarga y encoge desde el mismo día', () => {
    const seleccion = new Seleccion();
    seleccion.extender('2026-12-11', '2026-12-10');
    seleccion.extender('2026-12-12');
    expect(seleccion.dias()).toEqual(diasEntreLosDos('2026-12-10', '2026-12-12'));
    seleccion.extender('2026-12-09');
    expect(seleccion.dias()).toEqual(['2026-12-09', '2026-12-10']);
  });
});

describe('las frases del panel', () => {
  const dia: DiaDeCalendario = {
    dia: '2026-12-10',
    nivel: 3,
    valores: [600, 75.4, null],
    escritas: 600,
    segundos: 1800,
    sesiones: 1,
  };
  const medida = (cual: 'escritas' | 'objetivo' | 'avance', objetivo: number | null = null) => ({
    medida: cual,
    objetivo,
    umbrales: DE_FABRICA[cual],
  });

  it('cuenta un día sin repetir ni inventar lo que no se sabe', () => {
    const medidas = [medida('escritas'), medida('objetivo', 4), medida('avance')];
    expect(describir(dia, medidas, () => 'Diario')).toBe(
      'Jueves, 10 de diciembre: 600 palabras · 30:00 · 1 sesión · 75 % de «Diario» · Nivel 3 de 4',
    );
  });

  it('nombra un día, un rango y varios sueltos', () => {
    expect(nombrarDias(['2026-12-10'])).toBe('Jueves, 10 de diciembre de 2026');
    expect(nombrarDias(['2026-12-10', '2026-12-11'])).toBe(
      '10 de diciembre – 11 de diciembre · 2 días',
    );
    expect(nombrarDias(['2026-12-10', '2026-12-12'])).toBe('2 días');
  });

  it('mezcla el color propio con el de la tarjeta', () => {
    expect(fondoDe(2, null)).toBe('var(--heat-2)');
    expect(fondoDe(0, '#aa3366')).toBe('var(--heat-0)');
    expect(fondoDe(2, '#aa3366')).toBe('color-mix(in srgb, #aa3366 50%, var(--card))');
  });
});

describe('Panel', () => {
  const primero = `${hoy().slice(0, 7)}-01`;
  const novela = { id: 1, nombre: 'Novela', color: '#1f6f5c', archivado: false } as Proyecto;
  const diario = { id: 2, nombre: 'Diario', color: '#aa3366', archivado: false } as Proyecto;
  const palabras: Calendario = {
    id: 1,
    nombre: 'Palabras',
    color: null,
    vista: 'mes',
    medidas: [{ medida: 'escritas', objetivo: null, umbrales: DE_FABRICA.escritas }],
    combinacion: 'media',
    filtros: SIN_FILTROS,
  };
  const tiempo: Calendario = {
    ...palabras,
    id: 2,
    nombre: 'Tiempo',
    medidas: [{ medida: 'tiempo', objetivo: null, umbrales: DE_FABRICA.tiempo }],
  };
  const sesion = {
    id: 9,
    proyecto: 'Novela',
    color: '#1f6f5c',
    inicio: 1_798_102_800,
    fin: 1_798_105_700,
    avance: 600,
    trabajado_s: 2560,
  } as FichaSesion;
  const detalle = (cuantas: number): DetalleDeDias => ({
    total: {
      escritas: 620,
      borradas: 20,
      modificadas: 0,
      pegadas: 0,
      avance: 600,
      segundos: 2560,
      sesiones: cuantas,
      metas: 1,
    },
    interrupciones: { pausas: 2, pausa_s: 340, salidas: 1, fuera_s: 300 },
    sesiones: Array.from({ length: cuantas }, (_, lugar) => ({
      ...sesion,
      id: lugar + 1,
      a_medias: lugar === 0,
    })),
  });

  const dobles = <T>(clase: { prototype: object }) =>
    Object.fromEntries(
      Object.getOwnPropertyNames(clase.prototype).map((nombre) => [nombre, vi.fn()]),
    ) as unknown as Mocked<T>;
  const datos = dobles<DatosService>(DatosService);
  const panel = dobles<PanelService>(PanelService);
  const abierta = signal(SIN_SESION);
  let pantalla: ComponentFixture<Panel>;
  let guardado: () => void;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const esperar = async (ms = 0) => {
    await new Promise((seguir) => setTimeout(seguir, ms));
    await pantalla.whenStable();
  };
  const boton = (texto: string) =>
    [...elemento().querySelectorAll('button')].find(
      (b) => b.textContent!.trim() === texto || b.getAttribute('aria-label') === texto,
    )!;
  const pulsar = async (texto: string) => {
    boton(texto).click();
    await esperar();
  };
  const calendario = (lugar: number) =>
    elemento().querySelectorAll<HTMLElement>('app-calendario-panel')[lugar];
  const casilla = (dia: string, lugar = 0) =>
    calendario(lugar).querySelector<HTMLElement>(`[data-dia="${dia}"]`)!;
  const elegidos = (lugar: number) =>
    [...calendario(lugar).querySelectorAll<HTMLElement>('[aria-pressed=true][data-dia]')].map(
      (uno) => uno.dataset['dia'],
    );
  const campo = (nombre: string) =>
    elemento().querySelector<HTMLInputElement>(`form [name=${nombre}]`)!;
  const cambiar = async (nombre: string, valor: string | boolean) => {
    if (typeof valor === 'boolean') campo(nombre).checked = valor;
    else campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(170);
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    abierta.set(SIN_SESION);
    datos.proyectos.mockResolvedValue([novela, diario]);
    datos.plantillas.mockResolvedValue([
      { id: 7, nombre: 'Mañanas', proyecto_id: null } as Plantilla,
      { id: 8, nombre: 'De la novela', proyecto_id: 1 } as Plantilla,
    ]);
    datos.etiquetas.mockResolvedValue([
      { id: 3, nombre: 'noche', proyecto_id: null },
      { id: 4, nombre: 'escaleta', proyecto_id: 1 },
    ]);
    datos.objetivos.mockResolvedValue([{ id: 5, nombre: 'Acabar' } as Objetivo]);
    datos.alGuardar.mockImplementation((accion) => {
      guardado = accion;
      return Promise.resolve(vi.fn());
    });
    panel.filtros.mockResolvedValue(SIN_FILTROS);
    panel.calendarios.mockResolvedValue([palabras, tiempo]);
    panel.dias.mockImplementation((_ficha, _filtros, desde, hasta) =>
      Promise.resolve(
        diasEntreLosDos(desde, hasta).map((dia) => ({
          dia,
          nivel: dia === primero ? 3 : 0,
          valores: [dia === primero ? 600 : 0],
          escritas: dia === primero ? 600 : 0,
          segundos: dia === primero ? 1800 : 0,
          sesiones: dia === primero ? 1 : 0,
        })),
      ),
    );
    panel.detalle.mockResolvedValue(detalle(1));
    TestBed.configureTestingModule({
      providers: [
        { provide: DatosService, useValue: datos },
        { provide: PanelService, useValue: panel },
        { provide: NucleoService, useValue: { sesion: abierta } },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
    pantalla = TestBed.createComponent(Panel);
    await esperar();
    await esperar();
  });

  it('enseña los dos calendarios, con el nivel también en texto', () => {
    expect(calendario(0).textContent).toContain('Palabras');
    expect(calendario(1).textContent).toContain('Tiempo');
    expect(casilla(primero).getAttribute('aria-label')).toContain(
      '600 palabras · 30:00 · 1 sesión · Nivel 3 de 4',
    );
    casilla(primero).dispatchEvent(new Event('focusin', { bubbles: true }));
    pantalla.detectChanges();
    expect(calendario(0).querySelector('.frase')!.textContent).toContain('600 palabras');
  });

  it('elige los mismos días en todos y enseña su detalle', async () => {
    casilla(primero).click();
    await esperar(150);
    expect([elegidos(0), elegidos(1)]).toEqual([[primero], [primero]]);
    expect(panel.detalle).toHaveBeenCalledExactlyOnceWith(SIN_FILTROS, [primero]);
    const texto = elemento().querySelector('app-detalle-dias')!.textContent;
    expect(texto).toContain('620');
    expect(texto).toContain('2 · 5:40');
    expect(texto).toContain('una parte cae en un día que no has elegido');
    await pulsar('Quitar selección');
    expect(elemento().querySelector('app-detalle-dias')).toBeNull();
  });

  it('arrastra un rango y pide el detalle una sola vez', async () => {
    const [segundo, tercero] = [masDias(primero, 1), masDias(primero, 2)];
    const raton = (tipo: string, dia: string) =>
      casilla(dia).dispatchEvent(new PointerEvent(tipo, { bubbles: true, button: 0 }));
    raton('pointerdown', primero);
    raton('pointerover', segundo);
    raton('pointerover', tercero);
    raton('pointerup', tercero);
    raton('pointerover', masDias(primero, 5));
    await esperar(150);
    expect(elegidos(0)).toEqual([primero, segundo, tercero]);
    expect(panel.detalle).toHaveBeenCalledOnce();
  });

  it('elige con el teclado', async () => {
    const tecla = async (dia: string, key: string, mas: KeyboardEventInit) => {
      const suceso = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mas });
      casilla(dia).dispatchEvent(suceso);
      await esperar();
    };
    await tecla(primero, 'ArrowRight', { shiftKey: true });
    expect(elegidos(0)).toEqual([primero, masDias(primero, 1)]);
    await tecla(masDias(primero, 9), ' ', { ctrlKey: true });
    expect(elegidos(0)).toHaveLength(3);
    await tecla(primero, 'Escape', {});
    expect(elegidos(0)).toEqual([]);
  });

  it('no pinta de golpe las sesiones de un año', async () => {
    panel.detalle.mockResolvedValue(detalle(50));
    casilla(primero).click();
    await esperar(150);
    const cuantas = () => elemento().querySelectorAll('app-detalle-dias li').length;
    expect(cuantas()).toBe(20);
    await pulsar('Ver 20 más');
    await pulsar('Ver 10 más');
    expect(cuantas()).toBe(50);
  });

  it('filtra, lo recuerda y quita lo que era solo del otro proyecto', async () => {
    const elegir = async (clase: string, valor: string) => {
      const campo = elemento().querySelector<HTMLSelectElement>(`select.${clase}`)!;
      campo.value = valor;
      campo.dispatchEvent(new Event('change'));
      await esperar();
    };
    await elegir('de-proyecto', '1');
    await elegir('de-plantilla', '8');
    const puestos = { proyecto: 1, plantilla: 8, etiquetas: [] };
    expect(panel.guardarFiltros).toHaveBeenLastCalledWith(puestos);
    expect(panel.dias.mock.lastCall![1]).toEqual(puestos);
    await elegir('de-proyecto', '2');
    expect(panel.guardarFiltros).toHaveBeenLastCalledWith({
      ...puestos,
      proyecto: 2,
      plantilla: null,
    });
    await pulsar('Quitar filtros');
    expect(panel.guardarFiltros).toHaveBeenLastCalledWith(SIN_FILTROS);
  });

  it('cambia de vista y pide solo esos días', async () => {
    panel.calendarios.mockResolvedValue([{ ...palabras, vista: 'anio' }, tiempo]);
    await pulsar('Año');
    expect(panel.cambiarVista).toHaveBeenCalledWith(1, 'anio');
    await esperar();
    const ano = hoy().slice(0, 4);
    const pedidos = panel.dias.mock.calls.map(([, , desde, hasta]) => `${desde} ${hasta}`);
    expect(pedidos).toContain(`${ano}-01-01 ${ano}-12-31`);
    expect(calendario(0).querySelectorAll('.cuadro').length).toBeGreaterThan(364);
    await pulsar('Año anterior');
    await esperar();
    expect(calendario(0).querySelector('h3')!.textContent).toBe(String(Number(ano) - 1));
    await pulsar('Hoy');
    await esperar();
    expect(calendario(0).querySelector('h3')!.textContent).toBe(ano);
  });

  it('crea uno con dos medidas y se ve antes de guardarlo', async () => {
    await pulsar('Nuevo calendario');
    await cambiar('nombre', 'De noche');
    await cambiar('mide_tiempo', true);
    await cambiar('tiempo_4', '90');
    await cambiar('combinacion', 'mas_baja');
    const esperada = {
      nombre: 'De noche',
      color: null,
      vista: 'mes',
      medidas: [
        { medida: 'escritas', objetivo: null, umbrales: [1, 250, 500, 1000] },
        { medida: 'tiempo', objetivo: null, umbrales: [1, 15, 30, 90] },
      ],
      combinacion: 'mas_baja',
      filtros: SIN_FILTROS,
    };
    expect(panel.dias.mock.lastCall![0]).toEqual(esperada);
    expect(panel.guardarCalendario).not.toHaveBeenCalled();
    await pulsar('Guardar calendario');
    expect(panel.guardarCalendario).toHaveBeenCalledWith(null, esperada);
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('explica lo que falta sin dejar de enseñar el calendario', async () => {
    await pulsar('Configurar «Palabras»');
    panel.dias.mockRejectedValue('Elige al menos una medida.');
    await cambiar('mide_escritas', false);
    expect(calendario(0).textContent).toContain('Elige al menos una medida.');
    expect(casilla(primero)).not.toBeNull();
    await pulsar('Cancelar');
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('los cambia de sitio, los duplica y los borra', async () => {
    await pulsar('Mover «Tiempo» antes');
    expect(panel.ordenar).toHaveBeenCalledWith([2, 1]);
    await pulsar('Duplicar «Tiempo»');
    const [id, copia] = panel.guardarCalendario.mock.lastCall!;
    expect([id, copia.nombre, 'id' in copia]).toEqual([null, 'Tiempo (copia)', false]);
    await pulsar('Borrar «Palabras»');
    expect(panel.borrar).toHaveBeenCalledWith(1);
  });

  it('dice qué cuenta uno con filtros propios y si su proyecto está en la papelera', async () => {
    panel.calendarios.mockResolvedValue([
      { ...palabras, filtros: { proyecto: 1, plantilla: null, etiquetas: [3] } },
      { ...tiempo, filtros: { proyecto: 99, plantilla: null, etiquetas: [] } },
    ]);
    await pulsar('Mover «Tiempo» antes');
    expect(calendario(0).textContent).toContain('Solo: Novela · noche');
    expect(calendario(1).textContent).toContain('Su proyecto está en la papelera');
  });

  it('con la sesión ofuscada, las cifras de hoy no se leen', async () => {
    abierta.set({ ...SIN_SESION, situacion: 'activa', ofuscada: true });
    await esperar();
    await esperar();
    expect(casilla(hoy()).getAttribute('aria-label')).toBe('Hoy');
    casilla(hoy()).click();
    await esperar(150);
    expect(elemento().querySelector('app-detalle-dias dl')!.classList).toContain('ofuscado');
  });

  it('se pone al día al guardar lo escrito, sin hacerlo cada vez', async () => {
    const antes = panel.dias.mock.calls.length;
    const esperas = vi.spyOn(globalThis, 'setTimeout');
    guardado();
    guardado();
    const largas = esperas.mock.calls.filter(([, ms]) => ms === ESPERA_DEL_CALENDARIO);
    esperas.mockRestore();
    expect(largas).toHaveLength(1);
    // En vez de esperar, se hace ya lo que tocaría después.
    (largas[0][0] as () => void)();
    await esperar();
    expect(panel.dias.mock.calls.length).toBe(antes + 2);
  });
});
