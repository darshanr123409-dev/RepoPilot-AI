import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bot,
  Code2,
  FileCode2,
  FileText,
  FolderGit2,
  GitPullRequest,
  Network,
  ShieldAlert,
  Sparkles,
  TestTube2,
  Wrench,
} from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import {
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/common/UIPrimitives";

export function RepositoryExplorerPage() {
  const { id } = useParams<{ id: string }>();
  const repoQuery = useQuery({
    queryKey: ["repository", id],
    queryFn: () => repoApi.get(id!),
  });
  const structQuery = useQuery({
    queryKey: ["structure", id],
    queryFn: () => repoApi.getStructure(id!),
  });

  if (repoQuery.isLoading || structQuery.isLoading)
    return <LoadingState label="Loading repository explorer..." />;
  if (repoQuery.error)
    return <ErrorBanner message={extractApiError(repoQuery.error)} />;
  if (structQuery.error)
    return <ErrorBanner message={extractApiError(structQuery.error)} />;

  const repo = repoQuery.data!;
  const struct = structQuery.data!;

  if (!struct.analyzed) {
    return (
      <EmptyState
        icon={<FolderGit2 className="w-6 h-6" />}
        title="Repository not analyzed yet"
        description="Trigger an analysis run to explore files, symbols, architecture, and AI intelligence."
        action={
          <Link
            to={`/repositories/${repo.id}/analysis`}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
          >
            Go to Analysis
          </Link>
        }
      />
    );
  }

  const tools = [
    {
      to: `/repositories/${repo.id}/files`,
      label: "File Explorer",
      icon: FileCode2,
    },
    {
      to: `/repositories/${repo.id}/architecture`,
      label: "Architecture Graph",
      icon: Network,
    },
    {
      to: `/repositories/${repo.id}/chat`,
      label: "AI Repository Chat",
      icon: Bot,
    },
    {
      to: `/repositories/${repo.id}/impact`,
      label: "Dependency Impact",
      icon: Sparkles,
    },
    {
      to: `/repositories/${repo.id}/pull-requests`,
      label: "Pull Request Analyzer",
      icon: GitPullRequest,
    },
    {
      to: `/repositories/${repo.id}/code-review`,
      label: "AI Code Review",
      icon: Code2,
    },
    {
      to: `/repositories/${repo.id}/security`,
      label: "Security Analysis",
      icon: ShieldAlert,
    },
    {
      to: `/repositories/${repo.id}/technical-debt`,
      label: "Technical Debt",
      icon: Wrench,
    },
    {
      to: `/repositories/${repo.id}/tests`,
      label: "Test Intelligence",
      icon: TestTube2,
    },
    {
      to: `/repositories/${repo.id}/documentation`,
      label: "Documentation Generator",
      icon: FileText,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{repo.full_name}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {repo.description || repo.github_url}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Symbols Extracted</p>
          <p className="text-2xl font-bold mt-1">
            {struct.summary?.symbols_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Dependency Edges</p>
          <p className="text-2xl font-bold mt-1">
            {struct.summary?.dependency_edges_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Security Findings</p>
          <p className="text-2xl font-bold mt-1">
            {struct.summary?.security_findings_count ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">RAG Chunks Indexed</p>
          <p className="text-2xl font-bold mt-1">
            {struct.summary?.chunks_indexed ?? 0}
          </p>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Detected Frameworks</h2>
          <div className="flex flex-wrap gap-2">
            {(struct.frameworks || []).length > 0 ? (
              struct.frameworks.map((fw) => (
                <span
                  key={fw}
                  className="px-2.5 py-1 rounded-md text-xs bg-indigo-500/10 text-indigo-400"
                >
                  {fw}
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-500">None detected</span>
            )}
          </div>
          <h3 className="text-sm font-semibold pt-2">Entry Points</h3>
          <ul className="space-y-1 text-xs font-mono text-slate-400">
            {(struct.entry_points || []).length > 0 ? (
              struct.entry_points.map((ep) => (
                <li key={ep}>
                  <Link
                    to={`/repositories/${repo.id}/files?path=${encodeURIComponent(ep)}`}
                    className="hover:text-indigo-400"
                  >
                    {ep}
                  </Link>
                </li>
              ))
            ) : (
              <li>No standard entry point filenames detected</li>
            )}
          </ul>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Manifests</h2>
          <ul className="space-y-1 text-xs font-mono text-slate-400">
            {(struct.manifests || []).length > 0 ? (
              struct.manifests.map((m) => (
                <li key={m}>
                  <Link
                    to={`/repositories/${repo.id}/files?path=${encodeURIComponent(m)}`}
                    className="hover:text-indigo-400"
                  >
                    {m}
                  </Link>
                </li>
              ))
            ) : (
              <li>No manifest files detected</li>
            )}
          </ul>
          <h3 className="text-sm font-semibold pt-2">Languages</h3>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(struct.languages || {}).map(([lang, cnt]) => (
              <span
                key={lang}
                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800"
              >
                {lang}: {cnt}
              </span>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Intelligence Workspaces</h2>
          <div className="grid grid-cols-1 gap-1.5">
            {tools.map((tool) => (
              <Link
                key={tool.to}
                to={tool.to}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-100/70 dark:bg-slate-800/60 hover:bg-indigo-600 hover:text-white transition-colors"
              >
                <tool.icon className="w-4 h-4 shrink-0" />
                <span>{tool.label}</span>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
