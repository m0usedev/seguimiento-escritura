import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Logro } from '../../logros/tipos';
import { NucleoService, SIN_SESION } from '../../nucleo.service';
import { DatosService } from '../datos.service';
import { ListaLogros } from './lista-logros';

describe('ListaLogros', () => {
  const sesion = signal(SIN_SESION);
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
  const ver = async (tipo: 'sesion' | 'objetivo' | 'dia', de: number | string) => {
    const pantalla = TestBed.createComponent(ListaLogros);
    pantalla.componentRef.setInput('tipo', tipo);
    pantalla.componentRef.setInput('de', de);
    await pantalla.whenStable();
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
    return pantalla.nativeElement as HTMLElement;
  };
  const filas = (elemento: HTMLElement) =>
    [...elemento.querySelectorAll('li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());

  beforeEach(() => {
    sesion.set(SIN_SESION);
    datos.logros.mockReset().mockResolvedValue([hito, delObjetivo]);
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: { sesion } },
        { provide: DatosService, useValue: datos },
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

  it('sin ninguno no enseña nada', async () => {
    datos.logros.mockResolvedValue([]);
    expect((await ver('sesion', 7)).textContent.trim()).toBe('');
  });
});
