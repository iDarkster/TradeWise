import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";

import { AppShell } from "../../components/navigation/AppShell.js";
import {
  ProtectedRoute,
  AdminRoute,
  PublicOnlyRoute,
} from "../../components/navigation/RouteGuards.js";
import { BootstrapPage } from "../../features/explore/pages/BootstrapPage.js";
import { LoginPage } from "../../features/auth/pages/LoginPage.js";
import { RegisterPage } from "../../features/auth/pages/RegisterPage.js";
import { SettingsLayout } from "../../features/settings/layouts/SettingsLayout.js";
import { BasicDetailsPage } from "../../features/settings/pages/BasicDetailsPage.js";
import { ChangePasswordPage } from "../../features/settings/pages/ChangePasswordPage.js";
import { ActiveSessionsPage } from "../../features/settings/pages/ActiveSessionsPage.js";
import { AdminLayout } from "../../features/admin/layouts/AdminLayout.js";
import { AdminUsersPage } from "../../features/admin/pages/AdminUsersPage.js";
import { AdminUserDetailPage } from "../../features/admin/pages/AdminUserDetailPage.js";
import { AdminAuditLogsPage } from "../../features/admin/pages/AdminAuditLogsPage.js";
import { AdminModulesPage } from "../../features/admin/pages/AdminModulesPage.js";
import { AdminModuleDetailPage } from "../../features/admin/pages/AdminModuleDetailPage.js";
import { AdminLessonDetailPage } from "../../features/admin/pages/AdminLessonDetailPage.js";
import { AdminQuizzesPage } from "../../features/admin/pages/AdminQuizzesPage.js";
import { AdminQuizDetailPage } from "../../features/admin/pages/AdminQuizDetailPage.js";
import { AdminScenariosPage } from "../../features/admin/pages/AdminScenariosPage.js";
import { AdminScenarioDetailPage } from "../../features/admin/pages/AdminScenarioDetailPage.js";
import { LearningCataloguePage } from "../../features/learning/pages/LearningCataloguePage.js";
import { ModuleDetailPage } from "../../features/learning/pages/ModuleDetailPage.js";
import { LessonPage } from "../../features/learning/pages/LessonPage.js";
import { QuizAttemptPage } from "../../features/quizzes/pages/QuizAttemptPage.js";
import { QuizResultsPage } from "../../features/quizzes/pages/QuizResultsPage.js";
import { QuizHistoryPage } from "../../features/quizzes/pages/QuizHistoryPage.js";
import { NotFoundView } from "../../components/feedback/NotFoundView.js";

// trading-core market pages are split into their own lazy chunks.
const MarketLayout = lazy(() => import("../../features/trading-core/MarketLayout.jsx"));
const ExplorePage = lazy(() => import("../../features/trading-core/pages/Explore.jsx"));
const StocksPage = lazy(() => import("../../features/trading-core/pages/Stocks.jsx"));
const InstrumentPage = lazy(() => import("../../features/trading-core/pages/Instrument.jsx"));
const IndexDetailPage = lazy(() => import("../../features/trading-core/pages/IndexDetail.jsx"));
const HoldingsPage = lazy(() => import("../../features/trading-core/pages/Holdings.jsx"));
const PortfolioAnalysisPage = lazy(
  () => import("../../features/trading-core/pages/PortfolioAnalysis.jsx"),
);
const PositionsPage = lazy(() => import("../../features/trading-core/pages/Positions.jsx"));
const OrdersPage = lazy(() => import("../../features/trading-core/pages/Orders.jsx"));
const WatchlistPage = lazy(() => import("../../features/trading-core/pages/Watchlist.jsx"));
const WalletPage = lazy(() => import("../../features/trading-core/pages/Wallet.jsx"));
const ChargesPage = lazy(() => import("../../features/trading-core/pages/Charges.jsx"));

function LazyPage({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div aria-busy="true" style={{ minHeight: 240 }} />}>{children}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      {
        index: true,
        element: <BootstrapPage />,
      },
      // Public-only authentication routes (redirect away if already logged in)
      {
        element: <PublicOnlyRoute />,
        children: [
          {
            path: "login",
            element: <LoginPage />,
          },
          {
            path: "register",
            element: <RegisterPage />,
          },
        ],
      },
      // Protected user routes
      {
        element: <ProtectedRoute />,
        children: [
          {
            path: "learning",
            children: [
              {
                index: true,
                element: <LearningCataloguePage />,
              },
              {
                path: "modules/:idOrSlug",
                element: <ModuleDetailPage />,
              },
            ],
          },
          {
            path: "learning/lessons/:id",
            element: <LessonPage />,
          },
          {
            path: "learning/quizzes/:quizId/attempt/:attemptId",
            element: <QuizAttemptPage />,
          },
          {
            path: "learning/attempts/:attemptId/results",
            element: <QuizResultsPage />,
          },
          {
            path: "learning/quizzes/:quizId/history",
            element: <QuizHistoryPage />,
          },
          {
            element: (
              <Suspense fallback={<div aria-busy="true" style={{ minHeight: 240 }} />}>
                <MarketLayout />
              </Suspense>
            ),
            children: [
              {
                path: "explore",
                element: (
                  <LazyPage>
                    <ExplorePage />
                  </LazyPage>
                ),
              },
              {
                path: "stocks",
                element: (
                  <LazyPage>
                    <StocksPage />
                  </LazyPage>
                ),
              },
              {
                path: "stocks/:exchange/:symbol",
                element: (
                  <LazyPage>
                    <InstrumentPage />
                  </LazyPage>
                ),
              },
              {
                path: "indices/:symbol",
                element: (
                  <LazyPage>
                    <IndexDetailPage />
                  </LazyPage>
                ),
              },
              {
                path: "holdings",
                element: (
                  <LazyPage>
                    <HoldingsPage />
                  </LazyPage>
                ),
              },
              {
                path: "portfolio/analysis",
                element: (
                  <LazyPage>
                    <PortfolioAnalysisPage />
                  </LazyPage>
                ),
              },
              {
                path: "positions",
                element: (
                  <LazyPage>
                    <PositionsPage />
                  </LazyPage>
                ),
              },
              {
                path: "orders",
                element: (
                  <LazyPage>
                    <OrdersPage />
                  </LazyPage>
                ),
              },
              {
                path: "watchlist",
                element: (
                  <LazyPage>
                    <WatchlistPage />
                  </LazyPage>
                ),
              },
              {
                path: "wallet",
                element: (
                  <LazyPage>
                    <WalletPage />
                  </LazyPage>
                ),
              },
              {
                path: "charges",
                element: (
                  <LazyPage>
                    <ChargesPage />
                  </LazyPage>
                ),
              },
            ],
          },
          {
            path: "settings",
            element: <SettingsLayout />,
            children: [
              {
                index: true,
                element: <Navigate to="basic-details" replace />,
              },
              {
                path: "basic-details",
                element: <BasicDetailsPage />,
              },
              {
                path: "change-password",
                element: <ChangePasswordPage />,
              },
              {
                path: "sessions",
                element: <ActiveSessionsPage />,
              },
            ],
          },
        ],
      },
      // Admin-only routes
      {
        element: <AdminRoute />,
        children: [
          {
            path: "admin",
            element: <AdminLayout />,
            children: [
              {
                index: true,
                element: <Navigate to="users" replace />,
              },
              {
                path: "users",
                element: <AdminUsersPage />,
              },
              {
                path: "users/:id",
                element: <AdminUserDetailPage />,
              },
              {
                path: "learning",
                element: <AdminModulesPage />,
              },
              {
                path: "learning/modules/:id",
                element: <AdminModuleDetailPage />,
              },
              {
                path: "learning/lessons/:id",
                element: <AdminLessonDetailPage />,
              },
              {
                path: "quizzes",
                element: <AdminQuizzesPage />,
              },
              {
                path: "quizzes/:id",
                element: <AdminQuizDetailPage />,
              },
              {
                path: "scenarios",
                element: <AdminScenariosPage />,
              },
              {
                path: "scenarios/:id",
                element: <AdminScenarioDetailPage />,
              },
              {
                path: "audit-logs",
                element: <AdminAuditLogsPage />,
              },
            ],
          },
        ],
      },
      // 404 Catch-All
      {
        path: "*",
        element: <NotFoundView />,
      },
    ],
  },
]);
