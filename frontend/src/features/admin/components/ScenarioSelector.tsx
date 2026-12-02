import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart2, Search, X } from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Input } from "../../../components/ui/Input.js";
import { adminScenarioApi } from "../api/adminScenarioApi.js";

interface ScenarioSelectorProps {
  value: string;
  onChange: (scenarioId: string) => void;
  required?: boolean;
  label?: string;
}

export function ScenarioSelector({
  value,
  onChange,
  required = false,
  label = "Select Market Scenario",
}: ScenarioSelectorProps) {
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "scenarios", { page: 1, limit: 50, search }],
    queryFn: () =>
      adminScenarioApi.listScenarios({
        page: 1,
        limit: 50,
        search: search.trim() || undefined,
      }),
  });

  const scenarios = data?.scenarios ?? [];
  const selectedScenario = scenarios.find((s) => s.id === value);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <label style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
          {label} {required && <span style={{ color: "var(--p-red-500)" }}>*</span>}
        </label>
        <Link
          to="/admin/scenarios"
          style={{ fontSize: "var(--font-size-xs)", color: "var(--p-indigo-500)", textDecoration: "none" }}
        >
          Manage Scenarios &rarr;
        </Link>
      </div>

      {value && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--p-green-500)",
            backgroundColor: "rgba(0, 179, 134, 0.08)",
            fontSize: "var(--font-size-xs)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <BarChart2 size={14} style={{ color: "var(--p-green-500)" }} />
            <strong>{selectedScenario ? selectedScenario.name : `Selected (${value.slice(0, 8)}...)`}</strong>
            {selectedScenario && (
              <>
                <Badge variant="neutral">{selectedScenario.timeframe}</Badge>
                <Badge variant="info">{selectedScenario.candleCount} candles</Badge>
              </>
            )}
          </div>
          {!required && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label="Clear selected scenario"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--text-secondary)",
                display: "inline-flex",
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      <div style={{ position: "relative" }}>
        <Input
          placeholder="Search scenarios by name or timeframe..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search scenarios"
        />
      </div>

      <div
        role="listbox"
        aria-label="Available market scenarios"
        style={{
          maxHeight: 160,
          overflowY: "auto",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-md)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {isLoading ? (
          <div style={{ padding: "var(--space-3)", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" }}>
            Loading scenarios...
          </div>
        ) : scenarios.length === 0 ? (
          <div style={{ padding: "var(--space-3)", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 6 }}>
            <Search size={12} />
            <span>No scenarios found.</span>
          </div>
        ) : (
          scenarios.map((s) => {
            const isSelected = s.id === value;
            return (
              <button
                key={s.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => onChange(s.id)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "var(--space-2) var(--space-3)",
                  border: "none",
                  borderBottom: "1px solid var(--border-subtle)",
                  backgroundColor: isSelected ? "rgba(0, 179, 134, 0.1)" : "transparent",
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  fontSize: "var(--font-size-xs)",
                  color: "var(--text-primary)",
                }}
              >
                <span style={{ fontWeight: isSelected ? 600 : 500 }}>{s.name}</span>
                <span style={{ display: "inline-flex", gap: 4, flexShrink: 0 }}>
                  <Badge variant="neutral">{s.timeframe}</Badge>
                  <Badge variant="info">{s.candleCount} candles</Badge>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
