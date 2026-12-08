import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  FileCode2,
  FolderGit2,
  Loader2,
  Network,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { extractApiError, isValidGitHubRepoUrl, repoApi } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { Card, EmptyState, ErrorBanner, LoadingState } from '@/components/common/UIPrimitives';
import { formatDate } from '@/utils/format';

export function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAppStore();
  const [githubUrl, setGithubUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => repoApi.list(1, 50),
    refetchInterval: (query) => {
      const items = query.state.data?.items || [];
      return items.some((r) => r.latest_analysis && ['pending', 'running'].includes(r.latest_analysis.status))
        ? 2500
        : false;
    },
  });

  const analyzeMutation = useMutation({
    mutationFn: async (url: string) => {
      // Strictly validate on GitHub before creating any DB record
      await repoApi.validate(url);
      const repo = await repoApi.create(url);
      await repoApi.analyze(repo.id);
      return repo;
    },
    onSuccess: (repo) => {
      setGithubUrl('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['repositories'] });
      navigate(`/repositories/${repo.id}/analysis`);
    },
    onError: (err) => setFormError(extractApiError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => repoApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['repositories'] }),
  });

  const repos = data?.items || [];
  const totalFiles = repos.reduce((acc, r) => acc + (r.latest_analysis?.file_count || 0), 0);
  const completedCount = repos.filter((r) => r.latest_analysis?.status === 'completed').length;

  const langTotals: Record<string, number> = {};
  const frameworkSet = new Set<string>();
  for (const r of repos) {
    for (const fw of r.frameworks_json || []) frameworkSet.add(fw);
    const lb = r.latest_analysis?.language_breakdown_json || {};
    for (const [lang, cnt] of Object.entries(lb)) {
      langTotals[lang] = (langTotals[lang] || 0) + Number(cnt);
    }
  }
  const topLangs = Object.entries(langTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = githubUrl.trim();
    const check = isValidGitHubRepoUrl(cleaned);
    if (!check.valid) {
      setFormError(check.reason || 'Invalid GitHub repository URL.');
      return;
    }
    setFormError(null);
    analyzeMutation.mutate(cleaned);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome back, {user?.full_name || user?.username}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Submit a valid public GitHub repository to run AST parsing, dependency graphs, bug &amp; security scans, and RAG indexing.
          </p>
        </div>
        <Link
          to="/history"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <span>Analysis History</span>
        </Link>
      </div>

      <Card className="p-5 space-y-3">
        <form onSubmit={handleAnalyze} className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            required
            value={githubUrl}
            onChange={(e) => {
              setGithubUrl(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="https://github.com/owner/repository (or .../tree/branch)"
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={analyzeMutation.isPending}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-semibold shrink-0"
          >
            {analyzeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{analyzeMutation.isPending ? 'Validating & Starting...' : 'Analyze Repository'}</span>
          </button>
        </form>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Only existing, non-empty public GitHub repositories are accepted and saved.</span>
        </p>
        {formError && <ErrorBanner message={formError} />}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Tracked Repositories</p>
          <p className="text-2xl font-bold mt-1">{repos.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Completed Analyses</p>
          <p className="text-2xl font-bold mt-1">{completedCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Indexed Source Files</p>
          <p className="text-2xl font-bold mt-1">{totalFiles.toLocaleString()}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Detected Frameworks</p>
          <p className="text-2xl font-bold mt-1">{frameworkSet.size}</p>
        </Card>
      </div>

      {repos.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Language Distribution (Files)</h2>
            {topLangs.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">Run an analysis to populate language statistics.</p>
            ) : (
              <div className="space-y-2.5">
                {topLangs.map(([lang, count]) => (
                  <div key={lang} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="capitalize font-medium">{lang}</span>
                      <span className="text-slate-600 dark:text-slate-400">{count} files</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full"
                        style={{ width: `${Math.min(100, (count / Math.max(1, totalFiles)) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Detected Frameworks &amp; Ecosystems</h2>
            {frameworkSet.size === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-400">No frameworks detected across analyzed repositories yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {Array.from(frameworkSet).map((fw) => (
                  <span
                    key={fw}
                    className="px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20"
                  >
                    {fw}
                  </span>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <div className="space-y-3">
        <h2 className="text-base font-semibold">Recent Repositories</h2>
        {isLoading ? (
          <LoadingState label="Loading your repositories..." />
        ) : error ? (
          <ErrorBanner message={extractApiError(error)} />
        ) : repos.length === 0 ? (
          <EmptyState
            icon={<FolderGit2 className="w-6 h-6" />}
            title="No repositories analyzed yet"
            description="Paste any valid public GitHub URL above to inspect its architecture tree, dependencies, bugs, security findings, and chat with the code."
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {repos.map((repo) => {
              const latest = repo.latest_analysis;
              const statusColor =
                latest?.status === 'completed'
                  ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20'
                  : latest?.status === 'failed'
                    ? 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20'
                    : 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20';

              return (
                <Card key={repo.id} className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/repositories/${repo.id}/explorer`}
                            className="font-semibold text-base hover:text-indigo-600 dark:hover:text-indigo-400 truncate block"
                          >
                            {repo.full_name}
                          </Link>
                          {repo.is_private && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium rounded border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 shrink-0">
                              Private
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{repo.github_url}</p>
                      </div>
                      <span className={`px-2 py-0.5 text-[11px] font-medium rounded-md border shrink-0 ${statusColor}`}>
                        {latest ? `${latest.status} (${latest.progress_pct}%)` : 'not analyzed'}
                      </span>
                    </div>
                    {repo.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{repo.description}</p>
                    )}
                    <div className="flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Branch: {repo.default_branch}</span>
                      {latest && <span>• {latest.file_count} files</span>}
                      {repo.primary_language && <span>• {repo.primary_language}</span>}
                      <span>• Updated {formatDate(repo.updated_at)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/repositories/${repo.id}/explorer`}
                        className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Repository Explorer"
                      >
                        <FileCode2 className="w-4 h-4" />
                      </Link>
                      <Link
                        to={`/repositories/${repo.id}/architecture`}
                        className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Architecture Tree & Graph"
                      >
                        <Network className="w-4 h-4" />
                      </Link>
                      <Link
                        to={`/repositories/${repo.id}/chat`}
                        className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="AI Repository Chat"
                      >
                        <Bot className="w-4 h-4" />
                      </Link>
                      <Link
                        to={`/repositories/${repo.id}/security`}
                        className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Security Analysis"
                      >
                        <ShieldAlert className="w-4 h-4" />
                      </Link>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => deleteMutation.mutate(repo.id)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                        title="Delete repository"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <Link
                        to={`/repositories/${repo.id}/analysis`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
