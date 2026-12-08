import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import { Download, FileText, Loader2 } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import { useAppStore } from "@/store/useAppStore";
import {
  Card,
  ErrorBanner,
  LoadingState,
} from "@/components/common/UIPrimitives";
import { downloadTextFile, formatDate } from "@/utils/format";

const DOC_TYPES = [
  { value: "readme", label: "README.md" },
  { value: "architecture", label: "ARCHITECTURE.md" },
  { value: "api", label: "API_DOCUMENTATION.md" },
  { value: "onboarding", label: "Developer Onboarding" },
  { value: "agents", label: "AGENTS.md" },
  { value: "module", label: "Module Documentation" },
];

export function DocumentationGeneratorPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { theme } = useAppStore();

  const [docType, setDocType] = useState("readme");
  const [targetFile, setTargetFile] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorText, setEditorText] = useState("");

  const docsQuery = useQuery({
    queryKey: ["docs", id],
    queryFn: () => repoApi.listDocs(id!),
  });
  const filesQuery = useQuery({
    queryKey: ["files-list", id],
    queryFn: () => repoApi.listFiles(id!, { page_size: 200 }),
  });

  const genMutation = useMutation({
    mutationFn: () =>
      repoApi.generateDoc(
        id!,
        docType,
        docType === "module" ? targetFile : undefined,
      ),
    onSuccess: (created) => {
      setSelectedId(created.id);
      setEditorText(created.content);
      queryClient.invalidateQueries({ queryKey: ["docs", id] });
    },
  });

  const docs = docsQuery.data || [];
  const activeDoc = docs.find((d) => d.id === selectedId) || docs[0];

  useEffect(() => {
    if (activeDoc) {
      setEditorText(activeDoc.content);
    }
  }, [activeDoc]);

  if (docsQuery.isLoading)
    return <LoadingState label="Loading documentation workspace..." />;
  if (docsQuery.error)
    return <ErrorBanner message={extractApiError(docsQuery.error)} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">
          Evidence-Grounded Documentation Generator
        </h1>
        <p className="text-xs text-slate-500">
          Generate, edit, version, and download Markdown documentation.
          RepoPilot never commits files without user approval.
        </p>
      </div>

      <Card className="p-4 flex flex-col sm:flex-row gap-3">
        <select
          value={docType}
          onChange={(e) => setDocType(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        >
          {DOC_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        {docType === "module" && (
          <select
            value={targetFile}
            onChange={(e) => setTargetFile(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="">Select target file...</option>
            {(filesQuery.data?.items || []).map((f) => (
              <option key={f.id} value={f.path}>
                {f.path}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => genMutation.mutate()}
          disabled={
            genMutation.isPending || (docType === "module" && !targetFile)
          }
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          {genMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <FileText className="w-4 h-4" />
          )}
          <span>Generate Documentation</span>
        </button>
      </Card>

      {genMutation.error && (
        <ErrorBanner message={extractApiError(genMutation.error)} />
      )}

      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-4 p-3 space-y-2 max-h-[540px] overflow-y-auto repopilot-scroll">
          <p className="text-xs font-semibold text-slate-400 px-1">
            Version History ({docs.length})
          </p>
          {docs.length === 0 ? (
            <p className="text-xs text-slate-500 p-2">
              Generate your first document above.
            </p>
          ) : (
            docs.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  setSelectedId(d.id);
                  setEditorText(d.content);
                }}
                className={`w-full text-left p-2.5 rounded-lg border text-xs space-y-1 ${
                  activeDoc?.id === d.id
                    ? "border-indigo-500 bg-indigo-500/10"
                    : "border-slate-200 dark:border-slate-800"
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="truncate">{d.title}</span>
                  <span className="text-[11px] text-indigo-400">
                    v{d.version}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {formatDate(d.created_at)}
                </p>
              </button>
            ))
          )}
        </Card>

        <Card className="lg:col-span-8 overflow-hidden flex flex-col">
          {activeDoc ? (
            <>
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold">{activeDoc.title}</span>
                  <span className="ml-2 text-slate-500">
                    v{activeDoc.version}
                  </span>
                </div>
                <button
                  onClick={() =>
                    downloadTextFile(`${activeDoc.doc_type}.md`, editorText)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-indigo-600 text-white font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .md</span>
                </button>
              </div>
              <div className="h-[460px]">
                <Editor
                  height="100%"
                  language="markdown"
                  value={editorText}
                  onChange={(val) => setEditorText(val || "")}
                  theme={theme === "dark" ? "vs-dark" : "light"}
                  options={{
                    minimap: { enabled: false },
                    wordWrap: "on",
                    fontSize: 13,
                  }}
                />
              </div>
              <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                {activeDoc.provenance_notes}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500">
              Select or generate a document to edit and download.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
