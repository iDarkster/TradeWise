import React from "react";
import styles from "./MarkdownRenderer.module.css";

interface MarkdownRendererProps {
  content: string;
  isLead?: boolean;
  className?: string;
}

/**
 * Renders inline markdown tokens (bold, italic, code, links).
 */
function renderInlineText(text: string): React.ReactNode[] {
  // Regex pattern matching:
  // 1. `code`
  // 2. **bold**
  // 3. *italic*
  // 4. [text](url)
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${match.index}-${token}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={key} className={styles.inlineCode}>
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("[") && token.includes("](")) {
      const closingBracket = token.indexOf("](");
      const label = token.slice(1, closingBracket);
      const url = token.slice(closingBracket + 2, -1);
      // Safe URL check: only allow http/https or mailto or relative
      const isSafe = /^https?:\/\/|mailto:|\//i.test(url);
      if (isSafe) {
        parts.push(
          <a
            key={key}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            {label}
          </a>,
        );
      } else {
        parts.push(label);
      }
    } else {
      parts.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function MarkdownRenderer({
  content,
  isLead = false,
  className = "",
}: MarkdownRendererProps) {
  if (!content) return null;

  // Split lines and group into block elements
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockLanguage = "";
  let codeBlockLines: string[] = [];
  let listItems: { text: string; ordered: boolean }[] = [];

  const flushList = (keyIndex: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const ListTag = isOrdered ? "ol" : "ul";
    elements.push(
      <ListTag key={`list-${keyIndex}`} className={styles.list}>
        {listItems.map((item, idx) => (
          <li key={idx} className={styles.listItem}>
            {renderInlineText(item.text)}
          </li>
        ))}
      </ListTag>,
    );
    listItems = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code block handling
    if (line.startsWith("```")) {
      if (inCodeBlock) {
        // End code block
        elements.push(
          <pre key={`code-${i}`} className={styles.codeBlock} data-language={codeBlockLanguage}>
            <code>{codeBlockLines.join("\n")}</code>
          </pre>,
        );
        inCodeBlock = false;
        codeBlockLines = [];
        codeBlockLanguage = "";
      } else {
        flushList(i);
        inCodeBlock = true;
        codeBlockLanguage = line.slice(3).trim();
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      continue;
    }

    // Empty lines flush active lists
    if (line.trim() === "") {
      flushList(i);
      continue;
    }

    // Headings
    if (line.startsWith("#### ")) {
      flushList(i);
      elements.push(
        <h4 key={`h4-${i}`} className={styles.heading4}>
          {renderInlineText(line.slice(5))}
        </h4>,
      );
      continue;
    }
    if (line.startsWith("### ")) {
      flushList(i);
      elements.push(
        <h3 key={`h3-${i}`} className={styles.heading3}>
          {renderInlineText(line.slice(4))}
        </h3>,
      );
      continue;
    }
    if (line.startsWith("## ")) {
      flushList(i);
      elements.push(
        <h2 key={`h2-${i}`} className={styles.heading2}>
          {renderInlineText(line.slice(3))}
        </h2>,
      );
      continue;
    }
    if (line.startsWith("# ")) {
      flushList(i);
      elements.push(
        <h1 key={`h1-${i}`} className={styles.heading1}>
          {renderInlineText(line.slice(2))}
        </h1>,
      );
      continue;
    }

    // Horizontal Rule
    if (/^(\*\*\*|---|___)$/.test(line.trim())) {
      flushList(i);
      elements.push(<hr key={`hr-${i}`} className={styles.hr} />);
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      flushList(i);
      elements.push(
        <blockquote key={`quote-${i}`} className={styles.blockquote}>
          {renderInlineText(line.slice(2))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list item
    const ulMatch = line.match(/^[-*+]\s+(.*)$/);
    if (ulMatch) {
      listItems.push({ text: ulMatch[1], ordered: false });
      continue;
    }

    // Ordered list item
    const olMatch = line.match(/^(\d+)\.\s+(.*)$/);
    if (olMatch) {
      listItems.push({ text: olMatch[2], ordered: true });
      continue;
    }

    // Regular paragraph
    flushList(i);
    elements.push(
      <p
        key={`p-${i}`}
        className={[styles.paragraph, isLead && elements.length === 0 ? styles.lead : ""].filter(Boolean).join(" ")}
      >
        {renderInlineText(line)}
      </p>,
    );
  }

  // Flush any trailing elements
  flushList(lines.length);
  if (inCodeBlock && codeBlockLines.length > 0) {
    elements.push(
      <pre key="code-tail" className={styles.codeBlock} data-language={codeBlockLanguage}>
        <code>{codeBlockLines.join("\n")}</code>
      </pre>,
    );
  }

  return <div className={[styles.container, className].filter(Boolean).join(" ")}>{elements}</div>;
}
