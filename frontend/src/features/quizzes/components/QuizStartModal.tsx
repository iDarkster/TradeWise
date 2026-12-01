import { AlertTriangle, Award, Clock, HelpCircle } from "lucide-react";
import { Button } from "../../../components/ui/Button.js";
import { Modal } from "../../../components/ui/Modal.js";
import type { LearnerLessonQuizSummary } from "../../../types/assessment.js";

interface QuizStartModalProps {
  isOpen: boolean;
  onClose: () => void;
  quiz: NonNullable<LearnerLessonQuizSummary["quiz"]>;
  xpAlreadyEarned: boolean;
  onConfirmStart: () => void;
  isStarting: boolean;
  error: string | null;
}

export function QuizStartModal({
  isOpen,
  onClose,
  quiz,
  xpAlreadyEarned,
  onConfirmStart,
  isStarting,
  error,
}: QuizStartModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Start Assessment: ${quiz.title}`}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isStarting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onConfirmStart}
            isLoading={isStarting}
          >
            Begin Attempt
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", fontSize: "var(--font-size-sm)" }}>
        {error && (
          <div style={{ color: "var(--p-red-500)", padding: "var(--space-2)", background: "rgba(239,68,68,0.08)", borderRadius: "var(--radius-sm)" }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Clock size={16} />
            <span>Time Limit: <strong>{Math.round(quiz.timeLimitSeconds / 60)} min</strong></span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <HelpCircle size={16} />
            <span>Questions: <strong>{quiz.questionCount}</strong></span>
          </div>
          <div>
            Passing Threshold: <strong>{quiz.passingScore}%</strong>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Award size={16} />
            <span>
              {xpAlreadyEarned
                ? "Lesson XP already earned"
                : quiz.xpReward > 0
                ? `Reward: +${quiz.xpReward} XP`
                : "No XP reward"}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: "var(--space-3)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.3)",
            display: "flex",
            gap: "var(--space-2)",
            alignItems: "flex-start",
          }}
        >
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2, color: "#d97706" }} />
          <div>
            <strong>Timer Policy:</strong> Once started, the countdown timer runs on the server and continues even if you refresh or close this tab. Your answers autosave as you select them. You have unlimited retakes.
          </div>
        </div>
      </div>
    </Modal>
  );
}
