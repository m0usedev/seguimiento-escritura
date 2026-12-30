-- Días sueltos en los que sí se escribe, aunque no toque por su día de la semana. Salen al
-- mover el trabajo de un martes a un sábado, por ejemplo.
CREATE TABLE dia_escritura (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  dia TEXT NOT NULL,
  PRIMARY KEY (objetivo_id, dia)
);
