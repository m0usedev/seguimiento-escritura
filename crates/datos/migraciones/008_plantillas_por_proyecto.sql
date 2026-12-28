-- Cada proyecto tiene sus plantillas. Las que no son de ninguno son las generales, que sirven
-- de modelo: `origen_id` dice de cuál salió cada copia.
ALTER TABLE plantilla ADD COLUMN origen_id INTEGER REFERENCES plantilla(id) ON DELETE SET NULL;

-- Para que no falte ninguna, cada proyecto recibe una copia de todas las generales. Las que
-- ya tenían un proyecto fijo se quedan como suyas.
INSERT INTO plantilla (nombre, proyecto_id, origen_id, modo, al_salir, margen_salida_s,
  reanudar_al_volver, meta_minutos, meta_palabras, alarma_tiempo, alarma_palabras, sonido,
  volumen, sonido_palabras, meta_principal, interrumpir, palabras_por_hito, ofuscar)
SELECT g.nombre, p.id, g.id, g.modo, g.al_salir, g.margen_salida_s, g.reanudar_al_volver,
  g.meta_minutos, g.meta_palabras, g.alarma_tiempo, g.alarma_palabras, g.sonido, g.volumen,
  g.sonido_palabras, g.meta_principal, g.interrumpir, g.palabras_por_hito, g.ofuscar
FROM plantilla g CROSS JOIN proyecto p
WHERE g.proyecto_id IS NULL AND g.borrado_en IS NULL
ORDER BY p.id, g.id;

INSERT INTO plantilla_aplicacion (plantilla_id, aplicacion_id)
SELECT c.id, a.aplicacion_id
FROM plantilla c JOIN plantilla_aplicacion a ON a.plantilla_id = c.origen_id;

INSERT INTO plantilla_etiqueta (plantilla_id, etiqueta_id)
SELECT c.id, e.etiqueta_id
FROM plantilla c JOIN plantilla_etiqueta e ON e.plantilla_id = c.origen_id;

-- Si estaba elegida una general, ahora lo está su copia en el proyecto elegido.
UPDATE ajuste SET valor = (
  SELECT c.id FROM plantilla c JOIN ajuste a ON a.clave = 'proyecto_actual'
  WHERE c.origen_id = ajuste.valor AND c.proyecto_id = a.valor)
WHERE clave = 'plantilla_actual' AND EXISTS (
  SELECT 1 FROM plantilla c JOIN ajuste a ON a.clave = 'proyecto_actual'
  WHERE c.origen_id = ajuste.valor AND c.proyecto_id = a.valor);
