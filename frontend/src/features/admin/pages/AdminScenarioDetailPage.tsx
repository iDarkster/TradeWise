import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { CandlestickPreviewChart } from "../../../components/charts/CandlestickPreviewChart.js";
import {
  parseUtcTimestampMs,
  type PreviewCandle,
} from "../../../components/charts/candlestickPreviewUtils.js";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { Input } from "../../../components/ui/Input.js";
import { adminScenarioApi } from "../api/adminScenarioApi.js";
import type {
  AdminScenarioCandle,
  AdminScenarioDetail,
  ScenarioCandleInput,
  ScenarioDifficulty,
  UpdateScenarioInput,
} from "../../../types/learning.js";
import styles from "./AdminQuizDetailPage.module.css";

interface EditableCandleRow {
  localId: string;
  timestamp: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

function toInputDateTimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16);
}

function validateCandleRow(row: EditableCandleRow, idx: number): string | null {
  const tsMs = parseUtcTimestampMs(row.timestamp);
  if (!Number.isFinite(tsMs)) {
    return `Row ${idx + 1}: Invalid timestamp.`;
  }
  const open = Number(row.open);
  const high = Number(row.high);
  const low = Number(row.low);
  const close = Number(row.close);
  const volume = Number(row.volume);

  if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) {
    return `Row ${idx + 1}: Open, High, Low, and Close must be positive numbers.`;
  }
  if (high < Math.max(open, close)) {
    return `Row ${idx + 1}: High (${high}) must be >= max(Open, Close).`;
  }
  if (low > Math.min(open, close)) {
    return `Row ${idx + 1}: Low (${low}) must be <= min(Open, Close).`;
  }
  if (high < low) {
    return `Row ${idx + 1}: High (${high}) must be >= Low (${low}).`;
  }
  if (!Number.isInteger(volume) || volume < 0) {
    return `Row ${idx + 1}: Volume must be a non-negative integer.`;
  }
  return null;
}

function ScenarioMetadataForm({
  scenario,
  onSave,
  isSaving,
}: {
  scenario: AdminScenarioDetail;
  onSave: (input: UpdateScenarioInput) => void;
  isSaving: boolean;
}) {
  const [name, setName] = useState(scenario.name);
  const [description, setDescription] = useState(scenario.description);
  const [scenarioType, setScenarioType] = useState(scenario.scenarioType);
  const [difficulty, setDifficulty] = useState<ScenarioDifficulty>(
    scenario.difficulty,
  );
  const [timeframe, setTimeframe] = useState(scenario.timeframe);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name: name.trim(),
      description: description.trim(),
      scenarioType: scenarioType.trim(),
      difficulty,
      timeframe: timeframe.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className={styles.metaGrid}>
      <Input
        id="scenario-edit-name"
        label="Scenario Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <Input
        id="scenario-edit-type"
        label="Scenario Type"
        value={scenarioType}
        onChange={(e) => setScenarioType(e.target.value)}
        required
      />
      <Input
        id="scenario-edit-tf"
        label="Timeframe"
        value={timeframe}
        onChange={(e) => setTimeframe(e.target.value)}
        required
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <label htmlFor="scenario-edit-diff" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
          Difficulty
        </label>
        <select
          id="scenario-edit-diff"
          style={{
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--text-primary)",
            fontSize: "var(--font-size-sm)",
          }}
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as ScenarioDifficulty)}
        >
          <option value="BEGINNER">BEGINNER</option>
          <option value="INTERMEDIATE">INTERMEDIATE</option>
          <option value="ADVANCED">ADVANCED</option>
        </select>
      </div>

      <div className={styles.fullWidth} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <label htmlFor="scenario-edit-desc" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
          Description
        </label>
        <textarea
          id="scenario-edit-desc"
          rows={2}
          style={{
            width: "100%",
            padding: "var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-subtle)",
            fontFamily: "inherit",
            fontSize: "var(--font-size-sm)",
          }}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />
      </div>

      <div className={styles.fullWidth}>
        <Button type="submit" variant="primary" size="sm" isLoading={isSaving}>
          <Save size={14} style={{ marginRight: 6 }} />
          Save Metadata
        </Button>
      </div>
    </form>
  );
}

function CandleAuthoringPanel({
  scenario,
  onSaveCandles,
  isSaving,
  onValidationError,
  onPreviewChange,
}: {
  scenario: AdminScenarioDetail;
  onSaveCandles: (candles: ScenarioCandleInput[]) => void;
  isSaving: boolean;
  onValidationError: (msg: string | null) => void;
  onPreviewChange?: (candles: PreviewCandle[]) => void;
}) {
  const [rows, setRows] = useState<EditableCandleRow[]>(() =>
    scenario.candles.map((c: AdminScenarioCandle) => ({
      localId: c.id,
      timestamp: toInputDateTimeLocal(c.timestamp),
      open: String(c.open),
      high: String(c.high),
      low: String(c.low),
      close: String(c.close),
      volume: String(c.volume),
    })),
  );

  useEffect(() => {
    if (!onPreviewChange) return;
    onPreviewChange(
      rows.map((r, idx) => ({
        sequenceIndex: idx,
        timestamp: r.timestamp,
        open: Number(r.open),
        high: Number(r.high),
        low: Number(r.low),
        close: Number(r.close),
        volume: r.volume.trim() === "" ? 0 : Number(r.volume),
      })),
    );
  }, [rows, onPreviewChange]);

  const handleAddRows = (count: number) => {
    const lastRow = rows[rows.length - 1];
    const baseTime = lastRow
      ? parseUtcTimestampMs(lastRow.timestamp)
      : new Date("2026-01-01T09:15:00Z").getTime();
    const basePrice = lastRow ? Number(lastRow.close) || 100 : 100;

    const newRows: EditableCandleRow[] = [];
    for (let i = 0; i < count; i++) {
      const nextTs = new Date(
        (Number.isNaN(baseTime) ? Date.now() : baseTime) + (i + 1) * 15 * 60 * 1000,
      );
      newRows.push({
        localId: `new-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nextTs.toISOString().slice(0, 16),
        open: String(basePrice),
        high: String(basePrice + 2),
        low: String(Math.max(1, basePrice - 1)),
        close: String(basePrice + 1),
        volume: "1000",
      });
    }
    setRows((prev) => [...prev, ...newRows]);
    onValidationError(null);
  };

  const handleFieldChange = (
    idx: number,
    field: keyof EditableCandleRow,
    value: string,
  ) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)),
    );
  };

  const handleMove = (idx: number, dir: "up" | "down") => {
    const target = dir === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const copy = [...prev];
      const temp = copy[idx]!;
      copy[idx] = copy[target]!;
      copy[target] = temp;
      return copy;
    });
  };

  const handleRemove = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveAll = () => {
    const seenTimestamps = new Set<number>();
    for (let i = 0; i < rows.length; i++) {
      const err = validateCandleRow(rows[i]!, i);
      if (err) {
        onValidationError(err);
        return;
      }
      const tsSec = Math.floor(parseUtcTimestampMs(rows[i]!.timestamp) / 1000);
      if (seenTimestamps.has(tsSec)) {
        onValidationError(
          `Row ${i + 1}: Duplicate timestamp (${rows[i]!.timestamp} UTC). Each candle must have a unique timestamp.`,
        );
        return;
      }
      seenTimestamps.add(tsSec);
    }
    onValidationError(null);

    const payload: ScenarioCandleInput[] = rows.map((r, idx) => ({
      sequenceIndex: idx,
      timestamp: new Date(parseUtcTimestampMs(r.timestamp)).toISOString(),
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    }));

    onSaveCandles(payload);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--space-2)" }}>
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <Button variant="outline" size="sm" onClick={() => handleAddRows(1)}>
            <Plus size={14} style={{ marginRight: 4 }} />
            Add Candle
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleAddRows(5)}>
            <Plus size={14} style={{ marginRight: 4 }} />
            Add 5 Candles
          </Button>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={handleSaveAll}
          isLoading={isSaving}
        >
          <Save size={14} style={{ marginRight: 6 }} />
          Save Candles ({rows.length})
        </Button>
      </div>

      {rows.length === 0 ? (
        <p style={{ color: "var(--text-secondary)", textAlign: "center", padding: "var(--space-4)" }}>
          No candles yet. Use &ldquo;Add Candle&rdquo; or &ldquo;Add 5 Candles&rdquo; to author OHLCV bars.
        </p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--font-size-xs)" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border-subtle)", textAlign: "left", color: "var(--text-secondary)" }}>
                <th style={{ padding: "8px 6px" }}>#</th>
                <th style={{ padding: "8px 6px" }}>Timestamp (UTC)</th>
                <th style={{ padding: "8px 6px" }}>Open</th>
                <th style={{ padding: "8px 6px" }}>High</th>
                <th style={{ padding: "8px 6px" }}>Low</th>
                <th style={{ padding: "8px 6px" }}>Close</th>
                <th style={{ padding: "8px 6px" }}>Volume</th>
                <th style={{ padding: "8px 6px", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.localId} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <td style={{ padding: "6px" }}>
                    <Badge variant="neutral">{idx}</Badge>
                  </td>
                  <td style={{ padding: "6px" }}>
                    <input
                      type="datetime-local"
                      value={r.timestamp}
                      onChange={(e) => handleFieldChange(idx, "timestamp", e.target.value)}
                      aria-label={`Candle ${idx} timestamp`}
                      style={{ padding: "4px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}
                    />
                  </td>
                  <td style={{ padding: "6px" }}>
                    <input
                      type="number"
                      step="any"
                      value={r.open}
                      onChange={(e) => handleFieldChange(idx, "open", e.target.value)}
                      aria-label={`Candle ${idx} open`}
                      style={{ width: 78, padding: "4px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}
                    />
                  </td>
                  <td style={{ padding: "6px" }}>
                    <input
                      type="number"
                      step="any"
                      value={r.high}
                      onChange={(e) => handleFieldChange(idx, "high", e.target.value)}
                      aria-label={`Candle ${idx} high`}
                      style={{ width: 78, padding: "4px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}
                    />
                  </td>
                  <td style={{ padding: "6px" }}>
                    <input
                      type="number"
                      step="any"
                      value={r.low}
                      onChange={(e) => handleFieldChange(idx, "low", e.target.value)}
                      aria-label={`Candle ${idx} low`}
                      style={{ width: 78, padding: "4px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}
                    />
                  </td>
                  <td style={{ padding: "6px" }}>
                    <input
                      type="number"
                      step="any"
                      value={r.close}
                      onChange={(e) => handleFieldChange(idx, "close", e.target.value)}
                      aria-label={`Candle ${idx} close`}
                      style={{ width: 78, padding: "4px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}
                    />
                  </td>
                  <td style={{ padding: "6px" }}>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={r.volume}
                      onChange={(e) => handleFieldChange(idx, "volume", e.target.value)}
                      aria-label={`Candle ${idx} volume`}
                      style={{ width: 84, padding: "4px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}
                    />
                  </td>
                  <td style={{ padding: "6px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, "up")}
                      aria-label={`Move candle ${idx} up`}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={idx === rows.length - 1}
                      onClick={() => handleMove(idx, "down")}
                      aria-label={`Move candle ${idx} down`}
                      style={{ marginLeft: 4 }}
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => handleRemove(idx)}
                      aria-label={`Remove candle ${idx}`}
                      style={{ marginLeft: 4, color: "var(--p-red-500)" }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminScenarioDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [draftPreviewCandles, setDraftPreviewCandles] = useState<
    PreviewCandle[] | null
  >(null);

  const handlePreviewChange = useCallback((candles: PreviewCandle[]) => {
    setDraftPreviewCandles(candles);
  }, []);

  const { data: scenario, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "scenario", id],
    queryFn: () => adminScenarioApi.getScenario(id!),
    enabled: Boolean(id),
  });

  const showSuccess = (msg: string) => {
    setActionError(null);
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 4000);
  };

  const updateMetaMutation = useMutation({
    mutationFn: (input: UpdateScenarioInput) =>
      adminScenarioApi.updateScenario(id!, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "scenario", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "scenarios"] });
      showSuccess("Scenario metadata updated.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const replaceCandlesMutation = useMutation({
    mutationFn: (candles: ScenarioCandleInput[]) =>
      adminScenarioApi.replaceCandles(id!, candles),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "scenario", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "scenarios"] });
      showSuccess("Scenario candles saved and chart updated.");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminScenarioApi.deleteScenario(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "scenarios"] });
      navigate("/admin/scenarios");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  if (isLoading) {
    return <Card title="Loading scenario..."><p>Loading scenario details...</p></Card>;
  }

  if (isError || !scenario) {
    return (
      <Card title="Scenario Not Found">
        <p style={{ color: "var(--p-red-500)" }}>
          {(error as Error)?.message || "Could not load scenario."}
        </p>
        <Link to="/admin/scenarios">
          <Button variant="outline" size="sm">Back to Scenario Library</Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className={styles.container}>
      <nav aria-label="Breadcrumb">
        <Link to="/admin/scenarios" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Scenario Library</span>
        </Link>
      </nav>

      {actionError && <div className={styles.errorBanner}>{actionError}</div>}
      {actionSuccess && <div className={styles.successBanner}>{actionSuccess}</div>}

      <Card
        title={`Scenario: ${scenario.name}`}
        subtitle={`Timeframe: ${scenario.timeframe} • References: ${scenario.referenceCount} (${scenario.references.contentBlocks} lesson blocks, ${scenario.references.questions} quiz questions)`}
      >
        <div className={styles.actionsHeader}>
          <div className={styles.statusArea}>
            <Badge variant="neutral">{scenario.timeframe}</Badge>
            <Badge variant="info">{scenario.difficulty}</Badge>
            <Badge variant="success">{scenario.candles.length} candles</Badge>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (window.confirm(`Delete scenario "${scenario.name}"?`)) {
                deleteMutation.mutate();
              }
            }}
            isLoading={deleteMutation.isPending}
          >
            <Trash2 size={14} style={{ color: "var(--p-red-500)", marginRight: 4 }} />
            Delete Scenario
          </Button>
        </div>

        <ScenarioMetadataForm
          key={`${scenario.id}-${scenario.updatedAt}`}
          scenario={scenario}
          onSave={(input) => updateMetaMutation.mutate(input)}
          isSaving={updateMetaMutation.isPending}
        />
      </Card>

      <Card title="Chart Preview" subtitle="Live candlestick and volume preview (updates as you edit)">
        <CandlestickPreviewChart
          candles={draftPreviewCandles ?? scenario.candles}
          height={300}
          showVolume
        />
      </Card>

      <Card title="Candle Authoring" subtitle="Edit OHLCV bars, reorder sequence, or add multiple candles">
        <CandleAuthoringPanel
          key={`${scenario.id}-${scenario.candles.length}-${scenario.updatedAt}`}
          scenario={scenario}
          onSaveCandles={(candles) => replaceCandlesMutation.mutate(candles)}
          isSaving={replaceCandlesMutation.isPending}
          onValidationError={(msg) => setActionError(msg)}
          onPreviewChange={handlePreviewChange}
        />
      </Card>
    </div>
  );
}
