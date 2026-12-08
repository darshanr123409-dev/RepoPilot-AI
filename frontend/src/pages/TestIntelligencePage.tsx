import React, { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import { Download, Loader2, TestTube2 } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import { useAppStore } from "@/store/useAppStore";
import {
  Card,
  ErrorBanner,
  LoadingState,
  SeverityBadge,
} from "@/components/common/UIPrimitives";
import { downloadTextFile } from "@/utils/format";

export function TestIntelligencePage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { theme } = useAppStore();
  const [framework, setFramework] = useState<"auto" | "pytest" | "vitest">(
    "auto",
  );
  const [targetFile, setTargetFile] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const filesQuery = useQuery({
    queryKey: ["files-list", id],
    queryFn: () => repoApi.listFiles(id!, { page_size: 200 }),
  });
  const testsQuery = useQuery({
    queryKey: ["test-suggestions", id],
    queryFn: () => repoApi.getTests(id!),
  });

  const genMutation = useMutation({
    mutationFn: () =>
      repoApi.generateTests(id!, targetFile || undefined, framework),
    onSuccess: () => {
      setSelectedIdx(0);
      queryClient.invalidateQueries({ queryKey: ["test-suggestions", id] });
    },
  });

  if (testsQuery.isLoading)
    return <LoadingState label="Analyzing test coverage indicators..." />;
  if (testsQuery.error)
    return <ErrorBanner message={extractApiError(testsQuery.error)} />;

  const suggestions = testsQuery.data?.suggestions || [];
  const existingTests = testsQuery.data?.existing_tests || [];
  const active = suggestions[selectedIdx] || suggestions[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Test Intelligence & Generation</h1>
        <p className="text-xs text-slate-500">
          {testsQuery.data?.execution_notice}
        </p>
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-3">
        <select
          value={targetFile}
          onChange={(e) => setTargetFile(e.target.value)}
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        >
          <option value="">Auto-prioritize uncovered modules</option>
          {(filesQuery.data?.items || [])
            .filter((f) => !f.is_test)
            .map((f) => (
              <option key={f.id} value={f.path}>
                {f.path}
              </option>
            ))}
        </select>
        <select
          value={framework}
          onChange={(e) =>
            setFramework(e.target.value as "auto" | "pytest" | "vitest")
          }
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        >
          <option value="auto">Auto (Pytest / Vitest)</option>
          <option value="pytest">Pytest</option>
          <option value="vitest">Vitest</option>
        </select>
        <button
          onClick={() => genMutation.mutate()}
          disabled={genMutation.isPending}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          {genMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <TestTube2 className="w-4 h-4" />
          )}
          <span>Generate Test Suggestions</span>
        </button>
      </Card>

      {genMutation.error && (
        <ErrorBanner message={extractApiError(genMutation.error)} />
      )}

      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 p-4 space-y-3 max-h-[540px] overflow-y-auto repopilot-scroll">
          <div className="text-xs text-slate-500">
            Existing test files discovered:{" "}
            <span className="font-semibold">{existingTests.length}</span>
          </div>
          <div className="space-y-2">
            {suggestions.map((s, idx) => (
              <button
                key={s.id}
                onClick={() => setSelectedIdx(idx)}
                className={`w-full text-left p-3 rounded-lg border text-xs space-y-1.5 ${
                  active?.id === s.id
                    ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold truncate">
                    {s.target_file}
                  </span>
                  <SeverityBadge severity={s.priority} />
                </div>
                <p className="text-slate-500">
                  {s.framework} • {s.coverage_status.replace("_", " ")}
                </p>
                <p className="text-slate-400">{s.rationale}</p>
              </button>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-7 overflow-hidden flex flex-col">
          {active ? (
            <>
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-semibold">
                    {active.target_file}
                  </span>
                  <span className="ml-2 text-slate-500">
                    ({active.framework})
                  </span>
                </div>
                <button
                  onClick={() =>
                    downloadTextFile(
                      active.framework === "pytest"
                        ? "test_generated.py"
                        : "generated.test.ts",
                      active.generated_code,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-indigo-600 text-white font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>
              <div className="h-[400px]">
                <Editor
                  height="100%"
                  language={
                    active.framework === "pytest" ? "python" : "typescript"
                  }
                  value={active.generated_code}
                  theme={theme === "dark" ? "vs-dark" : "light"}
                  options={{
                    readOnly: true,
                    minimap: { enabled: false },
                    fontSize: 13,
                  }}
                />
              </div>
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <p className="font-semibold text-slate-400">
                  Suggested Edge Cases:
                </p>
                {active.edge_cases_json.map((ec) => (
                  <p key={ec} className="text-slate-500">
                    • {ec}
                  </p>
                ))}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500">
              No test suggestions generated yet.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
