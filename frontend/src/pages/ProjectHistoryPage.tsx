import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import {
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/common/UIPrimitives";
import { formatBytes, formatDate } from "@/utils/format";

export function ProjectHistoryPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => repoApi.list(1, 100),
  });

  if (isLoading) return <LoadingState label="Loading project history..." />;
  if (error) return <ErrorBanner message={extractApiError(error)} />;

  const repos = data?.items || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Project Analysis History</h1>
        <p className="text-sm text-slate-500">
          All tracked repositories and their latest scan snapshots.
        </p>
      </div>

      {repos.length === 0 ? (
        <EmptyState
          icon={<History className="w-6 h-6" />}
          title="No project history yet"
          description="Analyze a GitHub repository to start building your audit and intelligence history."
          action={
            <Link
              to="/analyze"
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
            >
              Analyze a Repository
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="py-3 px-4">Repository</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Files</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Last Updated</th>
                  <th className="py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {repos.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4 font-semibold">{r.full_name}</td>
                    <td className="py-3 px-4 font-mono">{r.default_branch}</td>
                    <td className="py-3 px-4 capitalize">
                      {r.latest_analysis?.status || "pending"}
                    </td>
                    <td className="py-3 px-4">
                      {r.latest_analysis?.file_count ?? 0}
                    </td>
                    <td className="py-3 px-4">
                      {formatBytes(r.latest_analysis?.total_bytes ?? 0)}
                    </td>
                    <td className="py-3 px-4">{formatDate(r.updated_at)}</td>
                    <td className="py-3 px-4 space-x-3">
                      <Link
                        to={`/repositories/${r.id}/explorer`}
                        className="text-indigo-500 hover:underline font-medium"
                      >
                        Explorer
                      </Link>
                      <Link
                        to={`/repositories/${r.id}/analysis`}
                        className="text-slate-400 hover:underline"
                      >
                        Runs
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
