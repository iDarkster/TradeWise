import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock,
  Edit,
  Eye,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge } from "../../../components/ui/Badge.js";
import { Button } from "../../../components/ui/Button.js";
import { Card } from "../../../components/ui/Card.js";
import { Input } from "../../../components/ui/Input.js";
import { Modal } from "../../../components/ui/Modal.js";
import { adminLearningApi } from "../api/adminLearningApi.js";
import { PublishModuleModal } from "../components/PublishModuleModal.js";
import type {
  AdminModuleDetail,
  AdminModuleDetailLesson,
  CreateLessonInput,
  UpdateModuleInput,
} from "../../../types/learning.js";
import styles from "./AdminModuleDetailPage.module.css";

interface ModuleMetadataFormProps {
  moduleData: AdminModuleDetail;
  onSave: (input: UpdateModuleInput) => void;
  isLoading: boolean;
}

function ModuleMetadataForm({
  moduleData,
  onSave,
  isLoading,
}: ModuleMetadataFormProps) {
  const [title, setTitle] = useState(moduleData.title);
  const [slug, setSlug] = useState(moduleData.slug);
  const [description, setDescription] = useState(moduleData.description || "");
  const [orderIndex, setOrderIndex] = useState(moduleData.orderIndex);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      title: title.trim(),
      slug: slug.trim(),
      description: description.trim() || null,
      orderIndex: Number(orderIndex),
    });
  };

  return (
    <form onSubmit={handleSubmit} className={styles.metaGrid}>
      <Input
        label="Module Title"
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
        <label htmlFor="edit-desc" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
          Description
        </label>
        <textarea
          id="edit-desc"
          rows={3}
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
        />
      </div>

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

export function AdminModuleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    data: moduleData,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["admin", "learning", "module", id],
    queryFn: () => adminLearningApi.getModule(id!),
    enabled: Boolean(id),
  });

  const [saveSuccess, setSaveSuccess] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create Lesson Modal State
  const [isAddLessonOpen, setIsAddLessonOpen] = useState(false);
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSlug, setLessonSlug] = useState("");
  const [lessonSummary, setLessonSummary] = useState("");
  const [lessonDuration, setLessonDuration] = useState(10);
  const [lessonOrderIndex, setLessonOrderIndex] = useState(10);
  const [createLessonError, setCreateLessonError] = useState<string | null>(null);

  // Publish Modal State
  const [isPublishOpen, setIsPublishOpen] = useState(false);

  // Update Module Mutation
  const updateMutation = useMutation({
    mutationFn: (input: UpdateModuleInput) =>
      adminLearningApi.updateModule(id!, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    },
    onError: (err: Error) => setActionError(err.message),
  });

  // Lifecycle Mutations
  const unpublishMutation = useMutation({
    mutationFn: () => adminLearningApi.unpublishModule(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: () => adminLearningApi.archiveModule(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => adminLearningApi.deleteModule(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
      navigate("/admin/learning");
    },
    onError: (err: Error) => setActionError(err.message),
  });

  // Lesson Mutations
  const createLessonMutation = useMutation({
    mutationFn: (input: CreateLessonInput) =>
      adminLearningApi.createLesson(id!, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
      setIsAddLessonOpen(false);
      setLessonTitle("");
      setLessonSlug("");
      setLessonSummary("");
      setLessonDuration(10);
      setLessonOrderIndex((moduleData?.lessons.length ?? 0) * 10 + 10);
    },
    onError: (err: Error) => setCreateLessonError(err.message),
  });

  const publishLessonMutation = useMutation({
    mutationFn: (lessonId: string) => adminLearningApi.publishLesson(lessonId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const unpublishLessonMutation = useMutation({
    mutationFn: (lessonId: string) => adminLearningApi.unpublishLesson(lessonId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteLessonMutation = useMutation({
    mutationFn: (lessonId: string) => adminLearningApi.deleteLesson(lessonId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
    },
    onError: (err: Error) => setActionError(err.message),
  });

  // Reorder lessons helper
  const handleMoveLesson = async (
    lesson: AdminModuleDetailLesson,
    direction: "up" | "down",
  ) => {
    if (!moduleData) return;
    const lessons = [...moduleData.lessons];
    const index = lessons.findIndex((l) => l.id === lesson.id);
    if (index === -1) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= lessons.length) return;

    const targetLesson = lessons[targetIndex];
    // Swap their orderIndex
    await Promise.all([
      adminLearningApi.updateLesson(lesson.id, { orderIndex: targetLesson.orderIndex }),
      adminLearningApi.updateLesson(targetLesson.id, { orderIndex: lesson.orderIndex }),
    ]);

    queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
  };

  const handleCreateLessonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateLessonError(null);
    if (!lessonTitle.trim()) {
      setCreateLessonError("Lesson title is required.");
      return;
    }

    createLessonMutation.mutate({
      title: lessonTitle.trim(),
      slug: lessonSlug.trim() || undefined,
      summary: lessonSummary.trim() || undefined,
      durationMinutes: Number(lessonDuration) || undefined,
      orderIndex: Number(lessonOrderIndex) || undefined,
    });
  };

  const handlePublishConfirm = async (initialLessonIds: string[]) => {
    await adminLearningApi.publishModule(id!, { initialLessonIds });
    queryClient.invalidateQueries({ queryKey: ["admin", "learning", "module", id] });
    queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <p>Loading module details...</p>
      </div>
    );
  }

  if (isError || !moduleData) {
    return (
      <div className={styles.container}>
        <Link to="/admin/learning" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Modules</span>
        </Link>
        <Card title="Module Not Found">
          <p>{(error as Error)?.message || "The requested module could not be found."}</p>
        </Card>
      </div>
    );
  }

  const { lessons } = moduleData;

  return (
    <div className={styles.container}>
      <nav aria-label="Breadcrumb">
        <Link to="/admin/learning" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Back to Module Management</span>
        </Link>
      </nav>

      {actionError && <div className={styles.errorBanner}>{actionError}</div>}
      {saveSuccess && <div className={styles.successBanner}>Module metadata saved successfully!</div>}

      {/* Module Overview & Status Actions */}
      <Card
        title={`Module: ${moduleData.title}`}
        subtitle={`Created by ${moduleData.createdBy?.profile?.fullName || moduleData.createdBy?.email || "Admin"} • ID: ${moduleData.id}`}
      >
        <div className={styles.actionsHeader}>
          <div className={styles.statusArea}>
            <span style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
              Current Status:
            </span>
            <Badge
              variant={
                moduleData.status === "PUBLISHED"
                  ? "success"
                  : moduleData.status === "ARCHIVED"
                  ? "danger"
                  : "neutral"
              }
            >
              {moduleData.status}
            </Badge>
            {moduleData.publishedAt && (
              <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>
                Published: {new Date(moduleData.publishedAt).toLocaleDateString()}
              </span>
            )}
          </div>

          <div className={styles.buttonGroup}>
            {moduleData.status !== "PUBLISHED" && (
              <Button variant="primary" size="sm" onClick={() => setIsPublishOpen(true)}>
                <Eye size={14} style={{ marginRight: 4 }} />
                Publish Module
              </Button>
            )}

            {moduleData.status === "PUBLISHED" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => unpublishMutation.mutate()}
                isLoading={unpublishMutation.isPending}
              >
                Unpublish
              </Button>
            )}

            {moduleData.status !== "ARCHIVED" && (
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

            {moduleData.status === "DRAFT" && lessons.length === 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (window.confirm("Permanently delete this empty draft module?")) {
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

        {/* Metadata Edit Form */}
        <ModuleMetadataForm
          key={`${moduleData.id}-${moduleData.updatedAt}`}
          moduleData={moduleData}
          onSave={(input) => updateMutation.mutate(input)}
          isLoading={updateMutation.isPending}
        />
      </Card>

      {/* Lessons Management Table */}
      <Card
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <h3 style={{ fontSize: "var(--font-size-xl)", margin: 0, fontWeight: 600 }}>
              Lessons in this Module
            </h3>
            <Button variant="primary" size="sm" onClick={() => setIsAddLessonOpen(true)}>
              <Plus size={14} style={{ marginRight: 6 }} />
              Add Lesson
            </Button>
          </div>
        }
        subtitle="Organize, order, and author content blocks for lessons"
      >
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.th} style={{ width: 80 }}>Reorder</th>
                <th className={styles.th}>Order</th>
                <th className={styles.th}>Lesson Title</th>
                <th className={styles.th}>Status</th>
                <th className={styles.th}>Duration</th>
                <th className={styles.th} style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {lessons.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "var(--space-8)", color: "var(--text-secondary)" }}>
                    No lessons created yet. Click "Add Lesson" to create your first lesson.
                  </td>
                </tr>
              ) : (
                lessons.map((lesson, idx) => (
                  <tr key={lesson.id} className={styles.tr}>
                    <td className={styles.td}>
                      <div className={styles.reorderBtns}>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          disabled={idx === 0}
                          onClick={() => handleMoveLesson(lesson, "up")}
                          aria-label="Move lesson up"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          disabled={idx === lessons.length - 1}
                          onClick={() => handleMoveLesson(lesson, "down")}
                          aria-label="Move lesson down"
                        >
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    </td>
                    <td className={styles.td}>
                      <Badge variant="neutral">#{lesson.orderIndex}</Badge>
                    </td>
                    <td className={styles.td}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <Link
                          to={`/admin/learning/lessons/${lesson.id}`}
                          style={{ fontWeight: 500, color: "var(--text-primary)", textDecoration: "none" }}
                        >
                          {lesson.title}
                        </Link>
                        <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)", fontFamily: "monospace" }}>
                          {lesson.slug}
                        </span>
                      </div>
                    </td>
                    <td className={styles.td}>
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
                    </td>
                    <td className={styles.td}>
                      {lesson.durationMinutes ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "var(--font-size-xs)" }}>
                          <Clock size={12} />
                          {lesson.durationMinutes} min
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={styles.td} style={{ textAlign: "right" }}>
                      <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
                        <Link to={`/admin/learning/lessons/${lesson.id}`}>
                          <Button variant="outline" size="sm" title="Edit content blocks">
                            <Edit size={14} style={{ marginRight: 4 }} />
                            Edit Content
                          </Button>
                        </Link>

                        {lesson.status !== "PUBLISHED" && moduleData.status === "PUBLISHED" && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => publishLessonMutation.mutate(lesson.id)}
                            isLoading={publishLessonMutation.isPending}
                          >
                            Publish
                          </Button>
                        )}

                        {lesson.status === "PUBLISHED" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => unpublishLessonMutation.mutate(lesson.id)}
                            isLoading={unpublishLessonMutation.isPending}
                          >
                            Unpublish
                          </Button>
                        )}

                        {lesson.status === "DRAFT" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (window.confirm(`Delete lesson "${lesson.title}"?`)) {
                                deleteLessonMutation.mutate(lesson.id);
                              }
                            }}
                          >
                            <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Lesson Modal */}
      <Modal
        isOpen={isAddLessonOpen}
        onClose={() => setIsAddLessonOpen(false)}
        title="Add Lesson to Module"
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
            <Button variant="outline" size="sm" onClick={() => setIsAddLessonOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateLessonSubmit}
              isLoading={createLessonMutation.isPending}
            >
              Add Lesson
            </Button>
          </div>
        }
      >
        <form onSubmit={handleCreateLessonSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {createLessonError && <div className={styles.errorBanner}>{createLessonError}</div>}

          <Input
            label="Lesson Title"
            value={lessonTitle}
            onChange={(e) => setLessonTitle(e.target.value)}
            placeholder="e.g. Understanding Candlestick Anatomy"
            required
          />

          <Input
            label="Custom Slug (Optional)"
            value={lessonSlug}
            onChange={(e) => setLessonSlug(e.target.value)}
            placeholder="e.g. candlestick-anatomy"
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="lesson-summary" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              Summary
            </label>
            <textarea
              id="lesson-summary"
              rows={2}
              style={{
                width: "100%",
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                fontFamily: "inherit",
                fontSize: "var(--font-size-sm)",
              }}
              value={lessonSummary}
              onChange={(e) => setLessonSummary(e.target.value)}
              placeholder="Brief summary of what this lesson covers..."
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
            <Input
              label="Estimated Duration (minutes)"
              type="number"
              min="1"
              value={lessonDuration}
              onChange={(e) => setLessonDuration(Number(e.target.value))}
            />

            <Input
              label="Order Index"
              type="number"
              value={lessonOrderIndex}
              onChange={(e) => setLessonOrderIndex(Number(e.target.value))}
            />
          </div>
        </form>
      </Modal>

      {/* Publish Module Modal */}
      {isPublishOpen && (
        <PublishModuleModal
          isOpen={isPublishOpen}
          onClose={() => setIsPublishOpen(false)}
          moduleTitle={moduleData.title}
          lessons={lessons}
          onConfirm={handlePublishConfirm}
        />
      )}
    </div>
  );
}
