import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import {
  AlertCircle,
  BarChart2,
  BookOpen,
  ChevronRight,
  Eye,
  Info,
  RotateCcw,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { learningApi } from "../api/learningApi.js";
import { MarkdownRenderer } from "./MarkdownRenderer.js";
import type {
  AnnotationType,
  ScenarioBlockConfig,
} from "../../../types/learning.js";
import styles from "./ScenarioChart.module.css";

interface ScenarioChartProps {
  lessonId: string;
  scenarioId: string;
  config?: ScenarioBlockConfig | null;
  instructions?: string | null;
}

export function ScenarioChart({
  lessonId,
  scenarioId,
  config,
  instructions,
}: ScenarioChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  const { data: scenario, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "scenario", lessonId, scenarioId],
    queryFn: () => learningApi.getLessonScenarioData(lessonId, scenarioId),
    staleTime: 5 * 60 * 1000,
  });

  const allCandles = useMemo(() => scenario?.candles ?? [], [scenario?.candles]);
  const totalCandles = allCandles.length;

  const initialCount = Math.min(
    config?.initialCandlesVisible ??
      scenario?.interaction.initialCandlesVisible ??
      totalCandles,
    totalCandles || 1,
  );

  const [userVisibleCount, setUserVisibleCount] = useState<number | null>(null);
  const visibleCount = userVisibleCount !== null ? userVisibleCount : initialCount;

  const showVolume =
    config?.showVolume ?? scenario?.interaction.showVolume ?? false;
  const isInteractive =
    config?.interactive ?? scenario?.interaction.interactive ?? true;

  // Active annotations for current visible candles
  const annotations = useMemo(
    () => config?.annotations ?? scenario?.annotations ?? [],
    [config?.annotations, scenario?.annotations],
  );

  // Active annotation for the currently reached candle
  const latestAnnotation = annotations.find(
    (a) => a.candleIndex === visibleCount - 1,
  );

  // Initialize and update chart
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container || totalCandles === 0) return;

    // Check if 2D canvas context is supported in this environment
    try {
      const testCanvas = document.createElement("canvas");
      const has2D = Boolean(testCanvas.getContext && testCanvas.getContext("2d"));
      if (!has2D) return;
    } catch {
      return;
    }

    try {
      const isDarkMode =
        document.documentElement.getAttribute("data-theme") === "dark";

      const chart = createChart(container, {
        width: container.clientWidth || 600,
        height: 380,
        layout: {
          background: {
            type: ColorType.Solid,
            color: isDarkMode ? "#12141a" : "#ffffff",
          },
          textColor: isDarkMode ? "#9a9da8" : "#555b6d",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        },
        grid: {
          vertLines: {
            color: isDarkMode ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.05)",
          },
          horzLines: {
            color: isDarkMode ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.05)",
          },
        },
        timeScale: {
          borderColor: isDarkMode ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)",
          timeVisible: true,
          secondsVisible: false,
        },
        rightPriceScale: {
          borderColor: isDarkMode ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)",
        },
      });

      chartInstanceRef.current = chart;

      // Add Candlestick Series
      const candlestickSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#00B386",
        downColor: "#EB4B3C",
        borderVisible: false,
        wickUpColor: "#00B386",
        wickDownColor: "#EB4B3C",
      });
      candlestickSeriesRef.current = candlestickSeries;

      // Add Volume Series if enabled
      let volumeSeries: ISeriesApi<"Histogram"> | null = null;
      if (showVolume) {
        volumeSeries = chart.addSeries(HistogramSeries, {
          priceFormat: { type: "volume" },
          priceScaleId: "",
        });
        volumeSeries.priceScale().applyOptions({
          scaleMargins: {
            top: 0.8,
            bottom: 0,
          },
        });
        volumeSeriesRef.current = volumeSeries;
      }

      // Responsive resize handling
      const handleResize = () => {
        if (container && chart) {
          chart.applyOptions({ width: container.clientWidth });
        }
      };

      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      return () => {
        resizeObserver.disconnect();
        chart.remove();
        chartInstanceRef.current = null;
        candlestickSeriesRef.current = null;
        volumeSeriesRef.current = null;
      };
    } catch {
      // Gracefully handle environments (like JSDOM unit tests) without full canvas support
    }
  }, [totalCandles, showVolume]);

  // Update data slice whenever visibleCount changes
  useEffect(() => {
    const candlestickSeries = candlestickSeriesRef.current;
    if (!candlestickSeries || allCandles.length === 0) return;

    try {
      const slice = allCandles.slice(0, visibleCount);
      let lastTime = 0;

      const candleData = slice.map((c, i) => {
        let t = Math.floor(new Date(c.timestamp).getTime() / 1000);
        if (isNaN(t) || t <= lastTime) {
          t = (lastTime || 1700000000) + (i + 1) * 60;
        }
        lastTime = t;

        return {
          time: t as Time,
          open: Number(c.open),
          high: Number(c.high),
          low: Number(c.low),
          close: Number(c.close),
        };
      });

      candlestickSeries.setData(candleData);

      // Volume slice
      if (volumeSeriesRef.current) {
        const volumeData = slice.map((c, i) => {
          const t = candleData[i].time;
          const isUp = Number(c.close) >= Number(c.open);
          return {
            time: t,
            value: Number(c.volume ?? 0),
            color: isUp ? "rgba(0, 179, 134, 0.35)" : "rgba(235, 75, 60, 0.35)",
          };
        });
        volumeSeriesRef.current.setData(volumeData);
      }

      // Markers for visible annotations
      const visibleAnnotations = annotations.filter(
        (a) => a.candleIndex < visibleCount,
      );

      const markers: SeriesMarker<Time>[] = visibleAnnotations.map((a) => {
        const targetCandle = candleData[a.candleIndex];
        const time = targetCandle ? targetCandle.time : candleData[0].time;
        const color = getAnnotationColor(a.type);
        const position = a.type === "BUY_SIGNAL" ? "belowBar" : "aboveBar";
        const shape =
          a.type === "BUY_SIGNAL"
            ? "arrowUp"
            : a.type === "SELL_SIGNAL"
            ? "arrowDown"
            : "circle";

        return {
          time,
          position,
          color,
          shape,
          text: a.text,
        };
      });

      if (markers.length > 0) {
        createSeriesMarkers(candlestickSeries, markers);
      }

      // Fit chart view
      chartInstanceRef.current?.timeScale().fitContent();
    } catch {
      // Ignore data-setting errors in headless environments
    }
  }, [allCandles, visibleCount, annotations]);

  if (isLoading) {
    return (
      <div className={styles.card}>
        <div className={styles.loadingContainer}>
          <BarChart2 size={32} className={styles.annotationIcon} />
          <p>Loading interactive scenario chart...</p>
        </div>
      </div>
    );
  }

  if (isError || !scenario) {
    return (
      <div className={styles.card}>
        <div className={styles.errorContainer}>
          <AlertCircle size={32} />
          <span className={styles.errorTitle}>Failed to load market scenario</span>
          <p>{(error as Error)?.message || "The scenario data could not be retrieved."}</p>
        </div>
      </div>
    );
  }

  const { metadata } = scenario;
  const effectiveInstructions = instructions || scenario.instructions;

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <div className={styles.titleRow}>
            <h4 className={styles.scenarioTitle}>{metadata.name}</h4>
            <div className={styles.badgeGroup}>
              <Badge variant={getDifficultyBadgeVariant(metadata.difficulty)}>
                {metadata.difficulty}
              </Badge>
              <Badge variant="neutral">{metadata.timeframe}</Badge>
              <Badge variant="info">{metadata.scenarioType.replace(/_/g, " ")}</Badge>
            </div>
          </div>
          {metadata.description && (
            <p className={styles.scenarioDesc}>{metadata.description}</p>
          )}
        </div>
      </div>

      {effectiveInstructions && (
        <div className={styles.instructionsBox}>
          <div className={styles.instructionsHeader}>
            <BookOpen size={16} />
            <span>Scenario Instructions</span>
          </div>
          <div className={styles.instructionsText}>
            <MarkdownRenderer content={effectiveInstructions} />
          </div>
        </div>
      )}

      <div className={styles.chartContainer} ref={chartContainerRef}>
        <div className={styles.chartCanvas} />
      </div>

      {latestAnnotation && (
        <div className={styles.annotationCallout}>
          <Info size={18} className={styles.annotationIcon} />
          <div className={styles.annotationText}>
            <strong>{formatAnnotationType(latestAnnotation.type)}:</strong>{" "}
            {latestAnnotation.text}
          </div>
        </div>
      )}

      {isInteractive && (
        <div className={styles.controlsBar}>
          <div className={styles.candleCounter}>
            <BarChart2 size={16} />
            <span>
              Candle {visibleCount} of {totalCandles}
            </span>
          </div>

          <div className={styles.buttonGroup}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUserVisibleCount(initialCount)}
              disabled={visibleCount === initialCount}
            >
              <RotateCcw size={14} style={{ marginRight: 4 }} />
              Reset
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setUserVisibleCount(totalCandles)}
              disabled={visibleCount === totalCandles}
            >
              <Eye size={14} style={{ marginRight: 4 }} />
              Show All
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                setUserVisibleCount(Math.min(visibleCount + 1, totalCandles))
              }
              disabled={visibleCount >= totalCandles}
            >
              <span>Next Candle</span>
              <ChevronRight size={14} style={{ marginLeft: 4 }} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function getDifficultyBadgeVariant(
  diff: string,
): "success" | "warning" | "danger" | "neutral" {
  switch (diff.toUpperCase()) {
    case "BEGINNER":
      return "success";
    case "INTERMEDIATE":
      return "warning";
    case "ADVANCED":
      return "danger";
    default:
      return "neutral";
  }
}

function getAnnotationColor(type?: AnnotationType): string {
  switch (type) {
    case "BUY_SIGNAL":
      return "#00B386";
    case "SELL_SIGNAL":
      return "#EB4B3C";
    case "SUPPORT":
      return "#5367FF";
    case "RESISTANCE":
      return "#EB4B3C";
    case "NOTE":
    default:
      return "#F5A623";
  }
}

function formatAnnotationType(type?: AnnotationType): string {
  switch (type) {
    case "BUY_SIGNAL":
      return "Buy Signal";
    case "SELL_SIGNAL":
      return "Sell Signal";
    case "SUPPORT":
      return "Support Level";
    case "RESISTANCE":
      return "Resistance Level";
    case "NOTE":
    default:
      return "Observation Note";
  }
}
