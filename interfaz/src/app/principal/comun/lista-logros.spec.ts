import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Logro } from '../../logros/tipos';
import { NucleoService, SIN_SESION } from '../../nucleo.service';
import { EN_SILENCIO, PreferenciasService } from '../../preferencias.service';
import { DatosService } from '../datos.service';
import { ListaLogros } from './lista-logros';

describe('ListaLogros', () => {
  const sesion = signal(SIN_SESION);
  const preferencias = signal(EN_SILENCIO);
  const datos = { logros: vi.fn<() => Promise<Logro[]>>() };
  const hito: Logro = {
    tipo: 'hito',
    valor: 500,
    momento: new Date(2026, 11, 24, 10, 5).getTime() / 1000,
    sesion: 7,
    proyecto: 'Novela',
    objetivo: null,
  };
  const delObjetivo: Logro = {
    ...hito,
    tipo: 'objetivo_meta',
    objetivo: { id: 3, nombre: 'Borrador', medida: 'avance', nombre_campo: null },
  };
  const ver = async (
    tipo: 'sesion' | 'objetivo' | 'dia',
    de: number | string,
    solo?: 'encendidos' | 'apagados',
  ) => {
    const pantalla = TestBed.createComponent(ListaLogros);
    pantalla.componentRef.setInput('tipo', tipo);
    pantalla.componentRef.setInput('de', de);
    pantalla.componentRef.setInput('solo', solo);
    await pantalla.whenStable();
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
    return pantalla.nativeElement as HTMLElement;
  };
  const filas = (elemento: HTMLElement) =>
    [...elemento.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());

  beforeEach(() => {
    sesion.set(SIN_SESION);
    preferencias.set(EN_SILENCIO);
    datos.logros.mockReset().mockResolvedValue([hito, delObjetivo]);
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: { sesion } },
        { provide: DatosService, useValue: datos },
        { provide: PreferenciasService, useValue: { actuales: preferencias } },
      ],
    });
  });

  it('dice de qué es cada uno, menos lo que ya se está viendo', async () => {
    expect(filas(await ver('sesion', 7))).toEqual([
      'Hito: 500 palabras 10:05',
      'Meta del objetivo: 500 palabras · Borrador 10:05',
    ]);
    expect(filas(await ver('dia', '2026-12-24'))[0]).toBe('Hito: 500 palabras · Novela 10:05');
    expect(filas(await ver('objetivo', 3))[1]).toMatch(
      /^Meta del objetivo: 500 palabras .*2026, 10:05$/,
    );
    expect(datos.logros).toHaveBeenLastCalledWith({ tipo: 'objetivo', id: 3 });
  });

  it('tapa los de la sesión ofuscada', async () => {
    sesion.set({ ...SIN_SESION, situacion: 'activa', numero: 7, ofuscada: true });
    expect((await ver('dia', '2026-12-24')).querySelectorAll('.ofuscado')).toHaveLength(2);
  });

  it('puede enseñar solo los de los grupos encendidos, o solo los apagados', async () => {
    datos.logros.mockResolvedValue([hito, { ...hito, tipo: 'racha_escritura', valor: 3 }]);
    preferencias.set({ ...EN_SILENCIO, logros_rachas: false });
    expect(filas(await ver('dia', '2026-12-24'))).toHaveLength(2);
    expect(filas(await ver('dia', '2026-12-24', 'encendidos'))).toEqual([
      'Hito: 500 palabras · Novela 10:05',
    ]);
    expect(filas(await ver('dia', '2026-12-24', 'apagados'))).toEqual([
      'Racha de escritura: 3 días escribiendo 10:05',
    ]);
  });

  it('sin ninguno no enseña nada', async () => {
    datos.logros.mockResolvedValue([]);
    expect((await ver('sesion', 7)).textContent.trim()).toBe('');
  });
});
