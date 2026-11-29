import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
import { useAuthStore } from "../stores/authStore.js";
import { adminLearningApi } from "../features/admin/api/adminLearningApi.js";
import { AdminModulesPage } from "../features/admin/pages/AdminModulesPage.js";
import { AdminModuleDetailPage } from "../features/admin/pages/AdminModuleDetailPage.js";
import { AdminLessonDetailPage } from "../features/admin/pages/AdminLessonDetailPage.js";
import { ContentBlockEditorModal } from "../features/admin/components/ContentBlockEditorModal.js";
import { PublishModuleModal } from "../features/admin/components/PublishModuleModal.js";
import type {
  AdminLessonDetail,
  AdminModuleDetail,
  AdminModuleListResult,
} from "../types/learning.js";
import type { AccountView } from "../types/auth.js";

const mockAdminUser: AccountView = {
  id: "admin-123",
  email: "admin@tradewise.test",
  username: "admin_user",
  fullName: "Admin Administrator",
  avatarUrl: null,
  role: "ADMIN",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  lastLoginAt: "2026-01-02T10:00:00.000Z",
  lastActivityAt: "2026-01-02T10:05:00.000Z",
};

const mockAdminModulesResult: AdminModuleListResult = {
  modules: [
    {
      id: "mod-1",
      title: "Technical Analysis 101",
      slug: "technical-analysis-101",
      description: "Basics of charts.",
      status: "DRAFT",
      orderIndex: 10,
      publishedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      createdById: "admin-123",
      updatedById: "admin-123",
      lessonCount: 2,
    },
    {
      id: "mod-2",
      title: "Advanced Price Action",
      slug: "advanced-price-action",
      description: "Complex patterns and market structure.",
      status: "PUBLISHED",
      orderIndex: 20,
      publishedAt: "2026-01-02T00:00:00.000Z",
      createdAt: "2026-01-02T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
      createdById: "admin-123",
      updatedById: "admin-123",
      lessonCount: 3,
    },
  ],
  pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
};

const mockAdminModuleDetail: AdminModuleDetail = {
  id: "mod-1",
  title: "Technical Analysis 101",
  slug: "technical-analysis-101",
  description: "Basics of charts.",
  status: "DRAFT",
  orderIndex: 10,
  publishedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: { id: "admin-123", email: "admin@tradewise.test", profile: { username: "admin_user", fullName: "Admin Administrator" } },
  updatedBy: { id: "admin-123", email: "admin@tradewise.test", profile: { username: "admin_user", fullName: "Admin Administrator" } },
  lessons: [
    {
      id: "less-1",
      title: "Candle Anatomy",
      slug: "candle-anatomy",
      status: "DRAFT",
      orderIndex: 10,
      durationMinutes: 5,
      summary: "Highs and lows.",
      publishedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "less-2",
      title: "Support Lines",
      slug: "support-lines",
      status: "DRAFT",
      orderIndex: 20,
      durationMinutes: 10,
      summary: "Drawing support lines.",
      publishedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
};

const mockAdminLessonDetail: AdminLessonDetail = {
  id: "less-1",
  moduleId: "mod-1",
  title: "Candle Anatomy",
  slug: "candle-anatomy",
  summary: "Highs and lows.",
  durationMinutes: 5,
  status: "DRAFT",
  orderIndex: 10,
  publishedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  module: {
    id: "mod-1",
    title: "Technical Analysis 101",
    slug: "technical-analysis-101",
    status: "DRAFT", // Note: Parent module is in DRAFT!
  },
  createdBy: { id: "admin-123", email: "admin@tradewise.test", profile: { username: "admin_user", fullName: "Admin Administrator" } },
  updatedBy: { id: "admin-123", email: "admin@tradewise.test", profile: { username: "admin_user", fullName: "Admin Administrator" } },
  contentBlocks: [
    {
      id: "block-1",
      lessonId: "less-1",
      type: "MARKDOWN",
      orderIndex: 10,
      markdownContent: "A candle body represents the range between open and close.",
      config: { leadParagraph: true },
      scenarioId: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "block-2",
      lessonId: "less-1",
      type: "CALLOUT",
      orderIndex: 20,
      markdownContent: "Do not trade against dominant momentum.",
      config: { variant: "WARNING", title: "Caution" },
      scenarioId: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  scenarios: [],
};

function renderWithClient(ui: React.ReactElement, initialPath = "/") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Learning Management — Admin Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setAuth(mockAdminUser);
  });

  afterEach(() => {
    useAuthStore.getState().clearAuth();
    vi.restoreAllMocks();
  });

  /* ------------------------------------------------------------------------ */
  /* Admin Modules Page                                                       */
  /* ------------------------------------------------------------------------ */

  describe("AdminModulesPage", () => {
    it("renders modules list with badges and action buttons", async () => {
      vi.spyOn(adminLearningApi, "listModules").mockResolvedValueOnce(mockAdminModulesResult);

      renderWithClient(<AdminModulesPage />);

      await waitFor(() => {
        expect(screen.getByText("Technical Analysis 101")).toBeInTheDocument();
      });
      expect(screen.getByText("Advanced Price Action")).toBeInTheDocument();
      expect(screen.getAllByText("DRAFT").length).toBeGreaterThan(0);
      expect(screen.getAllByText("PUBLISHED").length).toBeGreaterThan(0);
    });

    it("opens create module modal and submits new module", async () => {
      const user = userEvent.setup();
      vi.spyOn(adminLearningApi, "listModules").mockResolvedValue(mockAdminModulesResult);
      const createSpy = vi.spyOn(adminLearningApi, "createModule").mockResolvedValueOnce(mockAdminModuleDetail);

      renderWithClient(<AdminModulesPage />);

      await waitFor(() => {
        expect(screen.getByText("Technical Analysis 101")).toBeInTheDocument();
      });

      const newModuleBtn = screen.getByRole("button", { name: /new module/i });
      await user.click(newModuleBtn);

      expect(screen.getByRole("dialog")).toBeInTheDocument();

      const titleInput = screen.getByLabelText(/module title/i);
      await user.type(titleInput, "Risk Management Fundamentals");

      const submitBtn = screen.getByRole("button", { name: "Create Module" });
      await user.click(submitBtn);

      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Risk Management Fundamentals" }),
      );
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Circular Publishing Modal                                                */
  /* ------------------------------------------------------------------------ */

  describe("PublishModuleModal", () => {
    it("enforces circular publishing gate: requires selecting initial lessons", async () => {
      const user = userEvent.setup();
      const confirmSpy = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <PublishModuleModal
          isOpen={true}
          onClose={onClose}
          moduleTitle="Technical Analysis 101"
          lessons={mockAdminModuleDetail.lessons}
          onConfirm={confirmSpy}
        />,
      );

      expect(screen.getByText(/circular publishing invariant/i)).toBeInTheDocument();
      expect(screen.getByText("Candle Anatomy")).toBeInTheDocument();

      const publishBtn = screen.getByRole("button", { name: /confirm & publish/i });
      await user.click(publishBtn);

      expect(confirmSpy).toHaveBeenCalledWith(["less-1"]);
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Admin Module Detail Page                                                 */
  /* ------------------------------------------------------------------------ */

  describe("AdminModuleDetailPage", () => {
    it("renders module metadata and ordered lessons list", async () => {
      vi.spyOn(adminLearningApi, "getModule").mockResolvedValue(mockAdminModuleDetail);

      renderWithClient(
        <Routes>
          <Route path="/admin/learning/modules/:id" element={<AdminModuleDetailPage />} />
        </Routes>,
        "/admin/learning/modules/mod-1",
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue("Technical Analysis 101")).toBeInTheDocument();
      });

      expect(screen.getByText("Candle Anatomy")).toBeInTheDocument();
      expect(screen.getByText("Support Lines")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /add lesson/i })).toBeInTheDocument();
    });

    it("allows updating module metadata", async () => {
      const user = userEvent.setup();
      vi.spyOn(adminLearningApi, "getModule").mockResolvedValue(mockAdminModuleDetail);
      const updateSpy = vi.spyOn(adminLearningApi, "updateModule").mockResolvedValueOnce({
        ...mockAdminModuleDetail,
        title: "Technical Analysis 101 Updated",
      });

      renderWithClient(
        <Routes>
          <Route path="/admin/learning/modules/:id" element={<AdminModuleDetailPage />} />
        </Routes>,
        "/admin/learning/modules/mod-1",
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue("Technical Analysis 101")).toBeInTheDocument();
      });

      const titleInput = screen.getByDisplayValue("Technical Analysis 101");
      await user.clear(titleInput);
      await user.type(titleInput, "Technical Analysis 101 Updated");

      const saveBtn = screen.getByRole("button", { name: /save metadata/i });
      await user.click(saveBtn);

      expect(updateSpy).toHaveBeenCalledWith(
        "mod-1",
        expect.objectContaining({ title: "Technical Analysis 101 Updated" }),
      );
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Admin Lesson Detail Page & Publishing Gate                               */
  /* ------------------------------------------------------------------------ */

  describe("AdminLessonDetailPage", () => {
    it("shows publishing restriction when parent module is unpublished", async () => {
      vi.spyOn(adminLearningApi, "getLesson").mockResolvedValue(mockAdminLessonDetail);

      renderWithClient(
        <Routes>
          <Route path="/admin/learning/lessons/:id" element={<AdminLessonDetailPage />} />
        </Routes>,
        "/admin/learning/lessons/less-1",
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue("Candle Anatomy")).toBeInTheDocument();
      });

      expect(screen.getByText(/publishing restriction/i)).toBeInTheDocument();
      const publishBtn = screen.getByRole("button", { name: /publish lesson/i });
      expect(publishBtn).toBeDisabled();
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Content Block Editor Modal                                               */
  /* ------------------------------------------------------------------------ */

  describe("ContentBlockEditorModal", () => {
    it("validates and saves image block with alt text and https url", async () => {
      const user = userEvent.setup();
      const saveSpy = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <ContentBlockEditorModal
          isOpen={true}
          onClose={onClose}
          orderIndex={30}
          onSave={saveSpy}
        />,
      );

      // Switch to IMAGE
      const imageTypeBtn = screen.getByRole("button", { name: "IMAGE" });
      await user.click(imageTypeBtn);

      const urlInput = screen.getByLabelText(/image url/i);
      const altInput = screen.getByLabelText(/alt text/i);

      await user.type(urlInput, "https://example.com/breakout.png");
      await user.type(altInput, "Breakout confirmation chart");

      const submitBtn = screen.getByRole("button", { name: "Add Block" });
      await user.click(submitBtn);

      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "IMAGE",
          config: expect.objectContaining({
            url: "https://example.com/breakout.png",
            altText: "Breakout confirmation chart",
          }),
        }),
      );
    });
  });
});
