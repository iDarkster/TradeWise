import { useState } from "react";
import { Button } from "../../../components/ui/Button.js";
import { Input } from "../../../components/ui/Input.js";
import { Modal } from "../../../components/ui/Modal.js";
import { ContentBlockRenderer } from "../../learning/components/ContentBlockRenderer.js";
import type {
  AdminContentBlock,
  CalloutVariant,
  ContentBlockConfig,
  ContentBlockInput,
  ContentBlockType,
  ImageAspectRatio,
  VideoProvider,
} from "../../../types/learning.js";
import styles from "./ContentBlockEditorModal.module.css";

interface ContentBlockEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBlock?: AdminContentBlock | null;
  orderIndex: number;
  onSave: (block: ContentBlockInput) => Promise<void>;
  isSubmitting?: boolean;
}

export function ContentBlockEditorModal({
  isOpen,
  onClose,
  initialBlock,
  orderIndex,
  onSave,
  isSubmitting = false,
}: ContentBlockEditorModalProps) {
  const isEditing = Boolean(initialBlock);

  // Block type
  const [type, setType] = useState<ContentBlockType>(
    initialBlock?.type || "MARKDOWN",
  );

  // Markdown / instructions / code text
  const [markdownContent, setMarkdownContent] = useState<string>(
    initialBlock?.markdownContent || "",
  );

  // Markdown config
  const [leadParagraph, setLeadParagraph] = useState<boolean>(
    Boolean((initialBlock?.config as { leadParagraph?: boolean })?.leadParagraph),
  );

  // Image config
  const [imageUrl, setImageUrl] = useState<string>(
    (initialBlock?.config as { url?: string })?.url || "",
  );
  const [imageAltText, setImageAltText] = useState<string>(
    (initialBlock?.config as { altText?: string })?.altText || "",
  );
  const [imageCaption, setImageCaption] = useState<string>(
    (initialBlock?.config as { caption?: string })?.caption || "",
  );
  const [imageAspectRatio, setImageAspectRatio] = useState<ImageAspectRatio>(
    (initialBlock?.config as { aspectRatio?: ImageAspectRatio })?.aspectRatio || "16:9",
  );

  // Video config
  const [videoProvider, setVideoProvider] = useState<VideoProvider>(
    (initialBlock?.config as { provider?: VideoProvider })?.provider || "YOUTUBE",
  );
  const [videoEmbedUrl, setVideoEmbedUrl] = useState<string>(
    (initialBlock?.config as { embedUrl?: string })?.embedUrl || "",
  );
  const [videoTitle, setVideoTitle] = useState<string>(
    (initialBlock?.config as { title?: string })?.title || "",
  );
  const [videoMinutes, setVideoMinutes] = useState<number>(
    Math.round(
      Number((initialBlock?.config as { durationSeconds?: number })?.durationSeconds || 0) / 60,
    ) || 5,
  );

  // Callout config
  const [calloutVariant, setCalloutVariant] = useState<CalloutVariant>(
    (initialBlock?.config as { variant?: CalloutVariant })?.variant || "INFO",
  );
  const [calloutTitle, setCalloutTitle] = useState<string>(
    (initialBlock?.config as { title?: string })?.title || "",
  );

  // Code config
  const [codeLanguage, setCodeLanguage] = useState<string>(
    (initialBlock?.config as { language?: string })?.language || "javascript",
  );
  const [showLineNumbers, setShowLineNumbers] = useState<boolean>(
    (initialBlock?.config as { showLineNumbers?: boolean })?.showLineNumbers ?? true,
  );

  // Scenario config
  const [scenarioId, setScenarioId] = useState<string>(
    initialBlock?.scenarioId || "",
  );
  const [scenarioInteractive, setScenarioInteractive] = useState<boolean>(
    (initialBlock?.config as { interactive?: boolean })?.interactive ?? true,
  );
  const [scenarioInitialCandles, setScenarioInitialCandles] = useState<number>(
    (initialBlock?.config as { initialCandlesVisible?: number })?.initialCandlesVisible || 15,
  );
  const [scenarioShowVolume, setScenarioShowVolume] = useState<boolean>(
    (initialBlock?.config as { showVolume?: boolean })?.showVolume ?? true,
  );

  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let config: ContentBlockConfig | null = null;
    let finalScenarioId: string | null = null;

    if (type === "MARKDOWN") {
      if (!markdownContent.trim()) {
        setError("Markdown content cannot be empty.");
        return;
      }
      config = { leadParagraph };
    } else if (type === "IMAGE") {
      if (!imageUrl.trim().startsWith("https://")) {
        setError("Image URL must be a valid HTTPS URL.");
        return;
      }
      if (!imageAltText.trim()) {
        setError("Image alt text is required for accessibility.");
        return;
      }
      config = {
        url: imageUrl.trim(),
        altText: imageAltText.trim(),
        caption: imageCaption.trim() || undefined,
        aspectRatio: imageAspectRatio,
      };
    } else if (type === "VIDEO") {
      if (!videoEmbedUrl.trim().startsWith("https://")) {
        setError("Video embed URL must be a valid HTTPS URL.");
        return;
      }
      config = {
        provider: videoProvider,
        embedUrl: videoEmbedUrl.trim(),
        title: videoTitle.trim() || undefined,
        durationSeconds: videoMinutes > 0 ? videoMinutes * 60 : undefined,
      };
    } else if (type === "CALLOUT") {
      if (!markdownContent.trim()) {
        setError("Callout text content cannot be empty.");
        return;
      }
      config = {
        variant: calloutVariant,
        title: calloutTitle.trim() || undefined,
      };
    } else if (type === "CODE") {
      if (!markdownContent.trim()) {
        setError("Code snippet content cannot be empty.");
        return;
      }
      config = {
        language: codeLanguage.trim().toLowerCase(),
        showLineNumbers,
      };
    } else if (type === "SCENARIO") {
      if (!scenarioId.trim()) {
        setError("Scenario ID (UUID) is required for scenario blocks.");
        return;
      }
      finalScenarioId = scenarioId.trim();
      config = {
        interactive: scenarioInteractive,
        initialCandlesVisible: Number(scenarioInitialCandles) || 10,
        showVolume: scenarioShowVolume,
      };
    }

    const payload: ContentBlockInput = {
      ...(initialBlock?.id ? { id: initialBlock.id } : {}),
      type,
      orderIndex: initialBlock?.orderIndex ?? orderIndex,
      markdownContent: type === "IMAGE" || type === "VIDEO" ? null : markdownContent,
      config,
      scenarioId: finalScenarioId,
    };

    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setError((err as Error)?.message || "Failed to save content block.");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit ${type} Block` : "Add Content Block"}
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
          <button
            type="button"
            style={{
              background: "none",
              border: "none",
              fontSize: "var(--font-size-xs)",
              color: "var(--p-indigo-500)",
              cursor: "pointer",
            }}
            onClick={() => setShowPreview((prev) => !prev)}
          >
            {showPreview ? "Hide Preview" : "Show Live Preview"}
          </button>

          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSubmit} isLoading={isSubmitting}>
              {isEditing ? "Update Block" : "Add Block"}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className={styles.form}>
        {!isEditing && (
          <div>
            <span className={styles.label}>Select Block Type:</span>
            <div className={styles.typeSelectorRow}>
              {(["MARKDOWN", "IMAGE", "VIDEO", "CALLOUT", "CODE", "SCENARIO"] as ContentBlockType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={[styles.typeButton, type === t ? styles.typeButtonActive : ""].filter(Boolean).join(" ")}
                  onClick={() => setType(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* MARKDOWN block form */}
        {type === "MARKDOWN" && (
          <>
            <div className={styles.fieldGroup}>
              <label htmlFor="md-content" className={styles.label}>
                Markdown Content
              </label>
              <textarea
                id="md-content"
                className={styles.textarea}
                value={markdownContent}
                onChange={(e) => setMarkdownContent(e.target.value)}
                placeholder="Write lesson text in markdown (# headings, **bold**, *italic*, lists)..."
                rows={6}
              />
            </div>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={leadParagraph}
                onChange={(e) => setLeadParagraph(e.target.checked)}
                className={styles.checkbox}
              />
              <span>Style as lead introduction paragraph</span>
            </label>
          </>
        )}

        {/* IMAGE block form */}
        {type === "IMAGE" && (
          <>
            <div className={styles.fieldGroup}>
              <Input
                label="Image URL (HTTPS)"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://example.com/images/chart-pattern.png"
                required
              />
            </div>
            <div className={styles.fieldGroup}>
              <Input
                label="Alt Text (Required for accessibility)"
                value={imageAltText}
                onChange={(e) => setImageAltText(e.target.value)}
                placeholder="Diagram showing double bottom pattern at support"
                required
              />
            </div>
            <div className={styles.row2}>
              <Input
                label="Caption (Optional)"
                value={imageCaption}
                onChange={(e) => setImageCaption(e.target.value)}
                placeholder="Figure 1: Reversal confirmation"
              />
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Aspect Ratio</label>
                <select
                  className={styles.select}
                  value={imageAspectRatio}
                  onChange={(e) => setImageAspectRatio(e.target.value as ImageAspectRatio)}
                >
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="4:3">4:3 Standard</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="auto">Auto / Natural</option>
                </select>
              </div>
            </div>
          </>
        )}

        {/* VIDEO block form */}
        {type === "VIDEO" && (
          <>
            <div className={styles.row2}>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Video Provider</label>
                <select
                  className={styles.select}
                  value={videoProvider}
                  onChange={(e) => setVideoProvider(e.target.value as VideoProvider)}
                >
                  <option value="YOUTUBE">YouTube</option>
                  <option value="VIMEO">Vimeo</option>
                  <option value="EXTERNAL">External Embed</option>
                </select>
              </div>
              <Input
                label="Estimated Duration (min)"
                type="number"
                min="1"
                value={videoMinutes}
                onChange={(e) => setVideoMinutes(Number(e.target.value))}
              />
            </div>
            <div className={styles.fieldGroup}>
              <Input
                label="Embed URL (HTTPS)"
                value={videoEmbedUrl}
                onChange={(e) => setVideoEmbedUrl(e.target.value)}
                placeholder="https://www.youtube.com/embed/dQw4w9WgXcQ"
                required
              />
            </div>
            <div className={styles.fieldGroup}>
              <Input
                label="Video Title (Optional)"
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="Technical Analysis 101: Candlesticks"
              />
            </div>
          </>
        )}

        {/* CALLOUT block form */}
        {type === "CALLOUT" && (
          <>
            <div className={styles.row2}>
              <div className={styles.fieldGroup}>
                <label className={styles.label}>Callout Variant</label>
                <select
                  className={styles.select}
                  value={calloutVariant}
                  onChange={(e) => setCalloutVariant(e.target.value as CalloutVariant)}
                >
                  <option value="INFO">Information (Blue)</option>
                  <option value="TIP">Pro Tip (Green)</option>
                  <option value="WARNING">Risk Warning (Red)</option>
                  <option value="NOTE">Editorial Note (Neutral)</option>
                </select>
              </div>
              <Input
                label="Callout Title (Optional)"
                value={calloutTitle}
                onChange={(e) => setCalloutTitle(e.target.value)}
                placeholder="Key Takeaway"
              />
            </div>
            <div className={styles.fieldGroup}>
              <label htmlFor="callout-content" className={styles.label}>
                Callout Message
              </label>
              <textarea
                id="callout-content"
                className={styles.textarea}
                value={markdownContent}
                onChange={(e) => setMarkdownContent(e.target.value)}
                placeholder="Important warning or tip for the learner..."
                rows={4}
              />
            </div>
          </>
        )}

        {/* CODE block form */}
        {type === "CODE" && (
          <>
            <div className={styles.row2}>
              <Input
                label="Language"
                value={codeLanguage}
                onChange={(e) => setCodeLanguage(e.target.value)}
                placeholder="python, javascript, sql, json..."
              />
              <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: "var(--space-2)" }}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={showLineNumbers}
                    onChange={(e) => setShowLineNumbers(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span>Show Line Numbers</span>
                </label>
              </div>
            </div>
            <div className={styles.fieldGroup}>
              <label htmlFor="code-content" className={styles.label}>
                Code Snippet
              </label>
              <textarea
                id="code-content"
                className={[styles.textarea, styles.codeTextarea].join(" ")}
                value={markdownContent}
                onChange={(e) => setMarkdownContent(e.target.value)}
                placeholder="// Enter code snippet here..."
                rows={6}
              />
            </div>
          </>
        )}

        {/* SCENARIO block form */}
        {type === "SCENARIO" && (
          <>
            <div className={styles.fieldGroup}>
              <Input
                label="Scenario UUID"
                value={scenarioId}
                onChange={(e) => setScenarioId(e.target.value)}
                placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                required
              />
            </div>
            <div className={styles.row2}>
              <Input
                label="Initial Visible Candles"
                type="number"
                min="1"
                value={scenarioInitialCandles}
                onChange={(e) => setScenarioInitialCandles(Number(e.target.value))}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 8, justifyContent: "center" }}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={scenarioInteractive}
                    onChange={(e) => setScenarioInteractive(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span>Interactive Playback</span>
                </label>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={scenarioShowVolume}
                    onChange={(e) => setScenarioShowVolume(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span>Show Volume Histogram</span>
                </label>
              </div>
            </div>
            <div className={styles.fieldGroup}>
              <label htmlFor="scenario-instructions" className={styles.label}>
                Scenario Instructions (Optional)
              </label>
              <textarea
                id="scenario-instructions"
                className={styles.textarea}
                value={markdownContent}
                onChange={(e) => setMarkdownContent(e.target.value)}
                placeholder="Explain the exercise or market setup for the student..."
                rows={3}
              />
            </div>
          </>
        )}

        {error && <div className={styles.errorText}>{error}</div>}

        {/* Live Preview Section */}
        {showPreview && type !== "SCENARIO" && (
          <div className={styles.previewCard}>
            <div className={styles.previewTitle}>Live Preview</div>
            <ContentBlockRenderer
              type={type}
              markdownContent={markdownContent}
              config={
                type === "MARKDOWN"
                  ? { leadParagraph }
                  : type === "IMAGE"
                  ? { url: imageUrl, altText: imageAltText, caption: imageCaption, aspectRatio: imageAspectRatio }
                  : type === "VIDEO"
                  ? { provider: videoProvider, embedUrl: videoEmbedUrl, title: videoTitle, durationSeconds: videoMinutes * 60 }
                  : type === "CALLOUT"
                  ? { variant: calloutVariant, title: calloutTitle }
                  : type === "CODE"
                  ? { language: codeLanguage, showLineNumbers }
                  : null
              }
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
