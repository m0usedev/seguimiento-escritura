-- Una etiqueta puede ser de un proyecto. Vacío: es general, como todas las de antes.
--
-- El nombre ya no es único en toda la tabla, y eso SQLite no deja cambiarlo: hay que crear
-- la tabla otra vez y copiarla. Los números no cambian, así que nadie pierde sus etiquetas.
CREATE TABLE etiqueta_nueva (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  color TEXT,
  borrado_en TEXT,
  proyecto_id INTEGER REFERENCES proyecto(id) ON DELETE CASCADE
);
INSERT INTO etiqueta_nueva (id, nombre, color, borrado_en)
SELECT id, nombre, color, borrado_en FROM etiqueta;
DROP TABLE etiqueta;
ALTER TABLE etiqueta_nueva RENAME TO etiqueta;

CREATE UNIQUE INDEX etiqueta_general ON etiqueta (nombre) WHERE proyecto_id IS NULL;
CREATE UNIQUE INDEX etiqueta_de_proyecto ON etiqueta (proyecto_id, nombre)
  WHERE proyecto_id IS NOT NULL;
