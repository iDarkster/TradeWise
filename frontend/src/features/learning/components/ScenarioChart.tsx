import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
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
import { prepareCandlestickPreviewData } from "../../../components/charts/candlestickPreviewUtils.js";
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
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);

  const { data: scenario, isLoading, isError, error } = useQuery({
    queryKey: ["learning", "scenario", lessonId, scenarioId],
    queryFn: () => learningApi.getLessonScenarioData(lessonId, scenarioId),
    staleTime: 5 * 60 * 1000,
  });

  const prepared = useMemo(
    () => prepareCandlestickPreviewData(scenario?.candles ?? []),
    [scenario?.candles],
  );
  const validCandles = prepared.validCandles;
  const totalCandles = validCandles.length;

  const initialCount = Math.min(
    config?.initialCandlesVisible ??
      scenario?.interaction.initialCandlesVisible ??
      totalCandles,
    totalCandles || 1,
  );

  const [userVisibleCount, setUserVisibleCount] = useState<number | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const visibleCount = Math.min(
    userVisibleCount !== null ? userVisibleCount : initialCount,
    totalCandles || 1,
  );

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

  const applySeriesData = useCallback(() => {
    const chart = chartInstanceRef.current;
    const candlestickSeries = candlestickSeriesRef.current;
    if (!chart || !candlestickSeries || validCandles.length === 0) return;

    const slice = validCandles.slice(0, visibleCount);
    const candleData = slice.map((c) => ({
      time: c.timeSec as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    candlestickSeries.setData(candleData);

    if (volumeSeriesRef.current) {
      volumeSeriesRef.current.setData(
        slice.map((c) => ({
          time: c.timeSec as Time,
          value: c.volume,
          color:
            c.close >= c.open
              ? "rgba(0, 179, 134, 0.35)"
              : "rgba(235, 75, 60, 0.35)",
        })),
      );
    }

    const visibleAnnotations = annotations.filter(
      (a) => a.candleIndex < visibleCount,
    );
    const markers: SeriesMarker<Time>[] = visibleAnnotations.map((a) => {
      const targetCandle = candleData[a.candleIndex];
      const time = targetCandle ? targetCandle.time : candleData[0]!.time;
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

    if (markersPluginRef.current) {
      markersPluginRef.current.setMarkers(markers);
    } else if (markers.length > 0) {
      markersPluginRef.current = createSeriesMarkers(candlestickSeries, markers);
    }

    chart.timeScale().fitContent();
  }, [annotations, validCandles, visibleCount]);

  // Initialize chart once container has non-zero dimensions
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container || totalCandles === 0) return;

    // Gracefully skip canvas chart creation in JSDOM environments without 2D context
    try {
      const testCanvas = document.createElement("canvas");
      const has2D = Boolean(testCanvas.getContext && testCanvas.getContext("2d"));
      if (!has2D) return;
    } catch {
      return;
    }

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    const initChart = (width: number, height: number) => {
      if (chartInstanceRef.current || width <= 0) return;

      let chart: IChartApi | null = null;
      try {
        const isDarkMode =
          document.documentElement.getAttribute("data-theme") === "dark";

        chart = createChart(container, {
          width,
          height: height > 0 ? height : 380,
          layout: {
            background: {
              type: ColorType.Solid,
              color: isDarkMode ? "#12141a" : "#ffffff",
            },
            textColor: isDarkMode ? "#9a9da8" : "#555b6d",
            fontFamily:
              "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          },
          grid: {
            vertLines: {
              color: isDarkMode
                ? "rgba(255, 255, 255, 0.05)"
                : "rgba(0, 0, 0, 0.05)",
            },
            horzLines: {
              color: isDarkMode
                ? "rgba(255, 255, 255, 0.05)"
                : "rgba(0, 0, 0, 0.05)",
            },
          },
          timeScale: {
            borderColor: isDarkMode
              ? "rgba(255, 255, 255, 0.1)"
              : "rgba(0, 0, 0, 0.1)",
            timeVisible: true,
            secondsVisible: false,
          },
          rightPriceScale: {
            borderColor: isDarkMode
              ? "rgba(255, 255, 255, 0.1)"
              : "rgba(0, 0, 0, 0.1)",
          },
        });

        const candlestickSeries = chart.addSeries(CandlestickSeries, {
          upColor: "#00B386",
          downColor: "#EB4B3C",
          borderVisible: false,
          wickUpColor: "#00B386",
          wickDownColor: "#EB4B3C",
        });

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
        }

        chartInstanceRef.current = chart;
        candlestickSeriesRef.current = candlestickSeries;
        volumeSeriesRef.current = volumeSeries;
        markersPluginRef.current = createSeriesMarkers(candlestickSeries, []);

        applySeriesData();
        queueMicrotask(() => {
          if (!cancelled) setChartError(null);
        });
      } catch (err) {
        if (chart) {
          try {
            chart.remove();
          } catch {
            // Ignore cleanup errors after failed init
          }
        }
        chartInstanceRef.current = null;
        candlestickSeriesRef.current = null;
        volumeSeriesRef.current = null;
        markersPluginRef.current = null;
        const message =
          err instanceof Error
            ? `Failed to render scenario chart: ${err.message}`
            : "Failed to render scenario chart.";
        queueMicrotask(() => {
          if (!cancelled) setChartError(message);
        });
      }
    };

    const handleResize = () => {
      const el = chartContainerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight || 380;
      if (!chartInstanceRef.current) {
        if (w > 0) {
          initChart(w, h);
        }
        return;
      }
      if (w > 0) {
        chartInstanceRef.current.applyOptions({ width: w, height: h });
        chartInstanceRef.current.timeScale().fitContent();
      }
    };

    if (container.clientWidth > 0) {
      initChart(container.clientWidth, container.clientHeight || 380);
    }

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        handleResize();
      });
      resizeObserver.observe(container);
    }
    window.addEventListener("resize", handleResize);

    return () => {
      cancelled = true;
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
      if (chartInstanceRef.current) {
        chartInstanceRef.current.remove();
      }
      chartInstanceRef.current = null;
      candlestickSeriesRef.current = null;
      volumeSeriesRef.current = null;
      markersPluginRef.current = null;
    };
    // applySeriesData is invoked on init; subsequent updates run in the data effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalCandles, showVolume]);

  // Update data slice whenever visibleCount, validCandles, or annotations change
  useEffect(() => {
    if (!chartInstanceRef.current || !candlestickSeriesRef.current) return;
    let cancelled = false;
    try {
      applySeriesData();
      queueMicrotask(() => {
        if (!cancelled) setChartError(null);
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? `Failed to update scenario chart: ${err.message}`
          : "Failed to update scenario chart.";
      queueMicrotask(() => {
        if (!cancelled) setChartError(message);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [applySeriesData]);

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

      {prepared.issues.length > 0 && (
        <div className={styles.validationNotice} role="alert">
          <strong>Scenario data notice:</strong> {prepared.issues.join(" ")}
        </div>
      )}

      {chartError ? (
        <div className={styles.errorContainer} role="alert">
          <AlertCircle size={28} />
          <span className={styles.errorTitle}>Chart rendering error</span>
          <p>{chartError}</p>
        </div>
      ) : totalCandles === 0 ? (
        <div className={styles.errorContainer} role="status">
          <BarChart2 size={28} />
          <p>No valid candles available for this scenario.</p>
        </div>
      ) : (
        <div
          className={styles.chartContainer}
          ref={chartContainerRef}
          data-testid="scenario-chart-container"
        />
      )}

      {latestAnnotation && (
        <div className={styles.annotationCallout}>
          <Info size={18} className={styles.annotationIcon} />
          <div className={styles.annotationText}>
            <strong>{formatAnnotationType(latestAnnotation.type)}:</strong>{" "}
            {latestAnnotation.text}
          </div>
        </div>
      )}

      {isInteractive && totalCandles > 0 && (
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
