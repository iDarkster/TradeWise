import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  BookOpen,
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
  AdminModuleListItem,
  ContentStatus,
  CreateModuleInput,
  ModuleListQuery,
} from "../../../types/learning.js";
import styles from "./AdminModulesPage.module.css";

export function AdminModulesPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | ContentStatus>("");

  // Create Module Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createOrderIndex, setCreateOrderIndex] = useState(10);
  const [createError, setCreateError] = useState<string | null>(null);

  // Publish Modal State
  const [publishModule, setPublishModule] = useState<AdminModuleListItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryParams: ModuleListQuery = {
    page,
    limit: 10,
    search: search.trim() || undefined,
    status: status || undefined,
    sortBy: "orderIndex",
    order: "asc",
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "learning", "modules", queryParams],
    queryFn: () => adminLearningApi.listModules(queryParams),
  });

  const modules = data?.modules ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 10, total: 0, totalPages: 1 };

  // Fetch lessons for the module currently being published to support initial lesson selection
  const { data: moduleDetailForPublish } = useQuery({
    queryKey: ["admin", "learning", "module", publishModule?.id],
    queryFn: () => adminLearningApi.getModule(publishModule!.id),
    enabled: Boolean(publishModule?.id),
  });

  // Create Module Mutation
  const createMutation = useMutation({
    mutationFn: (input: CreateModuleInput) => adminLearningApi.createModule(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
      setIsCreateOpen(false);
      setCreateTitle("");
      setCreateSlug("");
      setCreateDesc("");
      setCreateOrderIndex(10);
    },
    onError: (err: Error) => {
      setCreateError(err.message || "Failed to create module.");
    },
  });

  // Lifecycle Mutations
  const unpublishMutation = useMutation({
    mutationFn: (id: string) => adminLearningApi.unpublishModule(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => adminLearningApi.archiveModule(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminLearningApi.deleteModule(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] }),
    onError: (err: Error) => setActionError(err.message),
  });

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!createTitle.trim()) {
      setCreateError("Module title is required.");
      return;
    }

    createMutation.mutate({
      title: createTitle.trim(),
      slug: createSlug.trim() || undefined,
      description: createDesc.trim() || undefined,
      orderIndex: Number(createOrderIndex) || undefined,
    });
  };

  const handlePublishConfirm = async (initialLessonIds: string[]) => {
    if (!publishModule) return;
    await adminLearningApi.publishModule(publishModule.id, { initialLessonIds });
    queryClient.invalidateQueries({ queryKey: ["admin", "learning", "modules"] });
    setPublishModule(null);
  };

  return (
    <Card
      title={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
          <h3 className={styles.moduleTitle} style={{ fontSize: "var(--font-size-xl)", margin: 0 }}>
            Learning Management: Modules
          </h3>
          <Button variant="primary" size="sm" onClick={() => setIsCreateOpen(true)}>
            <Plus size={14} style={{ marginRight: 6 }} />
            New Module
          </Button>
        </div>
      }
      subtitle="Create, configure, publish, and reorder educational modules"
    >
      {actionError && <div className={styles.errorBanner}>{actionError}</div>}

      <div className={styles.filtersBar}>
        <div className={styles.searchWrapper}>
          <Input
            placeholder="Search by title, description, or slug..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className={styles.select}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as "" | ContentStatus);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="PUBLISHED">PUBLISHED</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </select>
      </div>

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.th}>Order</th>
              <th className={styles.th}>Module</th>
              <th className={styles.th}>Status</th>
              <th className={styles.th}>Lessons</th>
              <th className={styles.th}>Created</th>
              <th className={styles.th} style={{ textAlign: "right" }}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6} className={styles.emptyState}>
                  Loading modules...
                </td>
              </tr>
            )}

            {isError && (
              <tr>
                <td colSpan={6} className={styles.emptyState} style={{ color: "var(--p-red-500)" }}>
                  {(error as Error)?.message || "Failed to load modules."}
                </td>
              </tr>
            )}

            {!isLoading && !isError && modules.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.emptyState}>
                  No modules found matching the criteria.
                </td>
              </tr>
            )}

            {!isLoading &&
              !isError &&
              modules.map((m) => (
                <tr key={m.id} className={styles.tr}>
                  <td className={styles.td}>
                    <Badge variant="neutral">#{m.orderIndex}</Badge>
                  </td>
                  <td className={styles.td}>
                    <div className={styles.moduleTitleCell}>
                      <Link to={`/admin/learning/modules/${m.id}`} className={styles.moduleTitle}>
                        {m.title}
                      </Link>
                      <span className={styles.moduleSlug}>{m.slug}</span>
                    </div>
                  </td>
                  <td className={styles.td}>
                    <Badge
                      variant={
                        m.status === "PUBLISHED"
                          ? "success"
                          : m.status === "ARCHIVED"
                          ? "danger"
                          : "neutral"
                      }
                    >
                      {m.status}
                    </Badge>
                  </td>
                  <td className={styles.td}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <BookOpen size={14} />
                      {m.lessonCount}
                    </span>
                  </td>
                  <td className={styles.td}>
                    {new Date(m.createdAt).toLocaleDateString()}
                  </td>
                  <td className={styles.td} style={{ textAlign: "right" }}>
                    <div className={styles.actionsCell} style={{ justifyContent: "flex-end" }}>
                      <Link to={`/admin/learning/modules/${m.id}`}>
                        <Button variant="outline" size="sm" title="Edit module & lessons">
                          <Edit size={14} />
                        </Button>
                      </Link>

                      {m.status !== "PUBLISHED" && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setPublishModule(m)}
                          title="Publish module"
                        >
                          <Eye size={14} style={{ marginRight: 4 }} />
                          Publish
                        </Button>
                      )}

                      {m.status === "PUBLISHED" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => unpublishMutation.mutate(m.id)}
                          isLoading={unpublishMutation.isPending}
                          title="Unpublish module"
                        >
                          Unpublish
                        </Button>
                      )}

                      {m.status !== "ARCHIVED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => archiveMutation.mutate(m.id)}
                          isLoading={archiveMutation.isPending}
                          title="Archive module"
                        >
                          <Archive size={14} />
                        </Button>
                      )}

                      {m.status === "DRAFT" && m.lessonCount === 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (window.confirm(`Delete empty draft module "${m.title}"?`)) {
                              deleteMutation.mutate(m.id);
                            }
                          }}
                          isLoading={deleteMutation.isPending}
                          title="Delete draft module"
                        >
                          <Trash2 size={14} style={{ color: "var(--p-red-500)" }} />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className={styles.paginationBar}>
        <span>
          Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} modules)
        </span>
        <div style={{ display: "flex", gap: "var(--space-2)" }}>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            disabled={page >= pagination.totalPages}
          >
            Next
          </Button>
        </div>
      </div>

      {/* Create Module Modal */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create Learning Module"
        footer={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
            <Button variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateSubmit}
              isLoading={createMutation.isPending}
            >
              Create Module
            </Button>
          </div>
        }
      >
        <form onSubmit={handleCreateSubmit} className={styles.formModal}>
          {createError && <div className={styles.errorBanner}>{createError}</div>}

          <Input
            label="Module Title"
            value={createTitle}
            onChange={(e) => setCreateTitle(e.target.value)}
            placeholder="e.g. Introduction to Technical Analysis"
            required
          />

          <Input
            label="Custom Slug (Optional, will auto-generate if empty)"
            value={createSlug}
            onChange={(e) => setCreateSlug(e.target.value)}
            placeholder="e.g. intro-to-technical-analysis"
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label htmlFor="create-desc" style={{ fontSize: "var(--font-size-xs)", fontWeight: 600 }}>
              Description
            </label>
            <textarea
              id="create-desc"
              rows={3}
              style={{
                width: "100%",
                padding: "var(--space-3)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                fontFamily: "inherit",
                fontSize: "var(--font-size-sm)",
              }}
              value={createDesc}
              onChange={(e) => setCreateDesc(e.target.value)}
              placeholder="What will learners gain from this module?"
            />
          </div>

          <Input
            label="Order Index"
            type="number"
            value={createOrderIndex}
            onChange={(e) => setCreateOrderIndex(Number(e.target.value))}
          />
        </form>
      </Modal>

      {/* Publish Module Modal */}
      {publishModule && (
        <PublishModuleModal
          isOpen={Boolean(publishModule)}
          onClose={() => setPublishModule(null)}
          moduleTitle={publishModule.title}
          lessons={moduleDetailForPublish?.lessons ?? []}
          onConfirm={handlePublishConfirm}
        />
      )}
    </Card>
  );
}
