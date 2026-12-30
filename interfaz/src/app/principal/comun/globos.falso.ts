/**
 * El navegador de las pruebas no conoce los globos (`popover`). Aquí se abren y se cierran con
 * una clase.
 */
export function simularGlobos(): void {
  const { matches } = Element.prototype;
  Object.assign(HTMLElement.prototype, {
    showPopover(this: HTMLElement) {
      this.classList.add('abierto');
      // Si no se viera, no dejaría poner el foco dentro.
      this.style.display = 'block';
    },
    hidePopover(this: HTMLElement) {
      this.classList.remove('abierto');
      this.style.display = '';
    },
    matches(this: HTMLElement, selector: string) {
      return matches.call(this, selector === ':popover-open' ? '.abierto' : selector);
    },
  });
}
