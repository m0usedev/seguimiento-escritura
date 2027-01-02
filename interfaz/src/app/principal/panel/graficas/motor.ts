/**
 * ECharts, solo con lo que se usa. Es la parte que más pesa de la ventana: la carga `lienzo.ts`, que
 * a su vez se carga con `@defer` cuando hay una gráfica a la vista.
 */
import { BarChart, HeatmapChart, LineChart, PieChart, ScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, VisualMapContinuousComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

// En SVG, y no en un `<canvas>`: se ve nítido con cualquier zoom y gasta menos memoria.
use([
  BarChart,
  LineChart,
  ScatterChart,
  PieChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  SVGRenderer,
]);

export type Motor = ReturnType<typeof init>;

export function crearMotor(elemento: HTMLElement, width: number, height: number): Motor {
  return init(elemento, null, { renderer: 'svg', width, height });
}
