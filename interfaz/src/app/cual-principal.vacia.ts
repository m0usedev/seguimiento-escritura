import { Component } from '@angular/core';

/**
 * Ocupa el sitio de la ventana principal al compilar el widget. Sin ella, el empaquetador
 * deja en el archivo del widget las partes de Angular que solo usa la principal.
 */
@Component({ selector: 'app-principal', template: '' })
export class Principal {}
