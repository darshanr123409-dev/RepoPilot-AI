import React, { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  Search,
} from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import { useAppStore } from "@/store/useAppStore";
import { RepoTreeNode } from "@/types/api";
import {
  Card,
  ErrorBanner,
  LoadingState,
  ProvenanceBadge,
} from "@/components/common/UIPrimitives";
import { formatBytes, monacoLanguage } from "@/utils/format";

function TreeNodeItem({
  node,
  selectedPath,
  onSelect,
  depth = 0,
}: {
  node: RepoTreeNode;
  selectedPath: string;
  onSelect: (path: string) => void;
  depth?: number;
}) {
  const [open, setOpen] = useState(depth < 1);
  if (node.type === "dir") {
    return (
      <div>
        <button
          onClick={() => setOpen(!open)}
          className="w-full flex items-center gap-1.5 px-2 py-1 text-xs rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          )}
          <Folder className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="truncate font-medium">{node.name}</span>
        </button>
        {open &&
          (node.children || []).map((child) => (
            <TreeNodeItem
              key={child.path}
              node={child}
              selectedPath={selectedPath}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
      </div>
    );
  }

  const active = node.path === selectedPath;
  return (
    <button
      onClick={() => onSelect(node.path)}
      className={`w-full flex items-center gap-1.5 px-2 py-1 text-xs rounded text-left ${
        active
          ? "bg-indigo-600 text-white"
          : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
      }`}
      style={{ paddingLeft: `${depth * 12 + 22}px` }}
    >
      <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
      <span className="truncate">{node.name}</span>
    </button>
  );
}

export function FileExplorerPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme } = useAppStore();
  const initialPath = searchParams.get("path") || "";
  const [selectedPath, setSelectedPath] = useState(initialPath);
  const [searchText, setSearchText] = useState("");

  const structQuery = useQuery({
    queryKey: ["structure", id],
    queryFn: () => repoApi.getStructure(id!),
  });
  const listQuery = useQuery({
    queryKey: ["files-list", id, searchText],
    queryFn: () =>
      repoApi.listFiles(id!, {
        search: searchText || undefined,
        page_size: 200,
      }),
  });

  useEffect(() => {
    if (!selectedPath && listQuery.data?.items?.length) {
      setSelectedPath(listQuery.data.items[0].path);
    }
  }, [selectedPath, listQuery.data]);

  const fileQuery = useQuery({
    queryKey: ["file-detail", id, selectedPath],
    queryFn: () => repoApi.getFile(id!, selectedPath),
    enabled: Boolean(id && selectedPath),
  });

  const handleSelectFile = (path: string) => {
    setSelectedPath(path);
    setSearchParams({ path });
  };

  if (structQuery.isLoading)
    return <LoadingState label="Loading file tree..." />;
  if (structQuery.error)
    return <ErrorBanner message={extractApiError(structQuery.error)} />;

  const tree = structQuery.data?.tree || [];
  const filteredFiles = listQuery.data?.items || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-xl font-bold">File Explorer</h1>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filter file paths..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
          />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-4 xl:col-span-3 p-3 max-h-[72vh] overflow-y-auto repopilot-scroll">
          {searchText ? (
            <div className="space-y-1">
              {filteredFiles.map((f) => (
                <button
                  key={f.id}
                  onClick={() => handleSelectFile(f.path)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs truncate ${
                    f.path === selectedPath
                      ? "bg-indigo-600 text-white"
                      : "hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {f.path}
                </button>
              ))}
            </div>
          ) : (
            tree.map((node) => (
              <TreeNodeItem
                key={node.path || node.name}
                node={node}
                selectedPath={selectedPath}
                onSelect={handleSelectFile}
              />
            ))
          )}
        </Card>

        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {!selectedPath ? (
            <Card className="p-8 text-center text-sm text-slate-500">
              Select a file from the tree to inspect it.
            </Card>
          ) : fileQuery.isLoading ? (
            <LoadingState label={`Opening ${selectedPath}...`} />
          ) : fileQuery.error ? (
            <ErrorBanner message={extractApiError(fileQuery.error)} />
          ) : fileQuery.data ? (
            <>
              <Card className="overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold">
                    {fileQuery.data.path}
                  </span>
                  <div className="flex items-center gap-3 text-slate-500">
                    <span>{fileQuery.data.language}</span>
                    <span>{fileQuery.data.line_count} lines</span>
                    <span>{formatBytes(fileQuery.data.size_bytes)}</span>
                  </div>
                </div>
                <div className="h-[460px]">
                  <Editor
                    height="100%"
                    language={monacoLanguage(fileQuery.data.language)}
                    value={fileQuery.data.content}
                    theme={theme === "dark" ? "vs-dark" : "light"}
                    options={{
                      readOnly: true,
                      minimap: { enabled: false },
                      fontSize: 13,
                    }}
                  />
                </div>
              </Card>

              <Card className="p-4 space-y-3">
                <h2 className="text-sm font-semibold">
                  Extracted Symbols ({fileQuery.data.symbols.length})
                </h2>
                {fileQuery.data.symbols.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No structured symbols extracted in this file.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Name</th>
                          <th className="py-2 pr-3">Lines</th>
                          <th className="py-2">Provenance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {fileQuery.data.symbols.map((sym) => (
                          <tr key={sym.id}>
                            <td className="py-2 pr-3 font-mono text-indigo-400">
                              {sym.symbol_type}
                            </td>
                            <td className="py-2 pr-3 font-mono">
                              {sym.qualified_name}
                            </td>
                            <td className="py-2 pr-3">
                              {sym.start_line}–{sym.end_line}
                            </td>
                            <td className="py-2">
                              <ProvenanceBadge provenance={sym.provenance} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
