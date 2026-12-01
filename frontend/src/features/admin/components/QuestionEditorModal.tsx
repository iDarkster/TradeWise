import { useState } from "react";
import { Button } from "../../../components/ui/Button.js";
import { Input } from "../../../components/ui/Input.js";
import { Modal } from "../../../components/ui/Modal.js";
import type {
  AdminQuizQuestion,
  CreateQuestionInput,
} from "../../../types/assessment.js";

interface QuestionEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuestion?: AdminQuizQuestion | null;
  onSave: (input: CreateQuestionInput) => Promise<void>;
  isSubmitting?: boolean;
}

export function QuestionEditorModal({
  isOpen,
  onClose,
  initialQuestion,
  onSave,
  isSubmitting = false,
}: QuestionEditorModalProps) {
  const isEditing = Boolean(initialQuestion);

  const [questionText, setQuestionText] = useState(
    initialQuestion?.questionText ?? "",
  );
  const [points, setPoints] = useState(initialQuestion?.points ?? 5);
  const [explanation, setExplanation] = useState(
    initialQuestion?.explanation ?? "",
  );
  const [scenarioId, setScenarioId] = useState(
    initialQuestion?.scenarioId ?? "",
  );

  const initialOpts = initialQuestion?.options?.length === 4
    ? initialQuestion.options.map((o) => o.optionText)
    : ["", "", "", ""];
  const initialCorrectIdx = initialQuestion?.options?.findIndex((o) => o.isCorrect) ?? 0;

  const [options, setOptions] = useState<string[]>(initialOpts);
  const [correctIndex, setCorrectIndex] = useState<number>(
    initialCorrectIdx >= 0 ? initialCorrectIdx : 0,
  );
  const [error, setError] = useState<string | null>(null);

  const handleOptionChange = (idx: number, val: string) => {
    setOptions((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!questionText.trim()) {
      setError("Question text is required.");
      return;
    }

    if (points < 1) {
      setError("Points must be a positive integer.");
      return;
    }

    if (options.some((opt) => !opt.trim())) {
      setError("All 4 answer options must have text.");
      return;
    }

    try {
      await onSave({
        questionText: questionText.trim(),
        points: Number(points),
        explanation: explanation.trim() || null,
        scenarioId: scenarioId.trim() || null,
        options: options.map((optText, idx) => ({
          optionText: optText.trim(),
          isCorrect: idx === correctIndex,
          orderIndex: idx,
        })),
      });
      onClose();
    } catch (err) {
      setError((err as Error)?.message || "Failed to save question.");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Question" : "Add Single-Choice Question"}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSubmit}
            isLoading={isSubmitting}
          >
            {isEditing ? "Update Question" : "Add Question"}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        {error && (
          <div
            style={{
              padding: "var(--space-3)",
              borderRadius: "var(--radius-md)",
              backgroundColor: "rgba(239, 68, 68, 0.1)",
              color: "var(--p-red-500)",
              fontSize: "var(--font-size-sm)",
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label htmlFor="q-text" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
            Question Prompt *
          </label>
          <textarea
            id="q-text"
            rows={3}
            style={{
              width: "100%",
              padding: "var(--space-3)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-subtle)",
              fontFamily: "inherit",
              fontSize: "var(--font-size-sm)",
            }}
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder="Enter the question stem..."
            required
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "var(--space-3)" }}>
          <Input
            id="q-points"
            label="Points"
            type="number"
            min="1"
            max="1000"
            value={points}
            onChange={(e) => setPoints(Number(e.target.value))}
            required
          />
          <Input
            id="q-scenario"
            label="MarketScenario UUID (Optional)"
            value={scenarioId}
            onChange={(e) => setScenarioId(e.target.value)}
            placeholder="e.g. a1b2c3d4-e5f6-..."
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <span style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
            4 Answer Options (Select the 1 correct answer) *
          </span>
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "var(--space-2)",
                padding: "var(--space-2)",
                borderRadius: "var(--radius-md)",
                border:
                  correctIndex === idx
                    ? "1px solid var(--p-green-500)"
                    : "1px solid var(--border-subtle)",
                backgroundColor:
                  correctIndex === idx ? "rgba(0, 179, 134, 0.06)" : "transparent",
              }}
            >
              <input
                type="radio"
                name="correct-option"
                checked={correctIndex === idx}
                onChange={() => setCorrectIndex(idx)}
                aria-label={`Mark option ${idx + 1} as correct`}
              />
              <div style={{ flex: 1 }}>
                <Input
                  id={`q-option-${idx}`}
                  placeholder={`Option ${idx + 1}`}
                  value={options[idx] ?? ""}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  required
                />
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <label htmlFor="q-explanation" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
            Post-Submission Explanation (Optional)
          </label>
          <textarea
            id="q-explanation"
            rows={2}
            style={{
              width: "100%",
              padding: "var(--space-3)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-subtle)",
              fontFamily: "inherit",
              fontSize: "var(--font-size-sm)",
            }}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Explain why the correct answer is right (shown after submission)..."
          />
        </div>
      </form>
    </Modal>
  );
}
