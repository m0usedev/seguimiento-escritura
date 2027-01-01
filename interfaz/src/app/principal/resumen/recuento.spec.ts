import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SonidoService } from '../../sonido.service';
import { FichaSesion } from '../datos.service';
import { Recuento } from './recuento';

describe('Recuento', () => {
  const sonido = { tocar: vi.fn() };
  let pantalla: ComponentFixture<Recuento>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const visibles = () => elemento().querySelectorAll('.linea.visible').length;
  const total = () => elemento().querySelector('.total strong')!.textContent!.trim();

  beforeEach(async () => {
    vi.resetAllMocks();
    document.documentElement.classList.remove('quieto');
    TestBed.configureTestingModule({ providers: [{ provide: SonidoService, useValue: sonido }] });
    pantalla = TestBed.createComponent(Recuento);
    const ficha: Partial<FichaSesion> = {
      escritas: 620,
      borradas: 20,
      trabajado_s: 2560,
      avance: 600,
    };
    pantalla.componentRef.setInput('ficha', ficha);
    await pantalla.whenStable();
  });

  it('empieza sin enseñar las cifras, pero el lector de pantalla las tiene ya', () => {
    expect(visibles()).toBe(0);
    const texto = elemento().querySelector('.lector')!.textContent!.replace(/\s+/g, ' ');
    expect(texto).toContain('Escritas: 620. Borradas: 20. Minutos: 43. Avance: 600.');
  });

  it.each([
    ['un clic', () => new MouseEvent('click', { bubbles: true })],
    ['Intro', () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })],
    ['Escape', () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })],
  ])('%s lo completa al instante', async (_, suceso) => {
    document.body.dispatchEvent(suceso());
    await pantalla.whenStable();
    expect(visibles()).toBe(4);
    expect(total()).toBe('600');
  });

  it('con racha, es una línea más', async () => {
    pantalla.componentRef.setInput('racha', 12);
    document.body.click();
    await pantalla.whenStable();
    expect(visibles()).toBe(5);
    expect(elemento().querySelector('.lineas')!.textContent).toContain('Días seguidos escribiendo');
  });

  it('completado, ya no suena nada más', async () => {
    document.body.click();
    await new Promise((seguir) => setTimeout(seguir, 400));
    expect(sonido.tocar).not.toHaveBeenCalled();
  });
});
