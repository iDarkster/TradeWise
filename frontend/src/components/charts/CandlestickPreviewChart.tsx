import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from "lightweight-charts";
import {
  prepareCandlestickPreviewData,
  type PreviewCandle,
} from "./candlestickPreviewUtils.js";

interface CandlestickPreviewChartProps {
  candles: PreviewCandle[];
  height?: number;
  showVolume?: boolean;
}

export function CandlestickPreviewChart({
  candles,
  height = 300,
  showVolume = true,
}: CandlestickPreviewChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const prepared = useMemo(
    () => prepareCandlestickPreviewData(candles),
    [candles],
  );

  const hasRenderableCandles = prepared.validCandles.length > 0;

  // Create chart once when container is available and we have renderable candles.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !hasRenderableCandles) return;

    try {
      const testCanvas = document.createElement("canvas");
      if (!testCanvas.getContext || !testCanvas.getContext("2d")) return;
    } catch {
      return;
    }

    let chart: IChartApi | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let cancelled = false;

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        const nextWidth = containerRef.current.clientWidth;
        if (nextWidth > 0) {
          chartRef.current.applyOptions({ width: nextWidth });
        }
      }
    };

    try {
      chart = createChart(container, {
        layout: {
          background: { type: ColorType.Solid, color: "#0f172a" },
          textColor: "#cbd5e1",
        },
        grid: {
          vertLines: { color: "rgba(148, 163, 184, 0.1)" },
          horzLines: { color: "rgba(148, 163, 184, 0.1)" },
        },
        width: container.clientWidth || 600,
        height,
      });

      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#00b386",
        downColor: "#eb5b3c",
        borderVisible: false,
        wickUpColor: "#00b386",
        wickDownColor: "#eb5b3c",
      });

      let volSeries: ISeriesApi<"Histogram"> | null = null;
      if (showVolume) {
        volSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: "volume" },
          priceScaleId: "",
        });
        volSeries.priceScale().applyOptions({
          scaleMargins: { top: 0.8, bottom: 0 },
        });
      }

      chartRef.current = chart;
      candleSeriesRef.current = candleSeries;
      volumeSeriesRef.current = volSeries;
      queueMicrotask(() => {
        if (!cancelled) setRenderError(null);
      });

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          handleResize();
        });
        resizeObserver.observe(container);
      }
      window.addEventListener("resize", handleResize);
    } catch (err) {
      if (chart) {
        try {
          chart.remove();
        } catch {
          // Ignore cleanup errors after failed init
        }
      }
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      const message =
        err instanceof Error
          ? `Chart rendering failed: ${err.message}`
          : "Chart rendering failed.";
      queueMicrotask(() => {
        if (!cancelled) setRenderError(message);
      });
      return () => {
        cancelled = true;
      };
    }

    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
      if (chartRef.current) {
        chartRef.current.remove();
      }
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [hasRenderableCandles, height, showVolume]);

  // Update series data in place without recreating the chart instance.
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries || !hasRenderableCandles) return;

    let cancelled = false;

    try {
      candleSeries.setData(
        prepared.validCandles.map((c) => ({
          time: c.timeSec as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );

      if (showVolume && volumeSeriesRef.current) {
        volumeSeriesRef.current.setData(
          prepared.validCandles.map((c) => ({
            time: c.timeSec as Time,
            value: c.volume,
            color:
              c.close >= c.open
                ? "rgba(0, 179, 134, 0.35)"
                : "rgba(235, 91, 60, 0.35)",
          })),
        );
      }

      chart.timeScale().fitContent();
      queueMicrotask(() => {
        if (!cancelled) setRenderError(null);
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? `Chart update failed: ${err.message}`
          : "Chart update failed.";
      queueMicrotask(() => {
        if (!cancelled) setRenderError(message);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [hasRenderableCandles, prepared.validCandles, showVolume]);

  if (candles.length === 0) {
    return (
      <div
        role="status"
        style={{
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0f172a",
          color: "#94a3b8",
          borderRadius: "var(--radius-md)",
          fontSize: "var(--font-size-sm)",
          padding: "var(--space-4)",
          textAlign: "center",
        }}
      >
        Add at least one candle to preview the scenario chart.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      {prepared.issues.length > 0 && (
        <div
          role="alert"
          style={{
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "rgba(235, 91, 60, 0.12)",
            border: "1px solid rgba(235, 91, 60, 0.35)",
            color: "var(--p-red-500)",
            fontSize: "var(--font-size-xs)",
          }}
        >
          <strong>Chart validation notice:</strong>{" "}
          {prepared.issues.join(" ")}
        </div>
      )}

      {prepared.hasOutOfOrderTimestamps && (
        <div
          role="status"
          style={{
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "rgba(99, 102, 241, 0.1)",
            border: "1px solid rgba(99, 102, 241, 0.25)",
            color: "var(--text-secondary)",
            fontSize: "var(--font-size-xs)",
          }}
        >
          Note: Candles are displayed in chronological timestamp order in the preview.
        </div>
      )}

      {renderError ? (
        <div
          role="alert"
          style={{
            height,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "var(--space-2)",
            backgroundColor: "#0f172a",
            color: "#fca5a5",
            borderRadius: "var(--radius-md)",
            fontSize: "var(--font-size-sm)",
            padding: "var(--space-4)",
            textAlign: "center",
          }}
        >
          <strong>Unable to render candlestick preview</strong>
          <span>{renderError}</span>
        </div>
      ) : !hasRenderableCandles ? (
        <div
          role="alert"
          style={{
            height,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#0f172a",
            color: "#fca5a5",
            borderRadius: "var(--radius-md)",
            fontSize: "var(--font-size-sm)",
            padding: "var(--space-4)",
            textAlign: "center",
          }}
        >
          No valid candles available to render. Fix the validation errors above to view the chart.
        </div>
      ) : (
        <div
          ref={containerRef}
          data-testid="candlestick-preview-canvas-host"
          style={{
            width: "100%",
            height,
            borderRadius: "var(--radius-md)",
            overflow: "hidden",
          }}
        />
      )}
    </div>
  );
}
