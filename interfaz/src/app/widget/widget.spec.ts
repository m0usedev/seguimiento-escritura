import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, SIN_SESION, VistaSesion } from '../nucleo.service';
import { Widget } from './widget';

describe('Widget', () => {
  const sesion = signal<VistaSesion>(SIN_SESION);
  const nucleo = {
    sesion,
    conectar: vi.fn(),
    iniciar: vi.fn(),
    finalizar: vi.fn(),
    abrirPrincipal: vi.fn(),
  };
  let pantalla: ComponentFixture<Widget>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const boton = () => elemento().querySelector<HTMLButtonElement>('button.sesion')!;
  const texto = (selector: string) =>
    elemento().querySelector(selector)!.textContent!.replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    vi.resetAllMocks();
    sesion.set(SIN_SESION);
    TestBed.configureTestingModule({ providers: [{ provide: NucleoService, useValue: nucleo }] });
    pantalla = TestBed.createComponent(Widget);
    await pantalla.whenStable();
  });

  it('sin sesión pone «No contando» y ofrece iniciar', async () => {
    expect(texto('.estado')).toBe('No contando');
    boton().click();
    await pantalla.whenStable();
    expect(nucleo.iniciar).toHaveBeenCalledOnce();
    expect(nucleo.finalizar).not.toHaveBeenCalled();
  });

  it('en sesión enseña el avance en grande y ofrece finalizar', async () => {
    sesion.set({
      ...SIN_SESION,
      activa: true,
      contando: true,
      escritas: 1002,
      borradas: 2,
      avance: 1000,
      proyecto: { id: 1, nombre: 'Novela', color: '#1f6f5c' },
    });
    await pantalla.whenStable();
    expect(texto('strong')).toBe('1.000');
    expect(texto('.detalle')).toBe('1.002 escritas · 2 borradas');
    expect(texto('.estado')).toBe('Contando');
    expect(texto('.proyecto')).toBe('Novela');
    boton().click();
    await pantalla.whenStable();
    expect(nucleo.finalizar).toHaveBeenCalledOnce();
  });

  it('sin proyecto ofrece elegirlo en la ventana principal', async () => {
    expect(texto('.proyecto')).toBe('Elegir proyecto');
    elemento().querySelector<HTMLButtonElement>('button.proyecto')!.click();
    await pantalla.whenStable();
    expect(nucleo.abrirPrincipal).toHaveBeenCalledOnce();
  });

  it('avisa si el núcleo falla y deja volver a intentarlo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    nucleo.iniciar.mockRejectedValueOnce('No se puede escuchar');
    boton().click();
    await pantalla.whenStable();
    expect(texto('[role=alert]')).toBe('No se puede escuchar');
    expect(boton().disabled).toBe(false);
  });

  it('avisa si no se han podido guardar las palabras', async () => {
    sesion.set({ ...SIN_SESION, activa: true, fallo_al_guardar: true });
    await pantalla.whenStable();
    expect(texto('[role=alert]')).toContain('No se ha podido guardar');
  });
});
