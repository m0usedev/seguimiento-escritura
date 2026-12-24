import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, VistaSesion } from '../nucleo.service';
import { Widget } from './widget';

describe('Widget', () => {
  const sesion = signal<VistaSesion>({ activa: false, contando: false, palabras: 0 });
  const nucleo = { sesion, conectar: vi.fn(), iniciar: vi.fn(), finalizar: vi.fn() };
  let pantalla: ComponentFixture<Widget>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const boton = () => elemento().querySelector('button')!;

  beforeEach(async () => {
    vi.resetAllMocks();
    sesion.set({ activa: false, contando: false, palabras: 0 });
    TestBed.configureTestingModule({ providers: [{ provide: NucleoService, useValue: nucleo }] });
    pantalla = TestBed.createComponent(Widget);
    await pantalla.whenStable();
  });

  it('sin sesión pone «No contando» y ofrece iniciar', async () => {
    expect(elemento().textContent).toContain('No contando');
    boton().click();
    await pantalla.whenStable();
    expect(nucleo.iniciar).toHaveBeenCalledOnce();
    expect(nucleo.finalizar).not.toHaveBeenCalled();
  });

  it('en sesión enseña las palabras y ofrece finalizar', async () => {
    sesion.set({ activa: true, contando: true, palabras: 1234 });
    await pantalla.whenStable();
    expect(elemento().querySelector('strong')!.textContent).toBe('1234');
    expect(elemento().querySelector('.estado')!.textContent!.trim()).toBe('Contando');
    boton().click();
    await pantalla.whenStable();
    expect(nucleo.finalizar).toHaveBeenCalledOnce();
  });

  it('avisa si el núcleo falla y deja volver a intentarlo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    nucleo.iniciar.mockRejectedValueOnce('fallo');
    boton().click();
    await pantalla.whenStable();
    expect(elemento().querySelector('[role=alert]')).not.toBeNull();
    expect(boton().disabled).toBe(false);
  });
});
