import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Edit,
  Eye,
  Info,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { Input } from "../../../components/ui/Input.js";
import { adminLearningApi } from "../api/adminLearningApi.js";
import { ContentBlockEditorModal } from "../components/ContentBlockEditorModal.js";
import type {
  AdminContentBlock,
  AdminLessonDetail,
  ContentBlockInput,
  UpdateLessonInput,
} from "../../../types/learning.js";
import styles from "./AdminLessonDetailPage.module.css";

interface LessonMetadataFormProps {
  lesson: AdminLessonDetail;
  onSave: (input: UpdateLessonInput) => void;
  isLoading: boolean;
}

function LessonMetadataForm({
  lesson,
  onSave,
  isLoading,
}: LessonMetadataFormProps) {
  const [title, setTitle] = useState(lesson.title);
  const [slug, setSlug] = useState(lesson.slug);
  const [summary, setSummary] = useState(lesson.summary || "");
  const [durationMinutes, setDurationMinutes] = useState(lesson.durationMinutes || 10);
  const [orderIndex, setOrderIndex] = useState(lesson.orderIndex);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      title: title.trim(),
      slug: slug.trim(),
      summary: summary.trim() || null,
      durationMinutes: Number(durationMinutes),
      orderIndex: Number(orderIndex),
    });
  };

  return (
    <form onSubmit={handleSubmit} className={styles.metaGrid}>
      <Input
        label="Lesson Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
      />

      <Input
        label="URL Slug"
        value={slug}
        onChange={(e) => setSlug(e.target.value)}
        required
      />

      <div className={styles.fullWidth} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <label htmlFor="edit-summary" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
          Summary
        </label>
        <textarea
          id="edit-summary"
          rows={2}
          style={{
            width: "100%",
            padding: "var(--space-3)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-subtle)",
            fontFamily: "inherit",
            fontSize: "var(--font-size-sm)",
          }}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
      </div>

      <Input
        label="Estimated Duration (minutes)"
        type="number"
        value={durationMinutes}
        onChange={(e) => setDurationMinutes(Number(e.target.value))}
      />

      <Input
        label="Order Index"
        type="number"
        value={orderIndex}
        onChange={(e) => setOrderIndex(Number(e.target.value))}
      />

      <div style={{ display: "flex", alignItems: "flex-end" }}>
        <Button
          variant="outline"
          size="md"
          type="submit"
          isLoading={isLoading}
        >
          Save Metadata
        </Button>
      </div>
    </form>
  );
}

export function AdminLessonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    data: lesson,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["admin", "learning", "lesson", id],
    queryFn: () => adminLearningApi.getLesson(id!),
    enabled: Boolean(id),
  });

  // Content blocks local ordering state
  const [localBlocks, setLocalBlocks] = useState<AdminContentBlock[] | null>(null);
  const [hasReordered, setHasReordered] = useState(false);

  const blocks = localBlocks ?? lesson?.contentBlocks ?? [];

  // Modal states
  const [activeBlockModal, setActiveBlockModal] = useState<{
    isOpen: boolean;
    block: AdminContentBlock | null;
  }>({ isOpen: false, block: null });

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Update Lesson Metadata Mutation
  const updateMetadataMutation = useMutation({
    mutationFn: (input: UpdateLessonInput) =>
      adminLearningApi.updateLesson(id!, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
      setActionSuccess("Lesson metadata updated successfully.");
      setTimeout(() => setActionSuccess(null), 3000);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  // Lifecycle Mutations
  const publishMutation = useMutation({
    mutationFn: () => adminLearningApi.publishLesson(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
      setActionSuccess("Lesson published successfully.");
      setTimeout(() => setActionSuccess(null), 3000);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const unpublishMutation = useMutation({
    mutationFn: () => adminLearningApi.unpublishLesson(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
      setActionSuccess("Lesson unpublished.");
      setTimeout(() => setActionSuccess(null), 3000);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: () => adminLearningApi.archiveLesson(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
      setActionSuccess("Lesson archived.");
      setTimeout(() => setActionSuccess(null), 3000);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminLearningApi.deleteLesson(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module"] });
      if (lesson?.moduleId) {
        navigate(`/admin/learning/modules/${lesson.moduleId}`);
      } else {
        navigate("/admin/learning");
      }
    },
    onError: (err: Error) => setActionError(err.message),
  });

  // Block Mutations
  const deleteBlockMutation = useMutation({
    mutationFn: (blockId: string) => adminLearningApi.deleteBlock(id!, blockId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
      setActionSuccess("Content block deleted.");
      setTimeout(() => setActionSuccess(null), 3000);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const batchReorderMutation = useMutation({
    mutationFn: (reorderedInputs: ContentBlockInput[]) =>
      adminLearningApi.batchReplaceBlocks(id!, reorderedInputs),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
      setLocalBlocks(null);
      setHasReordered(false);
      setActionSuccess("Block ordering saved successfully.");
      setTimeout(() => setActionSuccess(null), 3000);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const handleMoveBlock = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= blocks.length) return;

    const newBlocks = [...blocks];
    const temp = newBlocks[index];
    newBlocks[index] = newBlocks[targetIndex];
    newBlocks[targetIndex] = temp;

    // Re-assign spaced orderIndex
    const reindexed = newBlocks.map((b, i) => ({
      ...b,
      orderIndex: (i + 1) * 10,
    }));

    setLocalBlocks(reindexed);
    setHasReordered(true);
  };

  const handleSaveReorderedBlocks = () => {
    const inputs: ContentBlockInput[] = blocks.map((b, i) => ({
      id: b.id,
      type: b.type,
      orderIndex: (i + 1) * 10,
      markdownContent: b.markdownContent,
      config: b.config,
      scenarioId: b.scenarioId,
    }));

    batchReorderMutation.mutate(inputs);
  };

  const handleBlockSave = async (blockInput: ContentBlockInput) => {
    if (activeBlockModal.block) {
      // Update block
      await adminLearningApi.updateBlock(id!, activeBlockModal.block.id, blockInput);
    } else {
      // Add new block
      await adminLearningApi.addBlock(id!, blockInput);
    }
    queryClient.invalidateQueries({ queryKey: ["admin", "learning", "lesson", id] });
    setActiveBlockModal({ isOpen: false, block: null });
    setActionSuccess("Content block saved successfully.");
    setTimeout(() => setActionSuccess(null), 3000);
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <p>Loading lesson details...</p>
      </div>
    );
  }

  if (isError || !lesson) {
    return (
      <div className={styles.container}>
        <Link to="/admin/learning" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Modules</span>
        </Link>
        <Card title="Lesson Not Found">
          <p>{(error as Error)?.message || "The requested lesson could not be found."}</p>
        </Card>
      </div>
    );
  }

  const isParentModulePublished = lesson.module.status === "PUBLISHED";

  return (
    <div className={styles.container}>
      <nav aria-label="Breadcrumb">
        <Link
          to={`/admin/learning/modules/${lesson.module.id}`}
          className={styles.backLink}
        >
          <ArrowLeft size={16} />
          <span>Back to Module: {lesson.module.title}</span>
        </Link>
      </nav>

      {actionError && <div className={styles.errorBanner}>{actionError}</div>}
      {actionSuccess && <div className={styles.successBanner}>{actionSuccess}</div>}

      {/* Lesson Overview & Status Actions */}
      <Card
        title={`Lesson: ${lesson.title}`}
        subtitle={`Parent Module: "${lesson.module.title}" (${lesson.module.status}) • ID: ${lesson.id}`}
      >
        <div className={styles.actionsHeader}>
          <div className={styles.statusArea}>
            <span style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Lesson Status:
            </span>
            <Badge
              variant={
                lesson.status === "PUBLISHED"
                  ? "success"
                  : lesson.status === "ARCHIVED"
                  ? "danger"
                  : "neutral"
              }
            >
              {lesson.status}
            </Badge>

            <span style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Parent Module:
            </span>
            <Badge variant={isParentModulePublished ? "success" : "neutral"}>
              {lesson.module.status}
            </Badge>
          </div>

          <div className={styles.buttonGroup}>
            <Link to={`/admin/quizzes?lessonId=${lesson.id}`}>
              <Button variant="outline" size="sm">
                Manage Quizzes
              </Button>
            </Link>

            {lesson.status !== "PUBLISHED" && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => publishMutation.mutate()}
                isLoading={publishMutation.isPending}
                disabled={!isParentModulePublished || blocks.length === 0}
                title={
                  !isParentModulePublished
                    ? "Parent module must be PUBLISHED first."
                    : blocks.length === 0
                    ? "Lesson must have at least one content block to publish."
                    : "Publish lesson"
                }
              >
                <Eye size={14} style={{ marginRight: 4 }} />
                Publish Lesson
              </Button>
            )}

            {lesson.status === "PUBLISHED" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => unpublishMutation.mutate()}
                isLoading={unpublishMutation.isPending}
              >
                Unpublish
              </Button>
            )}

            {lesson.status !== "ARCHIVED" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => archiveMutation.mutate()}
                isLoading={archiveMutation.isPending}
              >
                <Archive size={14} style={{ marginRight: 4 }} />
                Archive
              </Button>
            )}

            {lesson.status === "DRAFT" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (window.confirm(`Permanently delete lesson "${lesson.title}"?`)) {
                    deleteMutation.mutate();
                  }
                }}
                isLoading={deleteMutation.isPending}
              >
                <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
              </Button>
            )}
          </div>
        </div>

        {!isParentModulePublished && (
          <div className={styles.infoBanner}>
            <Info size={16} style={{ display: "inline-block", verticalAlign: "middle", marginRight: 6 }} />
            <strong>Publishing Restriction:</strong> This lesson cannot be published independently while its parent module "{lesson.module.title}" is in {lesson.module.status} status. Publish the module first or publish them together via the module publish screen.
          </div>
        )}

        {/* Metadata Edit Form */}
        <LessonMetadataForm
          key={`${lesson.id}-${lesson.updatedAt}`}
          lesson={lesson}
          onSave={(input) => updateMetadataMutation.mutate(input)}
          isLoading={updateMetadataMutation.isPending}
        />
      </Card>

      {/* Structured Content Blocks Editor */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <h3 style={{ fontSize: "var(--font-size-xl)", margin: 0, fontWeight: 600 }}>
              Content Blocks
            </h3>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              {hasReordered && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveReorderedBlocks}
                  isLoading={batchReorderMutation.isPending}
                >
                  <Save size={14} style={{ marginRight: 4 }} />
                  Save Block Order
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveBlockModal({ isOpen: true, block: null })}
              >
                <Plus size={14} style={{ marginRight: 6 }} />
                Add Block
              </Button>
            </div>
          </div>
        }
        subtitle="Author, structure, and order the educational content blocks for this lesson"
      >
        {blocks.length === 0 ? (
          <div style={{ textAlign: "center", padding: "var(--space-8)", color: "var(--text-secondary)" }}>
            No content blocks added yet. Click "Add Block" to start writing lesson content.
          </div>
        ) : (
          <div className={styles.blocksList}>
            {blocks.map((block, idx) => (
              <div key={block.id || idx} className={styles.blockCard}>
                <div className={styles.blockHeader}>
                  <div className={styles.blockMetaLeft}>
                    <Badge variant="neutral">#{block.orderIndex}</Badge>
                    <Badge
                      variant={
                        block.type === "SCENARIO"
                          ? "info"
                          : block.type === "CALLOUT"
                          ? "warning"
                          : block.type === "CODE"
                          ? "neutral"
                          : "neutral"
                      }
                      className={styles.blockTypeBadge}
                    >
                      {block.type}
                    </Badge>
                  </div>

                  <div className={styles.blockActions}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={idx === 0}
                      onClick={() => handleMoveBlock(idx, "up")}
                      aria-label="Move block up"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      disabled={idx === blocks.length - 1}
                      onClick={() => handleMoveBlock(idx, "down")}
                      aria-label="Move block down"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveBlockModal({ isOpen: true, block })}
                    >
                      <Edit size={14} style={{ marginRight: 4 }} />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (window.confirm("Delete this content block?")) {
                          deleteBlockMutation.mutate(block.id);
                        }
                      }}
                    >
                      <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
                    </Button>
                  </div>
                </div>

                {/* Excerpt / summary */}
                <div className={styles.blockPreview}>
                  {block.type === "MARKDOWN" && (
                    <span>{block.markdownContent || "(Empty markdown text)"}</span>
                  )}
                  {block.type === "IMAGE" && (
                    <span>
                      Image URL: {(block.config as { url?: string })?.url || "—"} | Alt:{" "}
                      {(block.config as { altText?: string })?.altText || "—"}
                    </span>
                  )}
                  {block.type === "VIDEO" && (
                    <span>
                      Video [{(block.config as { provider?: string })?.provider}]:{" "}
                      {(block.config as { embedUrl?: string })?.embedUrl || "—"}
                    </span>
                  )}
                  {block.type === "CALLOUT" && (
                    <span>
                      Callout [{(block.config as { variant?: string })?.variant}]:{" "}
                      {block.markdownContent || "—"}
                    </span>
                  )}
                  {block.type === "CODE" && (
                    <span>
                      Code [{(block.config as { language?: string })?.language}]:{" "}
                      {block.markdownContent?.slice(0, 80) || "—"}
                    </span>
                  )}
                  {block.type === "SCENARIO" && (
                    <span>
                      Interactive Scenario ID: {block.scenarioId || "—"}
                      {block.scenario?.name && ` (${block.scenario.name})`}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Content Block Editor Modal */}
      {activeBlockModal.isOpen && (
        <ContentBlockEditorModal
          isOpen={activeBlockModal.isOpen}
          onClose={() => setActiveBlockModal({ isOpen: false, block: null })}
          initialBlock={activeBlockModal.block}
          orderIndex={(blocks.length + 1) * 10}
          onSave={handleBlockSave}
        />
      )}
    </div>
  );
}
