import axios from "axios";
import { z } from "zod";
import { useAppStore } from "@/store/useAppStore";
import type { Analysis } from "@/types";
import type {
  ArchitectureGraph,
  AuthResponse,
  CodeReviewFinding,
  Conversation,
  DependencyGraph,
  FileDetail,
  FileListItem,
  GeneratedDoc,
  ImpactAnalysisResult,
  PullRequestRecord,
  RepoTreeNode,
  Repository,
  RepositoryAnalysis,
  SecurityFinding,
  TechnicalDebtFinding,
  TestSuggestion,
  User,
} from "@/types/api";


const configuredBaseURL = import.meta.env.VITE_API_BASE_URL?.trim();

const productionBaseURL =
  "https://repopilot-backend-0wnn.onrender.com/api/v1";

const baseURL = (
  configuredBaseURL ||
  (import.meta.env.DEV ? "/api/v1" : productionBaseURL)
).replace(/\/+$/, "");


export const apiClient = axios.create({
  baseURL,
  timeout: 60000,
});

apiClient.interceptors.request.use((config) => {
  const token = useAppStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && useAppStore.getState().token) {
      useAppStore.getState().clearAuth();
    }
    return Promise.reject(err);
  },
);

export function extractApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail))
      return detail.map((d: any) => d.msg || String(d)).join(", ");
    return err.message;
  }
  return err instanceof Error ? err.message : "An unexpected error occurred";
}

const publicRepositoryUrl = z
  .string()
  .trim()
  .url()
  .refine((value) => {
    try {
      const parsed = new URL(value);
      const path = parsed.pathname.split("/").filter(Boolean);
      return (
        parsed.protocol === "https:" &&
        parsed.hostname === "github.com" &&
        !parsed.username &&
        !parsed.password &&
        path.length >= 2
      );
    } catch {
      return false;
    }
  }, "Enter an HTTPS GitHub repository URL.");

export function validateRepositoryUrl(value: string) {
  return publicRepositoryUrl.safeParse(value);
}

export async function analyzeRepository(url: string): Promise<Analysis> {
  const response = await apiClient.post<Analysis>("/repositories/analyze", {
    url,
  });
  return response.data;
}

export function errorMessage(error: unknown) {
  if (axios.isAxiosError(error) && error.code === "ECONNABORTED") {
    return "The scan took too long. Try a smaller repository.";
  }
  return extractApiError(error);
}

export function isValidGitHubRepoUrl(rawUrl: string): { valid: boolean; reason?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: false, reason: "Please enter a GitHub repository URL." };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Invalid URL format. Example: https://github.com/owner/repository" };
  }
  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTPS GitHub URLs are accepted (https://github.com/...)." };
  }
  if (parsed.hostname.toLowerCase() !== "github.com") {
    return { valid: false, reason: "Only github.com repositories are supported." };
  }
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    return { valid: false, reason: "URL must include both owner and repository name (https://github.com/owner/repo)." };
  }
  const segRe = /^[A-Za-z0-9._-]+$/;
  if (!segRe.test(parts[0]) || !segRe.test(parts[1].replace(/\.git$/, ""))) {
    return { valid: false, reason: "Repository owner or name contains unsupported characters." };
  }
  if (parts.length > 2 && parts[2] !== "tree") {
    return { valid: false, reason: "Use https://github.com/owner/repo or https://github.com/owner/repo/tree/branch." };
  }
  return { valid: true };
}

export const authApi = {
  register: (data: {
    email: string;
    username: string;
    full_name: string;
    password: string;
  }) =>
    apiClient.post<AuthResponse>("/auth/register", data).then((r) => r.data),
  login: (data: { email: string; password: string }) =>
    apiClient.post<AuthResponse>("/auth/login", data).then((r) => r.data),
  logout: () => apiClient.post("/auth/logout").then((r) => r.data),
  me: () => apiClient.get<User>("/auth/me").then((r) => r.data),
  profile: () =>
    apiClient
      .get<{
        user: User;
        stats: {
          repositories_count: number;
          analyses_count: number;
          conversations_count: number;
          docs_count: number;
        };
        recent_activity: Array<{
          id: string;
          action: string;
          resource_type: string;
          resource_id: string | null;
          created_at: string;
        }>;
      }>("/auth/profile")
      .then((r) => r.data),
  updateMe: (data: {
    full_name?: string;
    username?: string;
    preferences_json?: Record<string, unknown>;
    delete_preference_keys?: string[];
    current_password?: string;
    new_password?: string;
  }) => apiClient.patch<User>("/auth/me", data).then((r) => r.data),
  deleteMe: (password: string) =>
    apiClient.delete<{ deleted: boolean }>("/auth/me", { data: { password } }).then((r) => r.data),
  connectGithubToken: (token: string) =>
    apiClient.post<User>("/auth/github-token", { token }).then((r) => r.data),
  disconnectGithubToken: () =>
    apiClient.delete<User>("/auth/github-token").then((r) => r.data),
  githubOAuthUrl: () =>
    apiClient.get<{ configured: boolean; url: string | null }>("/auth/github/oauth-url").then((r) => r.data),
};

export interface AdminUser {
  id: string;
  email: string;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface AdminActivity {
  id: string;
  username: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  created_at: string;
}

export interface AdminAnalysisSummary {
  id: string;
  status: string;
  progress_pct: number;
  file_count: number;
  total_lines: number;
  branch: string;
  commit_sha: string | null;
  language_breakdown_json: Record<string, number>;
  created_at: string;
}

export interface AdminWorkspace {
  id: string;
  user_id: string;
  owner_username: string;
  owner_email: string;
  owner_full_name: string;
  full_name: string;
  github_url: string;
  description: string;
  default_branch: string;
  primary_language: string | null;
  is_private: boolean;
  created_at: string;
  updated_at: string;
  latest_analysis: AdminAnalysisSummary | null;
}

export const adminApi = {
  overview: () =>
    apiClient
      .get<{
        users_total: number;
        active_users: number;
        disabled_users: number;
        repositories_total: number;
        analyses_total: number;
        recent_activity: AdminActivity[];
      }>("/admin/overview")
      .then((r) => r.data),
  users: (params: { offset?: number; limit?: number; search?: string }) =>
    apiClient
      .get<{ users: AdminUser[]; total: number; offset: number; limit: number }>(
        "/admin/users",
        { params },
      )
      .then((r) => r.data),
  userProfile: (id: string) =>
    apiClient
      .get<{
        user: User;
        stats: Record<string, number>;
        workspaces: AdminWorkspace[];
        recent_activity: AdminActivity[];
      }>(`/admin/users/${encodeURIComponent(id)}`)
      .then((r) => r.data),
  workspaces: (params: { offset?: number; limit?: number; search?: string }) =>
    apiClient
      .get<{
        workspaces: AdminWorkspace[];
        total: number;
        offset: number;
        limit: number;
      }>("/admin/workspaces", { params })
      .then((r) => r.data),
  workspace: (id: string) =>
    apiClient
      .get<{
        workspace: AdminWorkspace;
        analyses: AdminAnalysisSummary[];
        feature_counts: Record<string, number>;
      }>(`/admin/workspaces/${encodeURIComponent(id)}`)
      .then((r) => r.data),
  setUserActive: (id: string, is_active: boolean) =>
    apiClient
      .patch<AdminUser>(`/admin/users/${encodeURIComponent(id)}/status`, {
        is_active,
      })
      .then((r) => r.data),
};

export const repoApi = {
  validate: (github_url: string) =>
    apiClient
      .post("/repositories/validate", { github_url })
      .then((r) => r.data),
  create: (github_url: string, branch?: string) =>
    apiClient
      .post<Repository>("/repositories", { github_url, branch: branch || null })
      .then((r) => r.data),
  list: (page = 1, page_size = 50) =>
    apiClient
      .get<{
        items: Repository[];
        total: number;
        page: number;
        page_size: number;
      }>("/repositories", {
        params: { page, page_size },
      })
      .then((r) => r.data),
  get: (id: string) =>
    apiClient.get<Repository>(`/repositories/${id}`).then((r) => r.data),
  remove: (id: string) =>
    apiClient.delete(`/repositories/${id}`).then((r) => r.data),
  analyze: (id: string, branch?: string, run_sync = false) =>
    apiClient
      .post<RepositoryAnalysis>(`/repositories/${id}/analyze`, {
        branch: branch || null,
        run_sync,
      })
      .then((r) => r.data),
  getAnalysis: (id: string) =>
    apiClient
      .get<{
        repository_id: string;
        latest: RepositoryAnalysis | null;
        history: RepositoryAnalysis[];
      }>(`/repositories/${id}/analysis`)
      .then((r) => r.data),
  getStructure: (id: string) =>
    apiClient
      .get<{
        repository_id: string;
        analyzed: boolean;
        tree: RepoTreeNode[];
        languages: Record<string, number>;
        frameworks: string[];
        manifests: string[];
        entry_points: string[];
        summary?: Record<string, any>;
      }>(`/repositories/${id}/structure`)
      .then((r) => r.data),
  listFiles: (
    id: string,
    params?: {
      language?: string;
      search?: string;
      page?: number;
      page_size?: number;
    },
  ) =>
    apiClient
      .get<{ items: FileListItem[]; total: number }>(
        `/repositories/${id}/files`,
        { params },
      )
      .then((r) => r.data),
  getFile: (id: string, path: string) =>
    apiClient
      .get<{ file: FileDetail }>(`/repositories/${id}/files`, {
        params: { path },
      })
      .then((r) => r.data.file),
  getArchitecture: (id: string) =>
    apiClient
      .get<ArchitectureGraph>(`/repositories/${id}/architecture`)
      .then((r) => r.data),
  getDependencies: (id: string) =>
    apiClient
      .get<DependencyGraph>(`/repositories/${id}/dependencies`)
      .then((r) => r.data),
  chat: (id: string, question: string, conversation_id?: string | null) =>
    apiClient
      .post(`/repositories/${id}/chat`, {
        question,
        conversation_id: conversation_id || null,
      })
      .then((r) => r.data),
  listConversations: (id: string) =>
    apiClient
      .get<Conversation[]>(`/repositories/${id}/chat`)
      .then((r) => r.data),
  impactAnalysis: (id: string, file_path: string, symbol_name?: string) =>
    apiClient
      .post<ImpactAnalysisResult>(`/repositories/${id}/impact-analysis`, {
        file_path,
        symbol_name: symbol_name || null,
      })
      .then((r) => r.data),
  runCodeReview: (id: string, file_path?: string, diff_text?: string) =>
    apiClient
      .post<{ disclaimer: string; findings: CodeReviewFinding[] }>(
        `/repositories/${id}/code-review`,
        {
          file_path: file_path || null,
          diff_text: diff_text || null,
        },
      )
      .then((r) => r.data),
  getCodeReview: (id: string) =>
    apiClient
      .get<{ disclaimer: string; findings: CodeReviewFinding[] }>(
        `/repositories/${id}/code-review`,
      )
      .then((r) => r.data),
  runSecurity: (id: string) =>
    apiClient
      .post<{
        disclaimer: string;
        confirmed_count: number;
        potential_risk_count: number;
        findings: SecurityFinding[];
      }>(`/repositories/${id}/security-analysis`)
      .then((r) => r.data),
  getSecurity: (id: string) =>
    apiClient
      .get<{
        disclaimer: string;
        confirmed_count: number;
        potential_risk_count: number;
        findings: SecurityFinding[];
      }>(`/repositories/${id}/security-analysis`)
      .then((r) => r.data),
  getSecuritySarif: (id: string) =>
    apiClient
      .get<Record<string, any>>(`/repositories/${id}/security-analysis/sarif`)
      .then((r) => r.data),
  runTechnicalDebt: (id: string) =>
    apiClient
      .post<{ summary: Record<string, any>; findings: TechnicalDebtFinding[] }>(
        `/repositories/${id}/technical-debt`,
      )
      .then((r) => r.data),
  getTechnicalDebt: (id: string) =>
    apiClient
      .get<{ summary: Record<string, any>; findings: TechnicalDebtFinding[] }>(
        `/repositories/${id}/technical-debt`,
      )
      .then((r) => r.data),
  generateTests: (
    id: string,
    file_path?: string,
    framework: "auto" | "pytest" | "vitest" = "auto",
  ) =>
    apiClient
      .post<{
        existing_tests: string[];
        execution_notice: string;
        suggestions: TestSuggestion[];
      }>(`/repositories/${id}/test-suggestions`, {
        file_path: file_path || null,
        framework,
      })
      .then((r) => r.data),
  getTests: (id: string) =>
    apiClient
      .get<{
        existing_tests: string[];
        execution_notice: string;
        suggestions: TestSuggestion[];
      }>(`/repositories/${id}/test-suggestions`)
      .then((r) => r.data),
  generateDoc: (id: string, doc_type: string, target_file?: string) =>
    apiClient
      .post<GeneratedDoc>(`/repositories/${id}/documentation`, {
        doc_type,
        target_file: target_file || null,
      })
      .then((r) => r.data),
  listDocs: (id: string) =>
    apiClient
      .get<GeneratedDoc[]>(`/repositories/${id}/documentation`)
      .then((r) => r.data),
  listPullRequests: (id: string) =>
    apiClient
      .get<{
        github_pull_requests: Array<Record<string, any>>;
        analyzed_pull_requests: PullRequestRecord[];
        fetch_error: string | null;
      }>(`/repositories/${id}/pull-requests`)
      .then((r) => r.data),
  analyzePullRequest: (id: string, pr_number: number) =>
    apiClient
      .post<PullRequestRecord>(`/repositories/${id}/pull-requests/analyze`, {
        pr_number,
      })
      .then((r) => r.data),
};
