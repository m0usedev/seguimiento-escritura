import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EN_SILENCIO, PreferenciasService } from '../preferencias.service';
import { SonidoService } from '../sonido.service';
import { contar } from './frases-logro';
import { Logros } from './logros';
import { LogrosService } from './logros.service';
import { DIBUJOS, Logro, Tarjeta, TipoLogro } from './tipos';

const HITO: Logro = {
  tipo: 'hito',
  valor: 1500,
  momento: 0,
  sesion: 1,
  proyecto: 'Novela',
  objetivo: null,
};

describe('contar', () => {
  it('dice qué se ha logrado y cuánto', () => {
    expect(contar(HITO)).toEqual({ titulo: '1.500 palabras', detalle: 'Novela' });
    expect(contar({ ...HITO, tipo: 'meta_tiempo', valor: 90 })).toEqual({
      titulo: 'Meta de tiempo cumplida',
      detalle: '1 h 30 min · Novela',
    });
    const objetivo = { id: 3, nombre: 'Guion', medida: 'campo', nombre_campo: 'Páginas' } as const;
    // Lo de hoy puede salir de un reparto, con decimales.
    expect(contar({ ...HITO, tipo: 'objetivo_hoy', valor: 2.5, objetivo })).toEqual({
      titulo: 'Hecho lo de hoy',
      detalle: '3 páginas · Guion',
    });
  });

  it('los de serie dicen lo suyo, y el proyecto solo si es de él', () => {
    const de = (tipo: TipoLogro, valor: number) => contar({ ...HITO, tipo, valor }).detalle;
    expect(de('racha_objetivos', 10)).toBe('10 días con todo hecho');
    expect(de('semana_redonda', 1)).toBe('1 semana con todo hecho');
    expect(de('concentracion', 90)).toBe('1 h 30 min sin parar · Novela');
    expect(de('buen_ritmo', 1250)).toBe('1.250 palabras por hora · Novela');
    expect(de('record_dia', 2000)).toBe('2.000 palabras');
    expect(de('de_vuelta', 8)).toBe('Tras 8 días de descanso');
    expect(contar({ ...HITO, tipo: 'cifra_redonda', valor: 50000 })).toEqual({
      titulo: 'Cifra redonda',
      detalle: '50.000 palabras · Novela',
    });
  });

  it('ofuscado no dice ninguna cifra', () => {
    for (const tipo of Object.keys(DIBUJOS) as TipoLogro[]) {
      const { titulo, detalle } = contar({ ...HITO, tipo }, true);
      expect(titulo + detalle).not.toMatch(/\d/);
    }
  });
});

describe('Logros', () => {
  const logros = {
    alLlegar: vi.fn<(accion: () => void) => Promise<void>>(),
    recoger: vi.fn<() => Promise<Tarjeta[]>>(),
    medir: vi.fn<(alto: number) => Promise<void>>(),
    cerrar: vi.fn<() => Promise<boolean>>(),
  };
  const sonido = { tocar: vi.fn() };
  const tarjeta = (numero: number, mas: Partial<Tarjeta> = {}): Tarjeta => ({
    ...HITO,
    valor: numero * 100,
    numero,
    suena: false,
    sin_cifras: false,
    ...mas,
  });
  let pantalla: ComponentFixture<Logros>;
  const botones = () => [
    ...(pantalla.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
  ];
  const titulos = () => botones().map((boton) => boton.querySelector('strong')!.textContent);
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };
  const abrir = async (...llegan: Tarjeta[]) => {
    logros.recoger.mockResolvedValueOnce(llegan);
    pantalla = TestBed.createComponent(Logros);
    await pantalla.whenStable();
    await esperar();
  };

  beforeEach(() => {
    vi.resetAllMocks();
    logros.alLlegar.mockResolvedValue();
    logros.recoger.mockResolvedValue([]);
    logros.medir.mockResolvedValue();
    logros.cerrar.mockResolvedValue(true);
    document.documentElement.classList.add('quieto');
    TestBed.configureTestingModule({
      providers: [
        { provide: LogrosService, useValue: logros },
        { provide: SonidoService, useValue: sonido },
        {
          provide: PreferenciasService,
          useValue: { actuales: signal({ ...EN_SILENCIO, segundos_logro: 30 }) },
        },
      ],
    });
  });

  afterEach(() => {
    pantalla.destroy();
    document.documentElement.classList.remove('quieto');
  });

  it('enseña como mucho tres, y al irse una entra la que esperaba', async () => {
    await abrir(tarjeta(1, { suena: true }), tarjeta(2), tarjeta(3), tarjeta(4));
    expect(titulos()).toEqual(['100 palabras', '200 palabras', '300 palabras']);
    expect(logros.medir).toHaveBeenLastCalledWith(208);
    expect(sonido.tocar.mock.calls).toEqual([['hito', 1]]);

    botones()[0].click();
    await esperar();
    expect(titulos()).toEqual(['200 palabras', '300 palabras', '400 palabras']);
    expect(logros.cerrar).not.toHaveBeenCalled();
  });

  it('al irse la última cierra la ventana, salvo que hayan llegado más', async () => {
    await abrir(tarjeta(1));
    logros.cerrar.mockResolvedValueOnce(false);
    logros.recoger.mockResolvedValueOnce([tarjeta(2)]);
    botones()[0].click();
    await esperar();
    await esperar();
    expect(titulos()).toEqual(['200 palabras']);

    botones()[0].click();
    await esperar();
    expect(logros.cerrar).toHaveBeenCalledTimes(2);
    // Ya se está cerrando: lo que llegue ahora lo enseña otra ventana.
    const recogidas = logros.recoger.mock.calls.length;
    logros.alLlegar.mock.calls[0][0]();
    expect(logros.recoger).toHaveBeenCalledTimes(recogidas);
  });
});
