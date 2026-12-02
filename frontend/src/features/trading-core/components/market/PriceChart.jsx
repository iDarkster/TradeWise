import { useEffect, useMemo, useRef, useState } from 'react';
import { CandlestickSeries, LineSeries, LineStyle } from 'lightweight-charts';
import { readChartTokens, useLightweightChart } from '../charts/useLightweightChart.js';
import { CHART_RANGES } from '../../config/market.js';
import { useChart } from '../../hooks/market/index.js';
import { cn } from '../../lib/cn.js';
import { formatChartTick, formatChartTime, toChartTime } from '../../lib/chartTime.js';
import { formatNumber } from '../../lib/format.js';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { CandlesIcon, LineChartIcon } from '../ui/icons.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';

function toSeriesData(points, range) {
  return points
    .map((point) => ({ time: toChartTime(point.t, range), ...point }))
    .filter((point) => point.time !== null && Number.isFinite(Number(point.c)));
}

/**
 * Interactive price chart. lightweight-charts renders UTC, so every time value
 * is converted to IST by `toChartTime` before it reaches the library.
 *
 * The component is lazy-loaded by the detail page, so Explore never downloads
 * the charting bundle.
 */
export function PriceChart({
  instrumentId,
  name,
  marketState = 'closed',
  stale = false,
  className,
}) {
  const [range, setRange] = useState('1D');
  const [chartType, setChartType] = useState('line');
  const [hover, setHover] = useState(null);
  const containerRef = useRef(null);
  const seriesRef = useRef(null);
  const seriesChartRef = useRef(null);

  const query = useChart(instrumentId, range, { marketState });
  const data = query.data;
  const points = useMemo(() => data?.points ?? [], [data]);
  const summary = data?.summary ?? null;
  // While a new range loads, keepPreviousData leaves the previous range's
  // points on screen. They must be converted (and labelled) with the range they
  // actually belong to; using the requested range would reinterpret 5-minute
  // points as daily business days and produce duplicate chart times.
  const displayRange = data?.range ?? range;
  const displayLabel =
    CHART_RANGES.find((option) => option.id === displayRange)?.label ?? displayRange;
  // Read inside the chart's tick formatter, which outlives a range change.
  const rangeRef = useRef(displayRange);
  rangeRef.current = displayRange;

  // Shared lifecycle: chart creation, resize, theme observer and disposal.
  const { chartRef, paletteVersion } = useLightweightChart({
    containerRef,
    tickMarkFormatter: (time) => formatChartTick(time, rangeRef.current),
    priceFormatter: (price) => formatNumber(price, 2),
  });

  // Series: rebuilt when the type, the range or the data changes.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || points.length === 0) return undefined;

    if (seriesRef.current && seriesChartRef.current === chart) {
      chart.removeSeries(seriesRef.current);
    }
    seriesRef.current = null;
    seriesChartRef.current = null;

    const tokens = readChartTokens();
    const raise = Number(summary?.change ?? 0) >= 0;
    const seriesData = toSeriesData(points, displayRange);

    let series;
    if (chartType === 'candles') {
      series = chart.addSeries(CandlestickSeries, {
        upColor: tokens.up,
        downColor: tokens.down,
        borderUpColor: tokens.up,
        borderDownColor: tokens.down,
        wickUpColor: tokens.up,
        wickDownColor: tokens.down,
        priceLineVisible: false,
      });
      series.setData(
        seriesData.map((point) => ({
          time: point.time,
          open: Number(point.o),
          high: Number(point.h),
          low: Number(point.l),
          close: Number(point.c),
        })),
      );
    } else {
      series = chart.addSeries(LineSeries, {
        color: raise ? tokens.up : tokens.down,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerRadius: 4,
      });
      series.setData(seriesData.map((point) => ({ time: point.time, value: Number(point.c) })));
    }

    if (
      displayRange === '1D' &&
      data?.previousClose !== null &&
      data?.previousClose !== undefined
    ) {
      series.createPriceLine({
        price: Number(data.previousClose),
        color: tokens.muted,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Prev close',
      });
    }

    seriesRef.current = series;
    seriesChartRef.current = chart;
    chart.timeScale().fitContent();

    return () => {
      // A newer render replaces the series; unmount cleanup removes the chart.
    };
  }, [chartType, points, displayRange, data, summary, paletteVersion, chartRef]);

  // Crosshair legend: live values under the pointer, latest when it leaves.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return undefined;

    const handler = (param) => {
      const series = seriesRef.current;
      if (!param?.time || !series || !param.seriesData) {
        setHover(null);
        return;
      }
      const entry = param.seriesData.get(series);
      if (!entry) {
        setHover(null);
        return;
      }
      setHover({ time: param.time, entry });
    };

    chart.subscribeCrosshairMove(handler);
    return () => chart.unsubscribeCrosshairMove(handler);
  }, [chartType, points, displayRange, chartRef]);

  const lastPoint = points.at(-1);
  const legend = hover
    ? { time: hover.time, entry: hover.entry }
    : lastPoint
      ? {
          time: toChartTime(lastPoint.t, displayRange),
          entry:
            chartType === 'candles'
              ? {
                  open: Number(lastPoint.o),
                  high: Number(lastPoint.h),
                  low: Number(lastPoint.l),
                  close: Number(lastPoint.c),
                }
              : { value: Number(lastPoint.c) },
        }
      : null;

  const change = summary ? Number(summary.change) : null;
  const tone =
    change === null || change === 0
      ? 'text-muted'
      : change > 0
        ? 'text-success-text'
        : 'text-danger-text';

  return (
    <section
      aria-label={`${name ?? 'Instrument'} price chart`}
      className={cn('min-w-0 rounded-lg border border-default bg-surface p-4 sm:p-5', className)}
    >
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="radiogroup"
          aria-label="Chart range"
          className="flex min-w-0 gap-1 overflow-x-auto"
        >
          {CHART_RANGES.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={range === option.id}
              onClick={() => setRange(option.id)}
              className={cn(
                'min-h-[40px] shrink-0 rounded-xs px-3 text-body-s font-medium transition-colors md:min-h-0 md:h-8',
                range === option.id
                  ? 'bg-pill-selected text-primary'
                  : 'text-secondary hover:bg-hover hover:text-primary',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div
          role="radiogroup"
          aria-label="Chart type"
          className="flex shrink-0 items-center gap-1 self-start rounded-xs border border-default p-0.5 sm:self-auto"
        >
          <button
            type="button"
            role="radio"
            aria-checked={chartType === 'line'}
            aria-label="Line chart"
            onClick={() => setChartType('line')}
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center rounded-xs transition-colors',
              chartType === 'line'
                ? 'bg-pill-selected text-primary'
                : 'text-secondary hover:bg-hover',
            )}
          >
            <LineChartIcon />
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={chartType === 'candles'}
            aria-label="Candlestick chart"
            onClick={() => setChartType('candles')}
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center rounded-xs transition-colors',
              chartType === 'candles'
                ? 'bg-pill-selected text-primary'
                : 'text-secondary hover:bg-hover',
            )}
          >
            <CandlesIcon />
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {summary ? (
          <>
            <span className={cn('text-body-l font-semibold tabular-nums', tone)}>
              {change > 0 ? '+' : change < 0 ? '−' : ''}
              {formatNumber(Math.abs(change), 2)} (
              {formatNumber(Math.abs(Number(summary.changePercent ?? 0)), 2)}%)
            </span>
            <span className="text-body-s text-muted">· {displayLabel}</span>
          </>
        ) : (
          <span className="text-body-s text-muted">Summary unavailable</span>
        )}

        {stale || data?.isStale ? <Badge tone="warning">Delayed data</Badge> : null}
        {query.isFetching && data ? (
          <span aria-live="polite" className="text-caption text-muted">
            Updating…
          </span>
        ) : null}
      </div>

      {displayRange === '1D' && marketState !== 'open' && data?.sessionDate ? (
        <p className="mt-1 text-caption text-muted">Showing last session · {data.sessionDate}</p>
      ) : null}

      <div className="relative mt-3">
        <div
          ref={containerRef}
          data-testid="price-chart-canvas"
          aria-hidden={points.length === 0}
          className={cn(
            'h-[300px] w-full md:h-[420px]',
            points.length === 0 && 'pointer-events-none opacity-0',
          )}
        />

        {points.length > 0 && legend ? (
          <div className="pointer-events-none absolute left-2 top-2 rounded-xs bg-surface/90 px-2 py-1 text-caption text-primary backdrop-blur">
            <span className="tabular-nums">{formatChartTime(legend.time, displayRange)}</span>
            {chartType === 'candles' && 'open' in legend.entry ? (
              <span className="ml-2 tabular-nums text-secondary">
                O {formatNumber(legend.entry.open, 2)} H {formatNumber(legend.entry.high, 2)} L{' '}
                {formatNumber(legend.entry.low, 2)} C {formatNumber(legend.entry.close, 2)}
              </span>
            ) : (
              <span className="ml-2 tabular-nums text-secondary">
                {formatNumber(legend.entry.value ?? legend.entry.close, 2)}
              </span>
            )}
          </div>
        ) : null}

        {query.isPending ? (
          <div role="status" className="absolute inset-0">
            <span className="sr-only">Loading chart…</span>
            <Skeleton className="h-full w-full bg-surface-2/80" rounded="rounded-sm" />
          </div>
        ) : null}

        {!query.isPending && query.isError && points.length === 0 ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface"
          >
            <p className="text-body text-secondary">Chart data is unavailable right now.</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Retry
            </Button>
          </div>
        ) : null}

        {!query.isPending && !query.isError && points.length === 0 ? (
          <p className="absolute inset-0 flex items-center justify-center bg-surface text-body text-secondary">
            No chart data available for this range
          </p>
        ) : null}

        <p className="sr-only">
          {name ?? 'Instrument'} price chart, {range}, from{' '}
          {summary ? formatNumber(Number(summary.startPrice), 2) : 'unknown'} to{' '}
          {summary ? formatNumber(Number(summary.endPrice), 2) : 'unknown'}, change{' '}
          {summary ? formatNumber(Number(summary.change), 2) : 'unknown'}.
        </p>
      </div>

      {!query.isPending && query.isError && points.length > 0 ? (
        <div role="alert" className="mt-3 flex items-center gap-3 text-body-s">
          <span className="text-secondary">Could not refresh the chart.</span>
          <Button variant="text-link" size="sm" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : null}
    </section>
  );
}
