import { useEffect, useRef, useState } from 'react';
import { ColorType, createChart } from 'lightweight-charts';

/** Reads the chart palette from CSS tokens; no colour literals live here. */
export function readChartTokens() {
  const styles = getComputedStyle(document.documentElement);
  const read = (name) => styles.getPropertyValue(name).trim();
  return {
    up: read('--color-chart-up'),
    down: read('--color-chart-down'),
    grid: read('--color-chart-grid'),
    bg: read('--color-chart-bg'),
    muted: read('--color-text-muted'),
    text: read('--color-text-primary'),
  };
}

/**
 * Shared lightweight-charts lifecycle: one chart per mount, resize observer,
 * `data-theme` observer, disposal and StrictMode-safe cleanup.
 *
 * Callers own the series and crosshair subscriptions; the returned chartRef is
 * null until the first effect ran.
 */
export function useLightweightChart({
  containerRef,
  heightDesktop = 420,
  heightMobile = 300,
  tickMarkFormatter,
  priceFormatter,
}) {
  const chartRef = useRef(null);
  const [paletteVersion, setPaletteVersion] = useState(0);
  const tickRef = useRef(tickMarkFormatter);
  const priceRef = useRef(priceFormatter);
  tickRef.current = tickMarkFormatter;
  priceRef.current = priceFormatter;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const tokens = readChartTokens();
    const width = container.clientWidth || 600;
    const height =
      container.clientWidth && container.clientWidth < 768 ? heightMobile : heightDesktop;

    const chart = createChart(container, {
      width,
      height,
      layout: {
        background: { type: ColorType.Solid, color: tokens.bg },
        textColor: tokens.muted,
        fontFamily: "'Inter', system-ui, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { visible: false, color: tokens.grid },
        horzLines: { color: tokens.grid },
      },
      rightPriceScale: { borderVisible: false, entireTextOnly: true },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time) => tickRef.current?.(time),
      },
      localization: {
        priceFormatter: (price) => priceRef.current?.(price) ?? String(price),
      },
      handleScale: { axisPressedMouseMove: false },
      autoSize: false,
    });

    chartRef.current = chart;

    const resize = () => {
      if (!chartRef.current) return;
      const nextWidth = container.clientWidth;
      if (!nextWidth) return;
      chartRef.current.applyOptions({
        width: nextWidth,
        height: nextWidth < 768 ? heightMobile : heightDesktop,
      });
    };

    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resize);
      observer.observe(container);
    }

    return () => {
      observer?.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [containerRef, heightDesktop, heightMobile]);

  // Child effects run before ThemeProvider writes `data-theme`, so observe the
  // attribute instead of reading React context.
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver(() => setPaletteVersion((value) => value + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!chartRef.current) return;
    const tokens = readChartTokens();
    chartRef.current.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: tokens.bg },
        textColor: tokens.muted,
      },
      grid: { horzLines: { color: tokens.grid } },
    });
  }, [paletteVersion]);

  return { chartRef, paletteVersion };
}
