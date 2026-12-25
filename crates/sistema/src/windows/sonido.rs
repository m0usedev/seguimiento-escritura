//! Toca los sonidos que trae Windows, con el volumen que se elija.

use std::path::PathBuf;
use std::sync::Mutex;
use std::{env, fs};

use windows::core::PCWSTR;
use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FLAGS, SND_MEMORY, SND_NODEFAULT};

/// Los que se ofrecen: archivo y nombre. Son cortos y vienen con Windows 11.
const SONIDOS: [(&str, &str); 8] = [
    ("Alarm01", "Alarma 1"),
    ("Alarm03", "Alarma 2"),
    ("Alarm05", "Alarma 3"),
    ("Ring02", "Timbre 1"),
    ("Ring06", "Timbre 2"),
    ("chimes", "Campanas"),
    ("notify", "Aviso"),
    ("tada", "Fanfarria"),
];

/// El sonido que está sonando. Windows lo lee mientras suena, así que hay que conservarlo.
/// `Mutex` hace que dos hilos no puedan cambiarlo a la vez.
static SONANDO: Mutex<Vec<u8>> = Mutex::new(Vec::new());

/// Los sonidos que hay en este equipo, como parejas de archivo y nombre.
pub fn sonidos() -> Vec<(&'static str, &'static str)> {
    SONIDOS
        .into_iter()
        .filter(|(archivo, _)| ruta(archivo).is_some_and(|ruta| ruta.exists()))
        .collect()
}

/// Toca un sonido con un volumen de 0 a 100, sin esperar a que acabe. Si había otro
/// sonando, lo corta.
///
/// Si no se indica cuál o ya no existe, toca el primero que haya.
pub fn tocar(sonido: Option<&str>, volumen: u8) {
    let disponibles = sonidos();
    let elegido = disponibles
        .iter()
        .find(|(archivo, _)| Some(*archivo) == sonido)
        .or(disponibles.first());
    let Some(ruta) = elegido.and_then(|(archivo, _)| ruta(archivo)) else {
        return;
    };

    let Ok(mut datos) = fs::read(ruta) else {
        return;
    };
    bajar_volumen(&mut datos, volumen);

    let Ok(mut sonando) = SONANDO.lock() else {
        return;
    };
    // SAFETY: sin sonido, PlaySoundW calla el que hubiera. Después ya nadie lee los datos
    // antiguos y se pueden cambiar. Los nuevos siguen en `SONANDO` hasta la próxima vez.
    // Con SND_MEMORY se pasa el contenido del archivo en lugar de su nombre.
    unsafe {
        let _ = PlaySoundW(PCWSTR::null(), None, SND_FLAGS(0));
        *sonando = datos;
        let _ = PlaySoundW(
            PCWSTR(sonando.as_ptr().cast()),
            None,
            SND_MEMORY | SND_ASYNC | SND_NODEFAULT,
        );
    }
}

/// Corta el sonido que haya puesto `tocar`, si sigue sonando.
pub fn callar() {
    // El turno evita cortar a medias uno que se esté cambiando por otro.
    let Ok(_sonando) = SONANDO.lock() else {
        return;
    };
    // SAFETY: sin sonido, PlaySoundW solo calla el que hubiera.
    unsafe {
        let _ = PlaySoundW(PCWSTR::null(), None, SND_FLAGS(0));
    }
}

/// Dónde está un sonido de Windows.
fn ruta(archivo: &str) -> Option<PathBuf> {
    let windows = PathBuf::from(env::var_os("SystemRoot")?);
    Some(windows.join("Media").join(format!("{archivo}.wav")))
}

/// Baja el volumen de un WAV multiplicando cada muestra.
///
/// Un WAV es una lista de bloques: cuatro letras, un tamaño y el contenido. «fmt » dice
/// cómo son las muestras y «data» las lleva. Solo se tocan las de 16 bits, que son las de
/// Windows; con otras, suena a su volumen normal.
fn bajar_volumen(datos: &mut [u8], volumen: u8) {
    let volumen = i32::from(volumen.min(100));
    let mut posicion = 12;
    let mut de_16_bits = false;
    while posicion + 8 <= datos.len() {
        let nombre: [u8; 4] = datos[posicion..posicion + 4].try_into().unwrap_or_default();
        let tamano: [u8; 4] = datos[posicion + 4..posicion + 8]
            .try_into()
            .unwrap_or_default();
        let inicio = posicion + 8;
        let fin = inicio
            .saturating_add(u32::from_le_bytes(tamano) as usize)
            .min(datos.len());

        if &nombre == b"fmt " && fin - inicio >= 16 {
            de_16_bits = datos[inicio + 14] == 16 && datos[inicio + 15] == 0;
        } else if &nombre == b"data" && de_16_bits {
            for muestra in datos[inicio..fin].as_chunks_mut::<2>().0 {
                let valor = i32::from(i16::from_le_bytes(*muestra));
                let bajado = (valor * volumen / 100) as i16;
                *muestra = bajado.to_le_bytes();
            }
        }
        // Los bloques de tamaño impar llevan un byte de relleno.
        posicion = fin + (fin - inicio) % 2;
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    /// Un WAV mínimo con dos muestras.
    fn wav(bits: u8, muestras: [i16; 2]) -> Vec<u8> {
        let mut datos = b"RIFF\0\0\0\0WAVEfmt \x10\0\0\0".to_vec();
        datos.extend([1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, bits, 0]);
        datos.extend(b"data\x04\0\0\0");
        for muestra in muestras {
            datos.extend(muestra.to_le_bytes());
        }
        datos
    }

    #[test]
    fn baja_las_muestras_y_respeta_lo_demas() {
        let mut datos = wav(16, [1_000, -30_000]);
        bajar_volumen(&mut datos, 50);
        assert_eq!(datos, wav(16, [500, -15_000]));
        bajar_volumen(&mut datos, 0);
        assert_eq!(datos, wav(16, [0, 0]));
    }

    #[test]
    fn no_toca_lo_que_no_entiende() {
        let mut de_24 = wav(24, [1_000, 1_000]);
        bajar_volumen(&mut de_24, 50);
        assert_eq!(de_24, wav(24, [1_000, 1_000]));
        for mut roto in [vec![], b"RIFF".to_vec(), wav(16, [1, 1])[..30].to_vec()] {
            bajar_volumen(&mut roto, 50);
        }
    }
}
