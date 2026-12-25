-- Cada cuántas palabras hay un hito. Vacío: lo que digan los ajustes. Con 0 no hay ninguno.
ALTER TABLE plantilla ADD COLUMN palabras_por_hito INTEGER;
ALTER TABLE sesion ADD COLUMN palabras_por_hito INTEGER;

-- El sonido y el movimiento se eligen por separado para la ventana y para el widget. Cada
-- uno empieza con lo que ya se había elegido para los dos.
INSERT INTO ajuste (clave, valor)
SELECT nueva.clave, vieja.valor
FROM (
  SELECT 'sonido' AS antes, 'sonido_principal' AS clave
  UNION ALL SELECT 'sonido', 'sonido_widget'
  UNION ALL SELECT 'volumen', 'volumen_principal'
  UNION ALL SELECT 'volumen', 'volumen_widget'
  UNION ALL SELECT 'sonido_botones', 'botones_principal'
  UNION ALL SELECT 'sonido_botones', 'botones_widget'
  UNION ALL SELECT 'sonido_premios', 'recuento_principal'
  UNION ALL SELECT 'sonido_premios', 'premios_widget'
  UNION ALL SELECT 'sonido_hitos', 'hitos_widget'
  UNION ALL SELECT 'reducir_movimiento', 'reducir_movimiento_principal'
  UNION ALL SELECT 'reducir_movimiento', 'reducir_movimiento_widget'
) nueva
JOIN ajuste vieja ON vieja.clave = nueva.antes;

DELETE FROM ajuste WHERE clave IN ('sonido', 'volumen', 'sonido_botones', 'sonido_premios',
  'sonido_hitos', 'reducir_movimiento');
