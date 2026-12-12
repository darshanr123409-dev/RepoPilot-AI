import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, FolderGit2 } from "lucide-react";
import { adminApi, errorMessage } from "@/services/api";
import { Card, ErrorBanner, LoadingState } from "@/components/common/UIPrimitives";

const featureLabels: Record<string, string> = {
  files: "File Explorer",
  symbols: "Code Intelligence",
  dependencies: "Dependency Analysis",
  architecture_nodes: "Architecture Nodes",
  architecture_edges: "Architecture Relationships",
  security_findings: "Security Findings",
  code_review_findings: "Code Review Findings",
  technical_debt_findings: "Technical Debt",
  test_suggestions: "Test Intelligence",
  documentation_items: "Generated Documentation",
  conversations: "AI Repo Chat",
  pull_requests: "Pull Request Analysis",
};

const featurePortals = [
  { label: "Analysis history", path: "analysis" },
  { label: "Repository explorer", path: "explorer" },
  { label: "File inventory", path: "files" },
  { label: "Architecture", path: "architecture" },
  { label: "AI repository chat", path: "chat" },
  { label: "Dependency impact", path: "impact" },
  { label: "Pull request analysis", path: "pull-requests" },
  { label: "Code review", path: "code-review" },
  { label: "Security analysis", path: "security" },
  { label: "Technical debt", path: "technical-debt" },
  { label: "Test intelligence", path: "tests" },
  { label: "Documentation", path: "documentation" },
];

export function AdminWorkspacePage() {
  const { repositoryId } = useParams<{ repositoryId: string }>();
  const workspace = useQuery({
    queryKey: ["admin-workspace", repositoryId],
    queryFn: () => adminApi.workspace(repositoryId ?? ""),
    enabled: Boolean(repositoryId),
  });

  if (workspace.isPending) {
    return <LoadingState label="Loading read-only workspace view..." />;
  }
  if (workspace.isError) {
    return <ErrorBanner message={errorMessage(workspace.error)} />;
  }
  if (!workspace.data) {
    return <ErrorBanner message="Workspace is unavailable." />;
  }

  const { workspace: repository, analyses, feature_counts: featureCounts } =
    workspace.data;

  return (
    <div className="space-y-6">
      <Link
        to="/admin"
        className="inline-flex items-center gap-2 text-sm text-indigo-600 hover:underline dark:text-indigo-400"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to administration
      </Link>

      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <FolderGit2 className="h-7 w-7 shrink-0 text-indigo-500" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {repository.full_name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Owned by {repository.owner_full_name || repository.owner_username}{" "}
              (@{repository.owner_username}) · {repository.owner_email}
            </p>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
              {repository.description || "No repository description."}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Branch: {repository.default_branch} · Language:{" "}
              {repository.primary_language || "Unknown"} ·{" "}
              {repository.is_private ? "Private" : "Public"}
            </p>
          </div>
          <a
            href={repository.github_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-2 text-sm text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View repository
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900 dark:text-white">
          Saved feature data
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(featureCounts).map(([key, count]) => (
            <Card key={key} className="p-4">
              <p className="text-sm text-slate-500">
                {featureLabels[key] ?? key.replaceAll("_", " ")}
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">
                {count}
              </p>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900 dark:text-white">
          Feature portals
        </h2>
        <div className="flex flex-wrap gap-2">
          {featurePortals.map((portal) => (
            <Link
              key={portal.path}
              to={`/repositories/${repository.id}/${portal.path}`}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-indigo-600 hover:bg-slate-100 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-slate-800"
            >
              {portal.label}
            </Link>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Existing saved reports are view-only. Generating reports, changing
          data, and opening raw source files still require the account owner.
        </p>
      </section>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="font-semibold text-slate-900 dark:text-white">
            Analysis history
          </h2>
        </div>
        {analyses.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Branch</th>
                  <th className="px-4 py-3 font-medium">Files</th>
                  <th className="px-4 py-3 font-medium">Lines</th>
                  <th className="px-4 py-3 font-medium">Languages</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {analyses.map((analysis) => (
                  <tr key={analysis.id}>
                    <td className="px-4 py-3 capitalize">{analysis.status}</td>
                    <td className="px-4 py-3">{analysis.branch}</td>
                    <td className="px-4 py-3">{analysis.file_count}</td>
                    <td className="px-4 py-3">{analysis.total_lines}</td>
                    <td className="px-4 py-3">
                      {Object.keys(analysis.language_breakdown_json).join(", ") ||
                        "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {new Date(analysis.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            No saved analyses for this workspace.
          </p>
        )}
      </Card>

      <p className="text-xs text-slate-500">
        This is a read-only administration view. It excludes raw repository
        file contents, passwords, and GitHub tokens.
      </p>
    </div>
  );
}
