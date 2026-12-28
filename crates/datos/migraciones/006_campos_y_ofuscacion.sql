-- Campos propios: datos que se apuntan a mano en cada sesión, como las páginas
CREATE TABLE campo (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  borrado_en TEXT,               -- en la papelera desde entonces, en UTC
  UNIQUE (proyecto_id, nombre)
);

-- Las etiquetas con las que sale. Sin ninguna, sale siempre
CREATE TABLE campo_etiqueta (
  campo_id INTEGER NOT NULL REFERENCES campo(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiqueta(id) ON DELETE CASCADE,
  PRIMARY KEY (campo_id, etiqueta_id)
);

-- Lo apuntado en cada sesión. Si se dejó vacío, no hay fila
CREATE TABLE sesion_campo (
  sesion_id INTEGER NOT NULL REFERENCES sesion(id) ON DELETE CASCADE,
  campo_id INTEGER NOT NULL REFERENCES campo(id) ON DELETE CASCADE,
  valor INTEGER NOT NULL CHECK (valor >= 0),
  PRIMARY KEY (sesion_id, campo_id)
);

-- Lo apuntado que cuenta: su sesión no está en la papelera
CREATE VIEW v_valor AS
SELECT sc.* FROM sesion_campo sc
JOIN sesion s ON s.id = sc.sesion_id AND s.borrado_en IS NULL;

-- Si la sesión empieza con sus datos desenfocados
ALTER TABLE plantilla ADD COLUMN ofuscar INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sesion ADD COLUMN ofuscar INTEGER NOT NULL DEFAULT 0;
