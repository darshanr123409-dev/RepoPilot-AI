import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAppStore } from "@/store/useAppStore";
import { AppShell } from "@/components/layout/AppShell";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { AdminPage } from "@/pages/AdminPage";
import { AdminUserPage } from "@/pages/AdminUserPage";
import { AdminWorkspacePage } from "@/pages/AdminWorkspacePage";
import { NotFoundPage } from "@/pages/NotFoundPage";

const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
);
const RepositoryAnalysisPage = lazy(() =>
  import("@/pages/RepositoryAnalysisPage").then((module) => ({
    default: module.RepositoryAnalysisPage,
  })),
);
const RepositoryExplorerPage = lazy(() =>
  import("@/pages/RepositoryExplorerPage").then((module) => ({
    default: module.RepositoryExplorerPage,
  })),
);
const FileExplorerPage = lazy(() =>
  import("@/pages/FileExplorerPage").then((module) => ({
    default: module.FileExplorerPage,
  })),
);
const ArchitectureExplorerPage = lazy(() =>
  import("@/pages/ArchitectureExplorerPage").then((module) => ({
    default: module.ArchitectureExplorerPage,
  })),
);
const AIChatPage = lazy(() =>
  import("@/pages/AIChatPage").then((module) => ({
    default: module.AIChatPage,
  })),
);
const DependencyImpactPage = lazy(() =>
  import("@/pages/DependencyImpactPage").then((module) => ({
    default: module.DependencyImpactPage,
  })),
);
const PullRequestAnalyzerPage = lazy(() =>
  import("@/pages/PullRequestAnalyzerPage").then((module) => ({
    default: module.PullRequestAnalyzerPage,
  })),
);
const CodeReviewPage = lazy(() =>
  import("@/pages/CodeReviewPage").then((module) => ({
    default: module.CodeReviewPage,
  })),
);
const SecurityAnalysisPage = lazy(() =>
  import("@/pages/SecurityAnalysisPage").then((module) => ({
    default: module.SecurityAnalysisPage,
  })),
);
const TechnicalDebtPage = lazy(() =>
  import("@/pages/TechnicalDebtPage").then((module) => ({
    default: module.TechnicalDebtPage,
  })),
);
const TestIntelligencePage = lazy(() =>
  import("@/pages/TestIntelligencePage").then((module) => ({
    default: module.TestIntelligencePage,
  })),
);
const DocumentationGeneratorPage = lazy(() =>
  import("@/pages/DocumentationGeneratorPage").then((module) => ({
    default: module.DocumentationGeneratorPage,
  })),
);
const ProjectHistoryPage = lazy(() =>
  import("@/pages/ProjectHistoryPage").then((module) => ({
    default: module.ProjectHistoryPage,
  })),
);
const ProfilePage = lazy(() =>
  import("@/pages/ProfilePage").then((module) => ({
    default: module.ProfilePage,
  })),
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function ProtectedRoute() {
  const token = useAppStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

function AdminRoute() {
  const user = useAppStore((s) => s.user);
  if (user?.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense
          fallback={
            <div className="grid min-h-screen place-items-center text-sm text-slate-500">
              Loading workspace…
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/analyze" element={<RepositoryAnalysisPage />} />
                <Route path="/history" element={<ProjectHistoryPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route element={<AdminRoute />}>
                  <Route path="/admin" element={<AdminPage />} />
                  <Route path="/admin/users/:userId" element={<AdminUserPage />} />
                  <Route
                    path="/admin/workspaces/:repositoryId"
                    element={<AdminWorkspacePage />}
                  />
                </Route>
                <Route
                  path="/repositories/:id/analysis"
                  element={<RepositoryAnalysisPage />}
                />
                <Route
                  path="/repositories/:id/explorer"
                  element={<RepositoryExplorerPage />}
                />
                <Route
                  path="/repositories/:id/files"
                  element={<FileExplorerPage />}
                />
                <Route
                  path="/repositories/:id/architecture"
                  element={<ArchitectureExplorerPage />}
                />
                <Route path="/repositories/:id/chat" element={<AIChatPage />} />
                <Route
                  path="/repositories/:id/impact"
                  element={<DependencyImpactPage />}
                />
                <Route
                  path="/repositories/:id/pull-requests"
                  element={<PullRequestAnalyzerPage />}
                />
                <Route
                  path="/repositories/:id/code-review"
                  element={<CodeReviewPage />}
                />
                <Route
                  path="/repositories/:id/security"
                  element={<SecurityAnalysisPage />}
                />
                <Route
                  path="/repositories/:id/technical-debt"
                  element={<TechnicalDebtPage />}
                />
                <Route
                  path="/repositories/:id/tests"
                  element={<TestIntelligencePage />}
                />
                <Route
                  path="/repositories/:id/documentation"
                  element={<DocumentationGeneratorPage />}
                />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
