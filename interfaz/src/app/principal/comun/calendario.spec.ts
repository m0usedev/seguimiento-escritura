import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SonidoService } from '../../sonido.service';
import { CampoFecha } from './campo-fecha';
import { simularGlobos } from './globos.falso';
import { Info } from './info';
import { diasDelMes, primeroDe } from '../../formato';
import { Mes, MesEnCuadricula } from './mes';

@Component({
  imports: [CampoFecha, Info, MesEnCuadricula],
  template: `
    <app-info texto="Para qué sirve" />
    <app-campo-fecha
      nombre="dia"
      [conHora]="true"
      valor="2026-12-24T09:05:00"
      maximo="2026-12-28T00:00:00"
    />
    <app-mes
      [arrastrable]="true"
      [mes]="mes"
      (mover)="movidos.push($event)"
      (pulsar)="pulsados.push($event.dia)"
    />
  `,
})
class Anfitrion {
  readonly fecha = viewChild.required(CampoFecha);
  readonly movidos: { uno: string; otro: string }[] = [];
  readonly pulsados: string[] = [];
  readonly mes: Mes = {
    primero: '2026-12-01',
    casillas: diasDelMes('2026-12-01').map((dia) => ({ dia, nombre: dia })),
  };
}

describe('El calendario', () => {
  const sonido = { tocar: vi.fn() };
  let pantalla: ComponentFixture<Anfitrion>;
  const buscar = <T extends HTMLElement>(selector: string) =>
    (pantalla.nativeElement as HTMLElement).querySelector<T>(selector)!;
  const pulsar = async (selector: string) => {
    buscar(selector).click();
    await pantalla.whenStable();
  };

  beforeEach(async () => {
    sonido.tocar.mockReset();
    simularGlobos();
    document.documentElement.classList.add('quieto');
    TestBed.configureTestingModule({
      providers: [{ provide: SonidoService, useValue: sonido }],
    });
    pantalla = TestBed.createComponent(Anfitrion);
    document.body.append(pantalla.nativeElement as HTMLElement);
    await pantalla.whenStable();
  });
  afterEach(() => {
    pantalla.destroy();
    vi.restoreAllMocks();
  });

  it('sabe los días de un mes', () => {
    expect(primeroDe('2028-02-17')).toBe('2028-02-01');
    expect(diasDelMes('2028-02-01')).toHaveLength(29);
  });

  it('el campo de fecha cambia el día y conserva la hora', async () => {
    await pulsar('app-campo-fecha > button');
    expect((document.activeElement as HTMLElement).dataset['dia']).toBe('2026-12-24');
    expect(buscar<HTMLButtonElement>('app-campo-fecha [data-dia="2026-12-29"]').disabled).toBe(
      true,
    );
    const cambio = vi.fn();
    buscar('app-campo-fecha').addEventListener('change', cambio);
    await pulsar('app-campo-fecha [data-dia="2026-12-20"]');
    expect(buscar<HTMLInputElement>('[name=dia]').value).toMatch(/^2026-12-20T09:05/);
    expect(cambio).toHaveBeenCalledTimes(1);
    expect(buscar('app-campo-fecha .globo').classList).not.toContain('abierto');
  });

  it('la explicación sale y se va', () => {
    const [boton, globo] = [buscar('app-info button'), buscar('app-info .globo')];
    boton.dispatchEvent(new Event('pointerenter'));
    expect(globo.classList).toContain('abierto');
    expect(boton.getAttribute('aria-describedby')).toBe(globo.id);
    boton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(globo.classList).not.toContain('abierto');
  });

  it('suena al pasar el ratón por los días, más agudo según avanza la semana', () => {
    const pasar = (dia: string, pointerType: string) => {
      const suceso = new MouseEvent('pointerenter');
      Object.assign(suceso, { pointerType });
      buscar(`:scope > app-mes [data-dia="${dia}"]`).dispatchEvent(suceso);
    };
    pasar('2026-12-07', 'mouse');
    pasar('2026-12-09', 'mouse');
    pasar('2026-12-10', 'touch');
    expect(sonido.tocar.mock.calls).toEqual([
      ['dia', 0],
      ['dia', 2],
    ]);
  });

  describe('al arrastrar', () => {
    const dia = (numero: string) => buscar(`:scope > app-mes [data-dia="2026-12-${numero}"]`);
    const puntero = (tipo: string, donde: EventTarget, x: number) =>
      donde.dispatchEvent(new MouseEvent(tipo, { bubbles: true, clientX: x, clientY: 0 }));
    const llevar = (de: string, a: string) => {
      Object.assign(document, { elementFromPoint: () => dia(a) });
      puntero('pointerdown', dia(de), 0);
      puntero('pointermove', window, 40);
    };

    it('cambia un día por otro, y soltar no cuenta como pulsar', () => {
      llevar('10', '12');
      expect(document.querySelector('.viajando')).not.toBeNull();
      expect(dia('12').classList).toContain('destino');
      puntero('pointerup', window, 40);
      expect(pantalla.componentInstance.movidos).toEqual([
        { uno: '2026-12-10', otro: '2026-12-12' },
      ]);
      expect(sonido.tocar.mock.calls.map(([nombre]) => nombre)).toEqual([
        'coger',
        'hueco',
        'soltar',
      ]);
    });

    it('un clic con el pulso movido sigue siendo un clic', () => {
      llevar('10', '10');
      puntero('pointerup', window, 40);
      dia('10').click();
      expect(pantalla.componentInstance.pulsados).toEqual(['2026-12-10']);
    });

    it('con Escape o en su sitio, no cambia nada', () => {
      llevar('10', '12');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(document.querySelector('.viajando')).toBeNull();
      llevar('10', '10');
      puntero('pointerup', window, 40);
      expect(pantalla.componentInstance.movidos).toEqual([]);
    });
  });
});
