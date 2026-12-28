import type { Mocked } from 'vitest';
import { atenderNumeros, girar, pasoDeRueda } from './numeros';
import { SonidoService } from './sonido.service';

/** Un campo de número con ese valor, en la página y con el foco. */
function campoCon(valor: string, limites: { min?: string; max?: string } = {}): HTMLInputElement {
  const campo = document.createElement('input');
  Object.assign(campo, { type: 'number', ...limites });
  campo.value = valor;
  document.body.append(campo);
  campo.focus();
  return campo;
}

describe('los números con la rueda', () => {
  afterEach(() => document.body.replaceChildren());

  it('el paso va con el tamaño del número', () => {
    const pasos = [0, 30, 99, 100, 500, 1_000, 100_000].map((valor) => pasoDeRueda(valor, 1));
    expect(pasos).toEqual([1, 1, 1, 10, 10, 100, 10_000]);
    expect(pasoDeRueda(100, -1)).toBe(1);
  });

  it('deja números redondos y no se sale de los límites', () => {
    expect(girar(campoCon('503'), 1)).toBe(510);
    expect(girar(campoCon('503'), -1)).toBe(500);
    expect(girar(campoCon('100'), -1)).toBe(99);
    expect(girar(campoCon('1', { min: '1' }), -1)).toBe(1);
    expect(girar(campoCon('59', { max: '59' }), 1)).toBe(59);
    expect(girar(campoCon('', { min: '1' }), 1)).toBe(1);
  });

  describe('en la página', () => {
    const sonido = { tocar: vi.fn() } as unknown as Mocked<SonidoService>;
    let dejar: () => void;
    const rueda = (campo: HTMLElement, deltaY: number, mas: WheelEventInit = {}) => {
      const suceso = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...mas });
      campo.dispatchEvent(suceso);
      return suceso.defaultPrevented;
    };

    beforeEach(() => {
      vi.useFakeTimers();
      sonido.tocar.mockReset();
      dejar = atenderNumeros(sonido);
    });
    afterEach(() => {
      dejar();
      vi.useRealTimers();
    });

    it('cambia y suena, y al parar avisa una sola vez', () => {
      const campo = campoCon('30');
      const cambio = vi.fn();
      campo.addEventListener('change', cambio);
      expect(rueda(campo, -100)).toBe(true);
      rueda(campo, -100);
      expect(campo.value).toBe('32');
      expect(sonido.tocar).toHaveBeenCalledTimes(2);
      expect(cambio).not.toHaveBeenCalled();
      vi.advanceTimersByTime(300);
      expect(cambio).toHaveBeenCalledTimes(1);
    });

    it('deja pasar la rueda si no se está en el campo o es la del zoom', () => {
      const campo = campoCon('30');
      expect(rueda(campo, -100, { ctrlKey: true })).toBe(false);
      campo.blur();
      expect(rueda(campo, -100)).toBe(false);
      expect(campo.value).toBe('30');
    });

    it('suena con las flechas del campo, pero no al escribir', () => {
      const campo = campoCon('30');
      campo.value = '305';
      campo.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      expect(sonido.tocar).not.toHaveBeenCalled();
      campo.value = '306';
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      expect(sonido.tocar).toHaveBeenCalledWith('numero', 3);
      campo.value = '305';
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      expect(sonido.tocar).toHaveBeenLastCalledWith('numero', 1);
    });
  });
});
