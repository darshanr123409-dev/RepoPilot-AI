import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2, Sparkles } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import {
  Card,
  ErrorBanner,
  LoadingState,
} from "@/components/common/UIPrimitives";

export function DependencyImpactPage() {
  const { id } = useParams<{ id: string }>();
  const [selectedFile, setSelectedFile] = useState("");
  const [symbolName, setSymbolName] = useState("");

  const filesQuery = useQuery({
    queryKey: ["files-list", id],
    queryFn: () => repoApi.listFiles(id!, { page_size: 250 }),
  });
  const depsQuery = useQuery({
    queryKey: ["dependencies", id],
    queryFn: () => repoApi.getDependencies(id!),
  });

  useEffect(() => {
    if (!selectedFile && filesQuery.data?.items?.length) {
      setSelectedFile(filesQuery.data.items[0].path);
    }
  }, [selectedFile, filesQuery.data]);

  const impactMutation = useMutation({
    mutationFn: (path: string) =>
      repoApi.impactAnalysis(id!, path, symbolName.trim() || undefined),
  });

  if (filesQuery.isLoading || depsQuery.isLoading)
    return <LoadingState label="Loading dependency graph..." />;
  if (filesQuery.error)
    return <ErrorBanner message={extractApiError(filesQuery.error)} />;

  const files = filesQuery.data?.items || [];
  const deps = depsQuery.data;
  const result = impactMutation.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">
          Dependency & Change Impact Predictor
        </h1>
        <p className="text-xs text-slate-500">
          Select a source file to compute direct/transitive dependents, cycles,
          and suggested test priorities.
        </p>
      </div>

      <Card className="p-5 flex flex-col sm:flex-row gap-3">
        <select
          value={selectedFile}
          onChange={(e) => setSelectedFile(e.target.value)}
          className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          {files.map((f) => (
            <option key={f.id} value={f.path}>
              {f.path}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={symbolName}
          onChange={(e) => setSymbolName(e.target.value)}
          placeholder="Optional symbol (e.g. verify_user)"
          className="sm:w-64 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        />
        <button
          onClick={() => selectedFile && impactMutation.mutate(selectedFile)}
          disabled={impactMutation.isPending || !selectedFile}
          className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
        >
          {impactMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>Predict Impact</span>
        </button>
      </Card>

      {impactMutation.error && (
        <ErrorBanner message={extractApiError(impactMutation.error)} />
      )}

      {result && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              {result.disclaimer} (Confidence:{" "}
              {Math.round(result.confidence * 100)}%)
            </span>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-semibold">
                Direct Dependents ({result.direct_dependents.length})
              </h2>
              <ul className="text-xs font-mono space-y-1 text-slate-400">
                {result.direct_dependents.length ? (
                  result.direct_dependents.map((d) => <li key={d}>{d}</li>)
                ) : (
                  <li>None detected</li>
                )}
              </ul>
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-semibold">
                Transitive Dependents ({result.transitive_dependents.length})
              </h2>
              <ul className="text-xs font-mono space-y-1 text-slate-400">
                {result.transitive_dependents.length ? (
                  result.transitive_dependents.map((d) => <li key={d}>{d}</li>)
                ) : (
                  <li>None detected</li>
                )}
              </ul>
            </Card>
            <Card className="p-4 space-y-2">
              <h2 className="text-sm font-semibold">
                Potentially Affected Tests (
                {result.potentially_affected_tests.length})
              </h2>
              <ul className="text-xs space-y-1.5">
                {result.potentially_affected_tests.length ? (
                  result.potentially_affected_tests.map((t) => (
                    <li
                      key={t.test_file}
                      className="font-mono text-emerald-400"
                    >
                      [{t.priority}] {t.test_file}
                    </li>
                  ))
                ) : (
                  <li className="text-slate-500">
                    No directly mapped test files
                  </li>
                )}
              </ul>
            </Card>
          </div>

          {(result.breaking_change_risks?.length || result.dependent_symbols?.length) ? (
            <div className="grid md:grid-cols-2 gap-4">
              <Card className="p-4 space-y-2">
                <h2 className="text-sm font-semibold">Breaking Change Risks</h2>
                <ul className="text-xs space-y-1 text-amber-600 dark:text-amber-400">
                  {(result.breaking_change_risks || []).length ? (
                    result.breaking_change_risks!.map((r) => <li key={r}>• {r}</li>)
                  ) : (
                    <li className="text-slate-500">No high-risk breaking indicators detected.</li>
                  )}
                </ul>
              </Card>
              <Card className="p-4 space-y-2">
                <h2 className="text-sm font-semibold">Symbol Callers &amp; References</h2>
                <ul className="text-xs font-mono space-y-1 text-slate-600 dark:text-slate-400">
                  {(result.dependent_symbols || []).length ? (
                    result.dependent_symbols!.map((s) => <li key={s}>• {s}</li>)
                  ) : (
                    <li>No symbol-specific callers matched.</li>
                  )}
                </ul>
              </Card>
            </div>
          ) : null}

          <Card className="p-4 space-y-2">
            <h2 className="text-sm font-semibold">Import &amp; Call Evidence</h2>
            <ul className="text-xs font-mono space-y-1 text-slate-400">
              {result.evidence.map((ev) => (
                <li key={ev}>• {ev}</li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {deps && (
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Repository Graph Health</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500">Total Edges:</span>{" "}
              <span className="font-semibold">{deps.total_edges}</span>
            </div>
            <div>
              <span className="text-slate-500">Internal Edges:</span>{" "}
              <span className="font-semibold">{deps.internal_edges}</span>
            </div>
            <div>
              <span className="text-slate-500">External Modules:</span>{" "}
              <span className="font-semibold">{deps.external_edges}</span>
            </div>
            <div>
              <span className="text-slate-500">Detected Cycles:</span>{" "}
              <span className="font-semibold">{deps.cycles.length}</span>
            </div>
          </div>
          {deps.cycles.length > 0 && (
            <div className="text-xs font-mono text-amber-400 space-y-1">
              {deps.cycles.slice(0, 5).map((cycle, idx) => (
                <p key={idx}>Cycle: {cycle.join(" → ")}</p>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
