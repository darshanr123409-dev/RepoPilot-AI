import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, CheckCircle2, Loader2, Play, RefreshCw, XCircle } from 'lucide-react';
import { extractApiError, isValidGitHubRepoUrl, repoApi } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { Card, ErrorBanner, LoadingState } from '@/components/common/UIPrimitives';
import { formatBytes, formatDate } from '@/utils/format';

export function RepositoryAnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pendingRepoUrl, setPendingRepoUrl } = useAppStore();

  const [githubUrl, setGithubUrl] = useState(pendingRepoUrl || '');
  const [branch, setBranch] = useState('');
  const [validationResult, setValidationResult] = useState<any>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingRepoUrl && !id) {
      setGithubUrl(pendingRepoUrl);
    }
  }, [pendingRepoUrl, id]);

  const repoQuery = useQuery({
    queryKey: ['repository', id],
    queryFn: () => repoApi.get(id!),
    enabled: Boolean(id),
  });

  const analysisQuery = useQuery({
    queryKey: ['analysis', id],
    queryFn: () => repoApi.getAnalysis(id!),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.latest?.status;
      return status && ['pending', 'running'].includes(status) ? 1800 : false;
    },
  });

  const validateMutation = useMutation({
    mutationFn: (url: string) => {
      const check = isValidGitHubRepoUrl(url);
      if (!check.valid) throw new Error(check.reason || 'Invalid GitHub URL');
      return repoApi.validate(url);
    },
    onSuccess: (res) => {
      setValidationResult(res);
      setBranch(res.branch || '');
      setActionError(null);
    },
    onError: (err) => {
      setValidationResult(null);
      setActionError(extractApiError(err));
    },
  });

  const startNewMutation = useMutation({
    mutationFn: async () => {
      const cleaned = githubUrl.trim();
      const check = isValidGitHubRepoUrl(cleaned);
      if (!check.valid) throw new Error(check.reason || 'Invalid GitHub repository URL');
      await repoApi.validate(cleaned);
      const repo = await repoApi.create(cleaned, branch.trim() || undefined);
      await repoApi.analyze(repo.id, branch.trim() || undefined);
      return repo;
    },
    onSuccess: (repo) => {
      setPendingRepoUrl('');
      queryClient.invalidateQueries({ queryKey: ['repositories'] });
      navigate(`/repositories/${repo.id}/analysis`);
    },
    onError: (err) => setActionError(extractApiError(err)),
  });

  const reanalyzeMutation = useMutation({
    mutationFn: () => repoApi.analyze(id!, branch.trim() || undefined),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['analysis', id] });
    },
    onError: (err) => setActionError(extractApiError(err)),
  });

  if (!id) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Analyze a GitHub Repository</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Validate a public GitHub repository URL and run static code intelligence, graph extraction, and RAG indexing.
          </p>
        </div>

        <Card className="p-6 space-y-4">
          {actionError && <ErrorBanner message={actionError} />}
          <div className="space-y-2">
            <label className="text-xs font-medium">Public GitHub Repository URL</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => {
                  setGithubUrl(e.target.value);
                  setValidationResult(null);
                  if (actionError) setActionError(null);
                }}
                placeholder="https://github.com/owner/repository"
                className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
              />
              <button
                type="button"
                onClick={() => validateMutation.mutate(githubUrl)}
                disabled={validateMutation.isPending || !githubUrl.trim()}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {validateMutation.isPending ? 'Validating...' : 'Validate URL'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium">Branch (optional)</label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="Defaults to repository default branch"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
            />
          </div>

          {validationResult && (
            <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/5 text-xs space-y-1">
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                Validated: {validationResult.full_name} ({validationResult.default_branch})
              </p>
              <p className="text-slate-600 dark:text-slate-400">{validationResult.description || 'No description provided'}</p>
              <p className="text-slate-600 dark:text-slate-400">
                Language: {validationResult.primary_language || 'Unknown'} • Stars: {validationResult.stars_count}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={startNewMutation.isPending || !githubUrl.trim()}
            onClick={() => startNewMutation.mutate()}
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
          >
            {startNewMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>Start Full Repository Analysis</span>
          </button>
        </Card>
      </div>
    );
  }

  if (repoQuery.isLoading || analysisQuery.isLoading) return <LoadingState label="Loading analysis status..." />;
  if (repoQuery.error) return <ErrorBanner message={extractApiError(repoQuery.error)} />;

  const repo = repoQuery.data!;
  const latest = analysisQuery.data?.latest;
  const history = analysisQuery.data?.history || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{repo.full_name} — Analysis</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">{repo.github_url}</p>
        </div>
        <button
          onClick={() => reanalyzeMutation.mutate()}
          disabled={reanalyzeMutation.isPending}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
        >
          <RefreshCw className={`w-4 h-4 ${reanalyzeMutation.isPending ? 'animate-spin' : ''}`} />
          <span>Re-run Analysis</span>
        </button>
      </div>

      {actionError && <ErrorBanner message={actionError} />}

      {latest && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {latest.status === 'completed' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : latest.status === 'failed' ? (
                <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-500" />
              ) : (
                <Loader2 className="w-5 h-5 animate-spin text-indigo-600 dark:text-indigo-400" />
              )}
              <div>
                <p className="font-semibold capitalize">
                  Status: {latest.status} — {latest.current_stage.replaceAll('_', ' ')}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Branch: {latest.branch} {latest.commit_sha ? `• Commit ${latest.commit_sha.slice(0, 7)}` : ''}
                </p>
              </div>
            </div>
            <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{latest.progress_pct}%</span>
          </div>

          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${latest.progress_pct}%` }}
            />
          </div>

          {latest.error_message && <ErrorBanner message={latest.error_message} />}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">Files Indexed</p>
              <p className="text-lg font-bold">{latest.file_count}</p>
            </div>
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">Total Lines</p>
              <p className="text-lg font-bold">{latest.total_lines.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">Scanned Size</p>
              <p className="text-lg font-bold">{formatBytes(latest.total_bytes)}</p>
            </div>
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">Extracted Symbols</p>
              <p className="text-lg font-bold">{latest.summary_json?.symbols_count ?? 0}</p>
            </div>
          </div>

          {latest.status === 'completed' && (
            <div className="flex flex-wrap gap-2 pt-2">
              <Link
                to={`/repositories/${repo.id}/explorer`}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
              >
                Open Repository Explorer
              </Link>
              <Link
                to={`/repositories/${repo.id}/architecture`}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
              >
                View Architecture Tree &amp; Graph
              </Link>
              <Link
                to={`/repositories/${repo.id}/code-review`}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
              >
                View Bugs &amp; Suggestions
              </Link>
              <Link
                to={`/repositories/${repo.id}/security`}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
              >
                View Security Findings
              </Link>
            </div>
          )}
        </Card>
      )}

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <span>Run History</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-4">Created</th>
                <th className="py-2 pr-4">Branch</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Files</th>
                <th className="py-2">Commit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {history.map((run) => (
                <tr key={run.id}>
                  <td className="py-2 pr-4">{formatDate(run.created_at)}</td>
                  <td className="py-2 pr-4">{run.branch}</td>
                  <td className="py-2 pr-4 capitalize">{run.status}</td>
                  <td className="py-2 pr-4">{run.file_count}</td>
                  <td className="py-2 font-mono">{run.commit_sha ? run.commit_sha.slice(0, 7) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
