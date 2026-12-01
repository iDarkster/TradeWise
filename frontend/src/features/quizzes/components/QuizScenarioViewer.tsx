import { useEffect, useRef } from "react";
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

  const { data: scenario, isLoading, isError } = useQuery({
    queryKey: ["learning", "attempt-scenario", attemptId, questionId],
    queryFn: () => learnerQuizApi.getAttemptQuestionScenario(attemptId, questionId),
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !scenario || scenario.candles.length === 0) return;

    try {
      const testCanvas = document.createElement("canvas");
      if (!testCanvas.getContext || !testCanvas.getContext("2d")) return;
    } catch {
      return;
    }

    try {
      const chart = createChart(container, {
        layout: {
          background: { type: ColorType.Solid, color: "#0f172a" },
          textColor: "#cbd5e1",
        },
        grid: {
          vertLines: { color: "rgba(148, 163, 184, 0.1)" },
          horzLines: { color: "rgba(148, 163, 184, 0.1)" },
        },
        width: container.clientWidth || 600,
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
        scenario.candles.map((c) => ({
          time: Math.floor(new Date(c.timestamp).getTime() / 1000) as Time,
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
          scenario.candles.map((c) => ({
            time: Math.floor(new Date(c.timestamp).getTime() / 1000) as Time,
            value: c.volume ?? 0,
            color: c.close >= c.open ? "rgba(0,179,134,0.35)" : "rgba(235,91,60,0.35)",
          })),
        );
      }

      chart.timeScale().fitContent();
      chartRef.current = chart;

      const handleResize = () => {
        if (containerRef.current && chartRef.current) {
          chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
        }
      };
      window.addEventListener("resize", handleResize);

      return () => {
        window.removeEventListener("resize", handleResize);
        chart.remove();
        chartRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, [scenario]);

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
      <div ref={containerRef} style={{ width: "100%", height: 280 }} />
    </div>
  );
}
