-- De qué día viene el trabajo que se ha llevado a otro. Así, al devolverlo al suyo, se le quita
-- al que lo tiene. Lo que no sale aquí es del propio día
CREATE TABLE objetivo_jornada (
  objetivo_id INTEGER NOT NULL REFERENCES objetivo(id) ON DELETE CASCADE,
  de TEXT NOT NULL,              -- el día del que era
  a TEXT NOT NULL,               -- el día en el que está
  jornadas INTEGER NOT NULL CHECK (jornadas > 0),
  PRIMARY KEY (objetivo_id, de, a),
  CHECK (de <> a)
);

-- Hasta ahora no se apuntaba. En los días con el trabajo de varios, se supone que viene de los
-- días libres más cercanos de ese objetivo, y cada libre solo puede haber dado el suyo
INSERT INTO objetivo_jornada (objetivo_id, de, a, jornadas)
SELECT objetivo_id, de, a, 1
  FROM (SELECT *, row_number() OVER (PARTITION BY objetivo_id, a ORDER BY lejos, de) AS turno
          FROM (SELECT e.objetivo_id, l.dia AS de, e.dia AS a, e.jornadas,
                       abs(julianday(l.dia) - julianday(e.dia)) AS lejos,
                       row_number() OVER (
                         PARTITION BY e.objetivo_id, l.dia
                         ORDER BY abs(julianday(l.dia) - julianday(e.dia)), e.dia
                       ) AS eleccion
                  FROM dia_escritura e
                  JOIN dia_libre l ON l.objetivo_id = e.objetivo_id AND l.dia <> e.dia
                 WHERE e.jornadas > 1)
         WHERE eleccion = 1)
 WHERE turno < jornadas;

-- «Devolver» dejaba en el otro día el trabajo que ya había vuelto al suyo: lo que no puede venir
-- de ningún día libre está contado dos veces
UPDATE dia_escritura
   SET jornadas = 1 + (SELECT count(*) FROM objetivo_jornada j
                        WHERE j.objetivo_id = dia_escritura.objetivo_id AND j.a = dia_escritura.dia)
 WHERE jornadas > 1;
