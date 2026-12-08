import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FolderGit2, Shield } from "lucide-react";
import { adminApi, errorMessage } from "@/services/api";
import { Card, ErrorBanner, LoadingState } from "@/components/common/UIPrimitives";

export function AdminUserPage() {
  const { userId } = useParams<{ userId: string }>();
  const profile = useQuery({
    queryKey: ["admin-user", userId],
    queryFn: () => adminApi.userProfile(userId ?? ""),
    enabled: Boolean(userId),
  });

  if (profile.isPending) {
    return <LoadingState label="Loading user profile..." />;
  }
  if (profile.isError) {
    return <ErrorBanner message={errorMessage(profile.error)} />;
  }
  if (!profile.data) {
    return <ErrorBanner message="User profile is unavailable." />;
  }

  const { user, stats, workspaces, recent_activity: recentActivity } = profile.data;

  return (
    <div className="space-y-6">
      <Link
        to="/admin"
        className="inline-flex items-center gap-2 text-sm text-indigo-600 hover:underline dark:text-indigo-400"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to administration
      </Link>

      <Card className="p-6">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-indigo-100 p-3 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            <Shield className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {user.full_name || user.username}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              @{user.username} · {user.email}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 capitalize dark:bg-slate-800">
                {user.role}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 dark:bg-slate-800">
                {user.is_active ? "Active" : "Disabled"}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 dark:bg-slate-800">
                Joined {new Date(user.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Object.entries(stats).map(([label, value]) => (
          <Card key={label} className="p-5">
            <p className="text-sm capitalize text-slate-500">
              {label.replaceAll("_", " ")}
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white">
              {value}
            </p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="font-semibold text-slate-900 dark:text-white">
            User workspaces
          </h2>
        </div>
        {workspaces.length ? (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {workspaces.map((workspace) => (
              <li key={workspace.id}>
                <Link
                  to={`/admin/workspaces/${workspace.id}`}
                  className="flex items-center gap-3 p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <FolderGit2 className="h-5 w-5 shrink-0 text-indigo-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900 dark:text-white">
                      {workspace.full_name}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {workspace.github_url}
                    </span>
                  </span>
                  <span className="text-xs capitalize text-slate-500">
                    {workspace.latest_analysis?.status ?? "Not analyzed"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            This user has no saved repository workspaces.
          </p>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="font-semibold text-slate-900 dark:text-white">
            Recent account activity
          </h2>
        </div>
        {recentActivity.length ? (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {recentActivity.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between"
              >
                <span className="text-sm text-slate-700 dark:text-slate-200">
                  {item.action.replaceAll(".", " ")} · {item.resource_type}
                </span>
                <time className="text-xs text-slate-500">
                  {new Date(item.created_at).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            No recent activity.
          </p>
        )}
      </Card>
    </div>
  );
}
