import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Info,
  Lightbulb,
} from "lucide-react";
import { MarkdownRenderer } from "./MarkdownRenderer.js";
import { ScenarioChart } from "./ScenarioChart.js";
import type {
  CalloutBlockConfig,
  CalloutVariant,
  CodeBlockConfig,
  ContentBlockConfig,
  ContentBlockType,
  ImageBlockConfig,
  MarkdownBlockConfig,
  ScenarioBlockConfig,
  VideoBlockConfig,
} from "../../../types/learning.js";
import styles from "./ContentBlockRenderer.module.css";

interface ContentBlockRendererProps {
  type: ContentBlockType;
  markdownContent?: string | null;
  config?: ContentBlockConfig | null;
  scenarioId?: string | null;
  lessonId?: string;
}

export function ContentBlockRenderer({
  type,
  markdownContent,
  config,
  scenarioId,
  lessonId,
}: ContentBlockRendererProps) {
  switch (type) {
    case "MARKDOWN": {
      const mdConfig = config as MarkdownBlockConfig | null;
      return (
        <div className={styles.blockWrapper}>
          <MarkdownRenderer
            content={markdownContent || ""}
            isLead={mdConfig?.leadParagraph}
          />
        </div>
      );
    }

    case "CALLOUT": {
      const calloutConfig = config as CalloutBlockConfig | null;
      const variant: CalloutVariant = calloutConfig?.variant || "INFO";
      const title = calloutConfig?.title;

      return (
        <div
          className={[styles.callout, styles[`callout_${variant}`]].filter(Boolean).join(" ")}
          role="note"
        >
          <div className={styles.calloutIcon}>
            {getCalloutIcon(variant)}
          </div>
          <div className={styles.calloutContent}>
            {title && <div className={styles.calloutTitle}>{title}</div>}
            <div className={styles.calloutBody}>
              <MarkdownRenderer content={markdownContent || ""} />
            </div>
          </div>
        </div>
      );
    }

    case "IMAGE": {
      const imgConfig = config as ImageBlockConfig | null;
      if (!imgConfig?.url) return null;

      const aspectRatioStyle =
        imgConfig.aspectRatio && imgConfig.aspectRatio !== "auto"
          ? { aspectRatio: imgConfig.aspectRatio.replace(":", "/") }
          : undefined;

      return (
        <figure className={styles.imageFigure}>
          <div className={styles.imageWrapper} style={aspectRatioStyle}>
            <img
              src={imgConfig.url}
              alt={imgConfig.altText}
              className={styles.image}
              loading="lazy"
            />
          </div>
          {imgConfig.caption && (
            <figcaption className={styles.imageCaption}>
              {imgConfig.caption}
            </figcaption>
          )}
        </figure>
      );
    }

    case "VIDEO": {
      const vidConfig = config as VideoBlockConfig | null;
      if (!vidConfig?.embedUrl) return null;

      return (
        <div className={styles.videoWrapper}>
          {(vidConfig.title || vidConfig.durationSeconds) && (
            <div className={styles.videoHeader}>
              {vidConfig.title && (
                <div className={styles.videoTitle}>{vidConfig.title}</div>
              )}
              {vidConfig.durationSeconds && (
                <div className={styles.videoMeta}>
                  {Math.round(vidConfig.durationSeconds / 60)} min
                </div>
              )}
            </div>
          )}
          <div className={styles.videoResponsive}>
            <iframe
              src={vidConfig.embedUrl}
              title={vidConfig.title || "Lesson Video"}
              className={styles.videoIframe}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      );
    }

    case "CODE": {
      return (
        <CodeBlockView
          code={markdownContent || ""}
          config={config as CodeBlockConfig | null}
        />
      );
    }

    case "SCENARIO": {
      if (!scenarioId || !lessonId) {
        return (
          <div className={styles.callout} role="alert">
            <Info size={18} className={styles.calloutIcon} />
            <div>
              Interactive scenario requires an enrolled lesson context.
            </div>
          </div>
        );
      }

      return (
        <ScenarioChart
          lessonId={lessonId}
          scenarioId={scenarioId}
          config={config as ScenarioBlockConfig | null}
          instructions={markdownContent}
        />
      );
    }

    default:
      return null;
  }
}

function CodeBlockView({
  code,
  config,
}: {
  code: string;
  config: CodeBlockConfig | null;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const lines = code.split("\n");
  const highlightSet = new Set(config?.highlightLines ?? []);
  const showLineNumbers = config?.showLineNumbers ?? true;
  const language = config?.language || "code";

  return (
    <div className={styles.codeCard}>
      <div className={styles.codeHeader}>
        <span className={styles.codeLang}>{language}</span>
        <button
          type="button"
          className={styles.copyButton}
          onClick={handleCopy}
          aria-label="Copy code to clipboard"
        >
          {copied ? (
            <>
              <Check size={14} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={14} />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className={styles.codePre}>
        <code>
          {lines.map((line, idx) => {
            const lineNum = idx + 1;
            const isHighlighted = highlightSet.has(lineNum);
            return (
              <div
                key={idx}
                className={[
                  styles.codeLine,
                  isHighlighted ? styles.highlightLine : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {showLineNumbers && (
                  <span className={styles.lineNumber}>{lineNum}</span>
                )}
                <span className={styles.lineText}>{line || " "}</span>
              </div>
            );
          })}
        </code>
      </pre>
    </div>
  );
}

function getCalloutIcon(variant: CalloutVariant) {
  switch (variant) {
    case "WARNING":
      return <AlertTriangle size={20} />;
    case "TIP":
      return <Lightbulb size={20} />;
    case "NOTE":
      return <BookOpen size={20} />;
    case "INFO":
    default:
      return <Info size={20} />;
  }
}
