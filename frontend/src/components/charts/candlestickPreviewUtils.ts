export interface PreviewCandle {
  sequenceIndex: number;
  timestamp: string | Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | null;
}

export interface NormalizedPreviewCandle {
  sequenceIndex: number;
  timeSec: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PreparedChartData {
  validCandles: NormalizedPreviewCandle[];
  issues: string[];
  hasOutOfOrderTimestamps: boolean;
}

/**
 * Parses a timestamp consistently, treating timezone-naive ISO/datetime-local
 * strings (e.g. "2026-01-01T09:15") as UTC rather than local browser time.
 */
export function parseUtcTimestampMs(value: string | Date): number {
  if (value instanceof Date) {
    return value.getTime();
  }
  const trimmed = value.trim();
  if (!trimmed) return Number.NaN;
  const isNaiveIso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(
    trimmed,
  );
  return new Date(isNaiveIso ? `${trimmed}Z` : trimmed).getTime();
}

/**
 * Validates, normalizes, chronologically sorts, and deduplicates candle data
 * for Lightweight Charts without letting a single invalid row crash the chart.
 */
export function prepareCandlestickPreviewData(
  candles: PreviewCandle[],
): PreparedChartData {
  const issues: string[] = [];
  const validRows: NormalizedPreviewCandle[] = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const rowLabel = `Candle #${i + 1}`;
    const ms = parseUtcTimestampMs(c.timestamp);
    if (!Number.isFinite(ms)) {
      issues.push(`${rowLabel}: Invalid timestamp.`);
      continue;
    }

    const timeSec = Math.floor(ms / 1000);
    const { open, high, low, close } = c;
    if (
      ![open, high, low, close].every(
        (v) => typeof v === "number" && Number.isFinite(v) && v > 0,
      )
    ) {
      issues.push(`${rowLabel}: OHLC values must be finite positive numbers.`);
      continue;
    }

    if (high < Math.max(open, close)) {
      issues.push(`${rowLabel}: High (${high}) must be >= max(Open, Close).`);
      continue;
    }

    if (low > Math.min(open, close)) {
      issues.push(`${rowLabel}: Low (${low}) must be <= min(Open, Close).`);
      continue;
    }

    if (high < low) {
      issues.push(`${rowLabel}: High (${high}) must be >= Low (${low}).`);
      continue;
    }

    const volume = c.volume ?? 0;
    if (typeof volume !== "number" || !Number.isFinite(volume) || volume < 0) {
      issues.push(`${rowLabel}: Volume must be a non-negative number.`);
      continue;
    }

    validRows.push({
      sequenceIndex: c.sequenceIndex,
      timeSec,
      open,
      high,
      low,
      close,
      volume,
    });
  }

  let hasOutOfOrderTimestamps = false;
  for (let i = 1; i < validRows.length; i++) {
    if (validRows[i]!.timeSec < validRows[i - 1]!.timeSec) {
      hasOutOfOrderTimestamps = true;
      break;
    }
  }

  const chronologicallySorted = [...validRows].sort((a, b) =>
    a.timeSec !== b.timeSec
      ? a.timeSec - b.timeSec
      : a.sequenceIndex - b.sequenceIndex,
  );

  const uniqueCandles: NormalizedPreviewCandle[] = [];
  const seenTimes = new Set<number>();
  for (const row of chronologicallySorted) {
    if (seenTimes.has(row.timeSec)) {
      const iso = new Date(row.timeSec * 1000).toISOString().slice(0, 16);
      issues.push(
        `Duplicate timestamp (${iso} UTC): each candle must have a unique timestamp.`,
      );
      continue;
    }
    seenTimes.add(row.timeSec);
    uniqueCandles.push(row);
  }

  return {
    validCandles: uniqueCandles,
    issues,
    hasOutOfOrderTimestamps,
  };
}
