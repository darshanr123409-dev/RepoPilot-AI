import React from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Wrench } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import {
  Card,
  ErrorBanner,
  LoadingState,
  SeverityBadge,
} from "@/components/common/UIPrimitives";

export function TechnicalDebtPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const debtQuery = useQuery({
    queryKey: ["technical-debt", id],
    queryFn: () => repoApi.getTechnicalDebt(id!),
  });

  const rerunMutation = useMutation({
    mutationFn: () => repoApi.runTechnicalDebt(id!),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["technical-debt", id] }),
  });

  if (debtQuery.isLoading)
    return <LoadingState label="Computing maintainability metrics..." />;
  if (debtQuery.error)
    return <ErrorBanner message={extractApiError(debtQuery.error)} />;

  const summary = debtQuery.data?.summary || {};
  const findings = debtQuery.data?.findings || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">
            Technical Debt & Maintainability
          </h1>
          <p className="text-xs text-slate-500">
            Formula:{" "}
            {summary.formula_explanation ||
              "Calculated from complexity and static findings."}
          </p>
        </div>
        <button
          onClick={() => rerunMutation.mutate()}
          disabled={rerunMutation.isPending}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-2"
        >
          {rerunMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Wrench className="w-4 h-4" />
          )}
          <span>Recalculate Metrics</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Maintainability Index</p>
          <p className="text-2xl font-bold mt-1 text-indigo-400">
            {summary.maintainability_index ?? "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Avg Cyclomatic Complexity</p>
          <p className="text-2xl font-bold mt-1">
            {summary.average_cyclomatic_complexity ?? "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Code Files Analyzed</p>
          <p className="text-2xl font-bold mt-1">
            {summary.analyzed_code_files ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Total Indicators</p>
          <p className="text-2xl font-bold mt-1">{findings.length}</p>
        </Card>
      </div>

      <div className="space-y-3">
        {findings.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            No technical debt threshold violations detected across analyzed
            source files.
          </Card>
        ) : (
          findings.map((item) => (
            <Card key={item.id} className="p-4 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={item.severity} />
                <span className="font-semibold uppercase">
                  {item.metric_name.replaceAll("_", " ")}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  Value: {item.metric_value}
                </span>
                <span className="font-mono text-indigo-400">
                  {item.file_path}:{item.line_start}-{item.line_end}
                </span>
              </div>
              <p>{item.explanation}</p>
              <p className="text-slate-500">Suggestion: {item.suggestion}</p>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
