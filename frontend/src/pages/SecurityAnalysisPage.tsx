import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, ShieldAlert } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import { downloadTextFile } from "@/utils/format";
import {
  Card,
  ErrorBanner,
  LoadingState,
  SeverityBadge,
} from "@/components/common/UIPrimitives";

export function SecurityAnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<
    "all" | "confirmed_pattern" | "potential_risk"
  >("all");

  const secQuery = useQuery({
    queryKey: ["security", id],
    queryFn: () => repoApi.getSecurity(id!),
  });

  const rerunMutation = useMutation({
    mutationFn: () => repoApi.runSecurity(id!),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["security", id] }),
  });

  if (secQuery.isLoading)
    return <LoadingState label="Loading security intelligence..." />;
  if (secQuery.error)
    return <ErrorBanner message={extractApiError(secQuery.error)} />;

  const data = secQuery.data!;
  const filtered = data.findings.filter(
    (f) => statusFilter === "all" || f.finding_status === statusFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Security Intelligence</h1>
          <p className="text-xs text-slate-500">{data.disclaimer}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={async () => {
              const sarif = await repoApi.getSecuritySarif(id!);
              downloadTextFile(`repopilot-security-${id}.sarif.json`, JSON.stringify(sarif, null, 2));
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export SARIF</span>
          </button>
          <button
            onClick={() => rerunMutation.mutate()}
            disabled={rerunMutation.isPending}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            {rerunMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldAlert className="w-4 h-4" />
            )}
            <span>Re-scan Security</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Total Findings</p>
          <p className="text-2xl font-bold mt-1">{data.findings.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Confirmed Patterns</p>
          <p className="text-2xl font-bold mt-1 text-rose-400">
            {data.confirmed_count}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Potential Risks</p>
          <p className="text-2xl font-bold mt-1 text-amber-400">
            {data.potential_risk_count}
          </p>
        </Card>
      </div>

      <div className="flex gap-2">
        {(["all", "confirmed_pattern", "potential_risk"] as const).map(
          (tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                statusFilter === tab
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800"
              }`}
            >
              {tab === "all"
                ? "All Findings"
                : tab === "confirmed_pattern"
                  ? "Confirmed Patterns"
                  : "Potential Risks"}
            </button>
          ),
        )}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            No static security pattern matches found for this filter.
          </Card>
        ) : (
          filtered.map((item) => (
            <Card key={item.id} className="p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={item.severity} />
                <span className="font-mono font-semibold">{item.rule_id}</span>
                <span className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  {item.finding_status.replace("_", " ")}
                </span>
                <span className="font-mono text-indigo-600 dark:text-indigo-400">
                  {item.file_path}:{item.line_start}
                </span>
                <span className="ml-auto text-slate-600 dark:text-slate-400">
                  Confidence: {Math.round(item.confidence * 100)}%
                </span>
              </div>
              <pre className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-mono overflow-x-auto">
                {item.evidence}
              </pre>
              <p className="text-slate-700 dark:text-slate-300">{item.explanation}</p>
              <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                Remediation: {item.remediation}
              </p>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
