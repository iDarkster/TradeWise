import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import { Badge } from "../../../components/ui/Badge.js";
import { prepareCandlestickPreviewData } from "../../../components/charts/candlestickPreviewUtils.js";
import { learnerQuizApi } from "../api/learnerQuizApi.js";

interface QuizScenarioViewerProps {
  attemptId: string;
  questionId: string;
}

export function QuizScenarioViewer({
  attemptId,
  questionId,
}: QuizScenarioViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);

  const { data: scenario, isLoading, isError } = useQuery({
    queryKey: ["learning", "attempt-scenario", attemptId, questionId],
    queryFn: () => learnerQuizApi.getAttemptQuestionScenario(attemptId, questionId),
    staleTime: 5 * 60 * 1000,
  });

  const prepared = useMemo(
    () => prepareCandlestickPreviewData(scenario?.candles ?? []),
    [scenario?.candles],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !scenario || prepared.validCandles.length === 0) return;

    try {
      const testCanvas = document.createElement("canvas");
      if (!testCanvas.getContext || !testCanvas.getContext("2d")) return;
    } catch {
      return;
    }

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    const initChart = (width: number) => {
      if (chartRef.current || width <= 0) return;

      let chart: IChartApi | null = null;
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
          width,
          height: 280,
        });

        const candleSeries = chart.addSeries(CandlestickSeries, {
          upColor: "#00b386",
          downColor: "#eb5b3c",
          borderVisible: false,
          wickUpColor: "#00b386",
          wickDownColor: "#eb5b3c",
        });

        candleSeries.setData(
          prepared.validCandles.map((c) => ({
            time: c.timeSec as Time,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          })),
        );

        if (scenario.interaction.showVolume) {
          const volSeries = chart.addSeries(HistogramSeries, {
            priceFormat: { type: "volume" },
            priceScaleId: "",
          });
          volSeries.priceScale().applyOptions({
            scaleMargins: { top: 0.8, bottom: 0 },
          });
          volSeries.setData(
            prepared.validCandles.map((c) => ({
              time: c.timeSec as Time,
              value: c.volume,
              color:
                c.close >= c.open
                  ? "rgba(0,179,134,0.35)"
                  : "rgba(235,91,60,0.35)",
            })),
          );
        }

        chart.timeScale().fitContent();
        chartRef.current = chart;
        queueMicrotask(() => {
          if (!cancelled) setChartError(null);
        });
      } catch (err) {
        if (chart) {
          try {
            chart.remove();
          } catch {
            // Ignore cleanup errors
          }
        }
        chartRef.current = null;
        const message =
          err instanceof Error
            ? `Failed to render quiz scenario chart: ${err.message}`
            : "Failed to render quiz scenario chart.";
        queueMicrotask(() => {
          if (!cancelled) setChartError(message);
        });
      }
    };

    const handleResize = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      if (!chartRef.current) {
        if (w > 0) initChart(w);
        return;
      }
      if (w > 0) {
        chartRef.current.applyOptions({ width: w });
        chartRef.current.timeScale().fitContent();
      }
    };

    if (container.clientWidth > 0) {
      initChart(container.clientWidth);
    }

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => handleResize());
      resizeObserver.observe(container);
    }
    window.addEventListener("resize", handleResize);

    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
      if (chartRef.current) {
        chartRef.current.remove();
      }
      chartRef.current = null;
    };
  }, [prepared.validCandles, scenario]);

  if (isLoading) {
    return (
      <div style={{ padding: "var(--space-4)", fontSize: "var(--font-size-sm)", color: "var(--text-secondary)" }}>
        Loading scenario chart...
      </div>
    );
  }

  if (isError || !scenario) {
    return null;
  }

  return (
    <div
      style={{
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--radius-md)",
        overflow: "hidden",
        marginBottom: "var(--space-4)",
      }}
    >
      <div
        style={{
          padding: "var(--space-2) var(--space-3)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid var(--border-subtle)",
          fontSize: "var(--font-size-xs)",
        }}
      >
        <strong>{scenario.metadata.name}</strong>
        <div style={{ display: "flex", gap: 6 }}>
          <Badge variant="neutral">{scenario.metadata.timeframe}</Badge>
          <Badge variant="info">{scenario.metadata.difficulty}</Badge>
        </div>
      </div>
      {chartError ? (
        <div
          role="alert"
          style={{
            padding: "var(--space-4)",
            fontSize: "var(--font-size-sm)",
            color: "var(--p-red-500)",
          }}
        >
          {chartError}
        </div>
      ) : prepared.validCandles.length === 0 ? (
        <div
          role="status"
          style={{
            padding: "var(--space-4)",
            fontSize: "var(--font-size-sm)",
            color: "var(--text-secondary)",
          }}
        >
          No valid candles available for this scenario.
        </div>
      ) : (
        <div
          ref={containerRef}
          data-testid="quiz-scenario-chart-container"
          style={{ width: "100%", height: 280 }}
        />
      )}
    </div>
  );
}
