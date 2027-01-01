-- Qué datos enseña el widget de cada objetivo, en qué orden y de qué forma.

-- Va aparte de `widget_objetivo` para no perder lo elegido al quitar el objetivo del widget.
-- Un objetivo sin filas aquí no enseña ningún dato: solo su barra
CREATE TABLE objetivo_dato_widget (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  dato TEXT NOT NULL,
  formato TEXT NOT NULL,
  orden INTEGER NOT NULL,
  PRIMARY KEY (objetivo_id, dato)
);

-- Los que ya existen siguen enseñando lo mismo que hasta ahora
INSERT INTO objetivo_dato_widget (objetivo_id, dato, formato, orden)
SELECT id, 'progreso', 'como_el_objetivo', 1 FROM objetivo
UNION ALL
SELECT id, 'hoy', 'frase', 2 FROM objetivo;
