import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitPullRequest, Loader2, ShieldAlert } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import { PullRequestRecord } from "@/types/api";
import {
  Card,
  ErrorBanner,
  LoadingState,
  SeverityBadge,
} from "@/components/common/UIPrimitives";

export function PullRequestAnalyzerPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [prInput, setPrInput] = useState("");
  const [selectedReport, setSelectedReport] =
    useState<PullRequestRecord | null>(null);

  const prQuery = useQuery({
    queryKey: ["pull-requests", id],
    queryFn: () => repoApi.listPullRequests(id!),
  });

  const analyzeMutation = useMutation({
    mutationFn: (num: number) => repoApi.analyzePullRequest(id!, num),
    onSuccess: (rec) => {
      setSelectedReport(rec);
      queryClient.invalidateQueries({ queryKey: ["pull-requests", id] });
    },
  });

  if (prQuery.isLoading)
    return <LoadingState label="Fetching public pull requests..." />;
  if (prQuery.error)
    return <ErrorBanner message={extractApiError(prQuery.error)} />;

  const githubPrs = prQuery.data?.github_pull_requests || [];
  const analyzedPrs = prQuery.data?.analyzed_pull_requests || [];
  const active = selectedReport || analyzedPrs[0] || null;
  const report = active?.analysis_report_json;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Pull Request Analyzer</h1>
        <p className="text-xs text-slate-500">
          Inspect public GitHub pull request diffs, dependency impact, and
          evidence-backed review feedback. Comments are never submitted
          automatically.
        </p>
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-3">
        <input
          type="number"
          min={1}
          value={prInput}
          onChange={(e) => setPrInput(e.target.value)}
          placeholder="Enter PR # (e.g. 12)"
          className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
        />
        <button
          onClick={() => prInput && analyzeMutation.mutate(Number(prInput))}
          disabled={analyzeMutation.isPending || !prInput}
          className="px-5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
        >
          {analyzeMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <GitPullRequest className="w-4 h-4" />
          )}
          <span>Analyze PR</span>
        </button>
      </Card>

      {analyzeMutation.error && (
        <ErrorBanner message={extractApiError(analyzeMutation.error)} />
      )}
      {prQuery.data?.fetch_error && (
        <ErrorBanner
          message={`GitHub PR fetch note: ${prQuery.data.fetch_error}`}
        />
      )}

      {githubPrs.length > 0 && (
        <Card className="p-4 space-y-2">
          <h2 className="text-sm font-semibold">Recent GitHub Pull Requests</h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {githubPrs.slice(0, 8).map((pr) => (
              <div
                key={pr.pr_number}
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">
                    #{pr.pr_number} — {pr.title}
                  </p>
                  <p className="text-slate-500">
                    {pr.author} • {pr.head_branch} → {pr.base_branch} (
                    {pr.state})
                  </p>
                </div>
                <button
                  onClick={() => analyzeMutation.mutate(pr.pr_number)}
                  className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white font-medium shrink-0"
                >
                  Analyze
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {active && report && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base">
                PR #{active.pr_number}: {active.title}
              </h2>
              <p className="text-xs text-slate-500">
                {active.changed_files_count} files changed • +{active.additions}{" "}
                / -{active.deletions}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-amber-500/10 text-amber-400">
              <ShieldAlert className="w-3.5 h-3.5" />
              Read-only draft (user approval required before GitHub writes)
            </span>
          </div>

          {(report.review_comments || []).length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">
                Evidence-Based Review Comments
              </h3>
              {report.review_comments.map((c: any, idx: number) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={c.severity} />
                    <span className="font-mono text-indigo-400">
                      {c.file_path}
                    </span>
                    <span className="text-slate-500">({c.category})</span>
                  </div>
                  <p>{c.comment}</p>
                </div>
              ))}
            </div>
          )}

          {(report.impacted_modules || []).length > 0 && (
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">Impacted Modules</h3>
              <div className="flex flex-wrap gap-1.5">
                {report.impacted_modules.map((m: string) => (
                  <span
                    key={m}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs font-mono"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
