import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService } from '../nucleo.service';
import { SonidoService } from '../sonido.service';
import { ElegirObjetivos } from './elegir-objetivos';
import { Elegible, Elemento, ObjetivosDelWidget } from './objetivos-del-widget.service';

describe('ElegirObjetivos', () => {
  const lista = (...elegidos: number[]): Elegible[] =>
    [1, 2, 3, 4].map((id) => ({ id, nombre: `O${id}`, elegido: elegidos.includes(id) }));
  const servicio = {
    paraElegir: vi.fn<() => Promise<Elegible[]>>(),
    elegir: vi.fn<(elementos: Elemento[]) => Promise<void>>(),
    alCambiar: vi.fn<(accion: () => void) => Promise<() => void>>(),
  };
  const nucleo = { editar: vi.fn() };
  let pantalla: ComponentFixture<ElegirObjetivos>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const nombres = () => [...elemento().querySelectorAll('label')].map((l) => l.textContent!.trim());
  const asa = (nombre: string) =>
    elemento().querySelector<HTMLElement>(`[aria-label="Mover «${nombre}»"]`)!;
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };
  const tecla = async (nombre: string, key: string) => {
    asa(nombre).dispatchEvent(new KeyboardEvent('keydown', { key }));
    await esperar();
  };
  const puntero = async (nombre: string, tipo: string, clientY = 0) => {
    asa(nombre).dispatchEvent(new MouseEvent(tipo, { clientY, button: 0 }));
    await esperar();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    document.documentElement.classList.add('quieto');
    // Lo que no trae el navegador de las pruebas.
    HTMLElement.prototype.setPointerCapture = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    servicio.paraElegir.mockResolvedValue(lista(1, 2, 3));
    servicio.elegir.mockResolvedValue(undefined);
    servicio.alCambiar.mockResolvedValue(vi.fn());
    TestBed.configureTestingModule({
      providers: [
        { provide: ObjetivosDelWidget, useValue: servicio },
        { provide: NucleoService, useValue: nucleo },
        { provide: SonidoService, useValue: { tocar: vi.fn() } },
      ],
    });
    pantalla = TestBed.createComponent(ElegirObjetivos);
    document.body.append(elemento());
    await esperar();
  });

  afterEach(() => vi.restoreAllMocks());

  it('al marcar uno pasa al final de los elegidos, y al quitarlo, detrás', async () => {
    const casillas = () => elemento().querySelectorAll('input');
    casillas()[3].click();
    await esperar();
    expect(servicio.elegir).toHaveBeenLastCalledWith([1, 2, 3, 4]);
    casillas()[0].click();
    await esperar();
    expect(servicio.elegir).toHaveBeenLastCalledWith([2, 3, 4]);
    expect(nombres()).toEqual(['O2', 'O3', 'O4', 'O1']);
    // Solo se ordenan los elegidos.
    expect(asa('O1')).toBeNull();
  });

  it('se ordena con las flechas sin perder el foco ni salirse de los elegidos', async () => {
    asa('O2').focus();
    await tecla('O2', 'ArrowUp');
    expect(nombres()).toEqual(['O2', 'O1', 'O3', 'O4']);
    expect(servicio.elegir).toHaveBeenLastCalledWith([2, 1, 3]);
    expect(document.activeElement).toBe(asa('O2'));
    expect(elemento().querySelector('[role=status]')!.textContent).toBe('O2: puesto 1 de 3');
    await tecla('O2', 'ArrowUp');
    await tecla('O3', 'ArrowDown');
    expect(servicio.elegir).toHaveBeenCalledOnce();
  });

  it('se ordena arrastrando, y solo se guarda al soltar', async () => {
    await puntero('O1', 'pointerdown', 10);
    await puntero('O1', 'pointermove', 90);
    const filas = [...elemento().querySelectorAll('li')].map((fila) => fila.style.transform);
    // Se para en el último elegido, y los demás le hacen sitio.
    expect(filas).toEqual(['translateY(72px)', 'translateY(-36px)', 'translateY(-36px)', '']);
    expect(servicio.elegir).not.toHaveBeenCalled();
    await puntero('O1', 'pointerup', 90);
    expect(nombres()).toEqual(['O2', 'O3', 'O1', 'O4']);
    expect(servicio.elegir).toHaveBeenCalledWith([2, 3, 1]);
  });

  it('con Escape lo deja donde estaba', async () => {
    await puntero('O1', 'pointerdown', 10);
    await puntero('O1', 'pointermove', 90);
    await tecla('O1', 'Escape');
    await puntero('O1', 'pointerup', 90);
    expect(nombres()).toEqual(['O1', 'O2', 'O3', 'O4']);
    expect(servicio.elegir).not.toHaveBeenCalled();
  });

  it('el calendario se elige y se ordena como un objetivo más', async () => {
    const calendario = { id: null, nombre: 'Calendario', elegido: false };
    servicio.paraElegir.mockResolvedValue([...lista(1, 2), calendario]);
    servicio.alCambiar.mock.calls[0][0]();
    await esperar();
    [...elemento().querySelectorAll('input')].at(-1)!.click();
    await esperar();
    expect(servicio.elegir).toHaveBeenLastCalledWith([1, 2, null]);
    await tecla('Calendario', 'ArrowUp');
    expect(servicio.elegir).toHaveBeenLastCalledWith([1, null, 2]);
    expect(elemento().querySelector('.sin-ninguno')).toBeNull();
  });

  it('el lápiz de cada objetivo pide sus datos a la ventana principal', async () => {
    const calendario = { id: null, nombre: 'Calendario', elegido: true };
    servicio.paraElegir.mockResolvedValue([calendario, ...lista(1)]);
    servicio.alCambiar.mock.calls[0][0]();
    await esperar();
    // También los que no se ven. El calendario no tiene datos que elegir.
    const lapices = elemento().querySelectorAll<HTMLButtonElement>('.lapiz');
    expect(lapices.length).toBe(4);
    expect(lapices[1].getAttribute('aria-label')).toBe('Elegir qué datos de «O2» se ven');
    lapices[1].click();
    await esperar();
    expect(nucleo.editar).toHaveBeenCalledWith({ tipo: 'objetivo_en_widget', id: 2 });
  });

  it('sin objetivos lo dice, y el calendario se puede elegir', async () => {
    servicio.paraElegir.mockResolvedValue([{ id: null, nombre: 'Calendario', elegido: false }]);
    servicio.alCambiar.mock.calls[0][0]();
    await esperar();
    expect(nombres()).toEqual(['Calendario']);
    expect(elemento().querySelector('.sin-ninguno')).not.toBeNull();
  });

  it('se pone al día si cambian desde otro sitio', async () => {
    servicio.paraElegir.mockResolvedValue(lista(4));
    servicio.alCambiar.mock.calls[0][0]();
    await esperar();
    expect(elemento().querySelectorAll('.asa').length).toBe(1);
  });

  it('si no se puede guardar avisa y enseña lo que hay', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    servicio.elegir.mockRejectedValue('Disco lleno');
    await tecla('O2', 'ArrowUp');
    expect(elemento().querySelector('[role=alert]')!.textContent).toBe('Disco lleno');
    expect(nombres()).toEqual(['O1', 'O2', 'O3', 'O4']);
  });
});
