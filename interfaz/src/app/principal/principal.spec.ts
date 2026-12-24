import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NucleoService, SIN_SESION, VistaSesion } from '../nucleo.service';
import { DatosService, Proyecto } from './datos.service';
import { Principal } from './principal';

describe('Principal', () => {
  const novela: Proyecto = {
    id: 1,
    nombre: 'Novela',
    color: '#1f6f5c',
    archivado: false,
    palabras_iniciales: 100,
    total: 1100,
  };
  const obsidian = { id: 5, nombre: 'Obsidian', ejecutable: 'Obsidian.exe', papel: 'escritura' };

  const sesion = signal<VistaSesion>(SIN_SESION);
  const nucleo = { sesion, conectar: vi.fn() };
  const datos = {
    proyectos: vi.fn(),
    crearProyecto: vi.fn(),
    editarProyecto: vi.fn(),
    archivarProyecto: vi.fn(),
    elegirProyecto: vi.fn(),
    anadirAMano: vi.fn(),
    aplicaciones: vi.fn(),
    programasAbiertos: vi.fn(),
    anadirAplicacion: vi.fn(),
    cambiarPapel: vi.fn(),
    quitarAplicacion: vi.fn(),
    copias: vi.fn(),
    copiarAhora: vi.fn(),
    cambiarCarpetaCopias: vi.fn(),
    elegirCarpeta: vi.fn(),
  };
  let pantalla: ComponentFixture<Principal>;

  const elemento = () => pantalla.nativeElement as HTMLElement;
  const boton = (texto: string) =>
    [...elemento().querySelectorAll('button')].find((b) => b.textContent!.trim() === texto)!;
  /** Espera a que terminen las peticiones encadenadas y se pinte el resultado. */
  const esperar = async () => {
    await new Promise((seguir) => setTimeout(seguir));
    await pantalla.whenStable();
  };
  const pulsar = async (texto: string) => {
    boton(texto).click();
    await esperar();
  };
  const rellenar = (nombre: string, valor: string) => {
    elemento().querySelector<HTMLInputElement>(`input[name=${nombre}]`)!.value = valor;
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    sesion.set(SIN_SESION);
    datos.proyectos.mockResolvedValue([novela]);
    datos.aplicaciones.mockResolvedValue([obsidian]);
    datos.programasAbiertos.mockResolvedValue([
      { nombre: 'Obsidian', ejecutable: 'OBSIDIAN.EXE' },
      { nombre: 'Bloc de notas', ejecutable: 'Notepad.exe' },
    ]);
    datos.copias.mockResolvedValue({ carpeta: 'D:\\copias', ultima: '2026-12-24', fallo: null });
    TestBed.configureTestingModule({
      providers: [
        { provide: NucleoService, useValue: nucleo },
        { provide: DatosService, useValue: datos },
      ],
    });
    pantalla = TestBed.createComponent(Principal);
    await esperar();
  });

  it('enseña los proyectos con su total', () => {
    expect(elemento().textContent).toContain('Novela');
    expect(elemento().textContent).toContain('1.100');
  });

  it('crea un proyecto con lo que se ha rellenado', async () => {
    await pulsar('Nuevo proyecto');
    rellenar('nombre', 'Cuentos');
    rellenar('iniciales', '250');
    await pulsar('Guardar');
    expect(datos.crearProyecto).toHaveBeenCalledWith({
      nombre: 'Cuentos',
      color: '#1f6f5c',
      palabras_iniciales: 250,
    });
    expect(elemento().querySelector('form')).toBeNull();
  });

  it('conserva el formulario y explica el fallo si no se puede guardar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    datos.crearProyecto.mockRejectedValueOnce('Ya existe');
    await pulsar('Nuevo proyecto');
    rellenar('nombre', 'Novela');
    await pulsar('Guardar');
    expect(elemento().querySelector('[role=alert]')!.textContent).toContain('Ya existe');
    expect(elemento().querySelector('form')).not.toBeNull();
  });

  it('resta palabras a mano en un día', async () => {
    await pulsar('Añadir a mano');
    rellenar('dia', '2026-12-20');
    rellenar('palabras', '-50');
    await pulsar('Guardar');
    expect(datos.anadirAMano).toHaveBeenCalledWith(1, '2026-12-20', -50);
  });

  it('durante una sesión no deja cambiar de proyecto', async () => {
    sesion.set({ ...SIN_SESION, activa: true });
    await pantalla.whenStable();
    expect(boton('Usar este').disabled).toBe(true);
    expect(boton('Archivar').disabled).toBe(true);
    expect(elemento().textContent).toContain('Hay una sesión en marcha');
  });

  it('ofrece los programas abiertos que aún no están y los añade', async () => {
    await pulsar('Aplicaciones');
    expect(elemento().querySelectorAll('.programa').length).toBe(1);
    await pulsar('Añadir');
    expect(datos.anadirAplicacion).toHaveBeenCalledWith(
      { nombre: 'Bloc de notas', ejecutable: 'Notepad.exe' },
      'escritura',
    );
  });

  it('pide confirmación antes de quitar una aplicación', async () => {
    await pulsar('Aplicaciones');
    await pulsar('Quitar');
    expect(datos.quitarAplicacion).not.toHaveBeenCalled();
    await pulsar('Sí, quitar');
    expect(datos.quitarAplicacion).toHaveBeenCalledWith(5);
  });

  it('no cambia la carpeta de copias si se cancela', async () => {
    await pulsar('Copias');
    expect(elemento().textContent).toContain('24/12/2026');

    datos.elegirCarpeta.mockResolvedValueOnce(null);
    await pulsar('Cambiar carpeta');
    expect(datos.cambiarCarpetaCopias).not.toHaveBeenCalled();

    datos.elegirCarpeta.mockResolvedValueOnce('E:\\otra');
    await pulsar('Cambiar carpeta');
    expect(datos.cambiarCarpetaCopias).toHaveBeenCalledWith('E:\\otra');
  });
});
