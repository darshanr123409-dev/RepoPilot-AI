import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Code2, Loader2 } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import {
  Card,
  ErrorBanner,
  LoadingState,
  ProvenanceBadge,
  SeverityBadge,
} from "@/components/common/UIPrimitives";

export function CodeReviewPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");

  const filesQuery = useQuery({
    queryKey: ["files-list", id],
    queryFn: () => repoApi.listFiles(id!, { page_size: 200 }),
  });
  const reviewQuery = useQuery({
    queryKey: ["code-review", id],
    queryFn: () => repoApi.getCodeReview(id!),
  });

  const runMutation = useMutation({
    mutationFn: () => repoApi.runCodeReview(id!, selectedFile || undefined),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["code-review", id] }),
  });

  if (reviewQuery.isLoading)
    return <LoadingState label="Loading code review findings..." />;
  if (reviewQuery.error)
    return <ErrorBanner message={extractApiError(reviewQuery.error)} />;

  const findings = (reviewQuery.data?.findings || []).filter(
    (f) =>
      severityFilter === "all" || f.severity.toLowerCase() === severityFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">AI & Static Code Review</h1>
          <p className="text-xs text-slate-500">
            {reviewQuery.data?.disclaimer}
          </p>
        </div>
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-3">
        <select
          value={selectedFile}
          onChange={(e) => setSelectedFile(e.target.value)}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        >
          <option value="">All primary repository files</option>
          {(filesQuery.data?.items || []).map((f) => (
            <option key={f.id} value={f.path}>
              {f.path}
            </option>
          ))}
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button
          onClick={() => runMutation.mutate()}
          disabled={runMutation.isPending}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          {runMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Code2 className="w-4 h-4" />
          )}
          <span>Run Code Review</span>
        </button>
      </Card>

      {runMutation.error && (
        <ErrorBanner message={extractApiError(runMutation.error)} />
      )}

      <div className="space-y-3">
        {findings.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            Click &ldquo;Run Code Review&rdquo; to inspect repository files for
            bugs, error handling, and security risks.
          </Card>
        ) : (
          findings.map((item) => (
            <Card key={item.id} className="p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={item.severity} />
                <span className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  {item.category}
                </span>
                <span className="font-mono text-indigo-600 dark:text-indigo-400">
                  {item.file_path}:{item.line_start}-{item.line_end}
                </span>
                <ProvenanceBadge provenance={item.provenance} />
              </div>
              <pre className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-mono overflow-x-auto">
                {item.evidence}
              </pre>
              <p className="text-slate-700 dark:text-slate-300">
                {item.explanation}
              </p>
              <p className="text-emerald-500">
                Suggested fix: {item.suggested_fix}
              </p>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
