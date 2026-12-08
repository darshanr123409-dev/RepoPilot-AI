import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BookOpen, Search, Shield, UserCheck, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { adminApi, errorMessage } from "@/services/api";
import { Card, ErrorBanner, LoadingState } from "@/components/common/UIPrimitives";
import { useAppStore } from "@/store/useAppStore";

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

export function AdminPage() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [workspaceOffset, setWorkspaceOffset] = useState(0);
  const currentUserId = useAppStore((state) => state.user?.id);
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ["admin-overview"],
    queryFn: adminApi.overview,
  });
  const users = useQuery({
    queryKey: ["admin-users", search, offset],
    queryFn: () =>
      adminApi.users({ search: search.trim() || undefined, offset }),
  });
  const workspaces = useQuery({
    queryKey: ["admin-workspaces", search, workspaceOffset],
    queryFn: () =>
      adminApi.workspaces({
        search: search.trim() || undefined,
        offset: workspaceOffset,
      }),
  });
  const statusMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      adminApi.setUserActive(id, is_active),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-overview"] }),
      ]);
    },
  });

  const stats = overview.data
    ? [
        { label: "Total accounts", value: overview.data.users_total, icon: Users },
        { label: "Active accounts", value: overview.data.active_users, icon: UserCheck },
        { label: "Disabled accounts", value: overview.data.disabled_users, icon: Shield },
        { label: "Repositories", value: overview.data.repositories_total, icon: BookOpen },
        { label: "Analyses", value: overview.data.analyses_total, icon: Activity },
      ]
    : [];

  return (
    <div className="space-y-6">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-indigo-100 p-3 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Shield className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Administration
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage accounts and review recent workspace activity.
          </p>
        </div>
      </header>

      {overview.isError && <ErrorBanner message={errorMessage(overview.error)} />}
      {users.isError && <ErrorBanner message={errorMessage(users.error)} />}
      {workspaces.isError && (
        <ErrorBanner message={errorMessage(workspaces.error)} />
      )}
      {statusMutation.isError && (
        <ErrorBanner message={errorMessage(statusMutation.error)} />
      )}

      {overview.isPending ? (
        <LoadingState label="Loading administration overview..." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(({ label, value, icon: Icon }) => (
            <Card key={label} className="flex items-center gap-4 p-5">
              <span className="rounded-lg bg-slate-100 p-3 text-indigo-600 dark:bg-slate-800 dark:text-indigo-400">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm text-slate-500">{label}</p>
                <p className="text-2xl font-semibold text-slate-900 dark:text-white">
                  {value}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">User accounts</h2>
            <p className="text-xs text-slate-500">
              {users.data ? `${users.data.total} account(s)` : "Search and manage account access"}
            </p>
          </div>
          <label className="relative block sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setOffset(0);
                setWorkspaceOffset(0);
              }}
              placeholder="Search name, username, or email"
              aria-label="Search users"
              className="w-full rounded-lg border border-slate-300 bg-transparent py-2 pl-9 pr-3 text-sm dark:border-slate-700"
            />
          </label>
        </div>
        {users.isPending ? (
          <LoadingState label="Loading user accounts..." />
        ) : users.data?.users.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-3 font-medium">Account</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 text-right font-medium">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users.data.users.map((user) => (
                  <tr key={user.id}>
                    <td className="px-4 py-3">
                      <Link
                        to={`/admin/users/${user.id}`}
                        className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {user.full_name || user.username}
                      </Link>
                      <p className="text-xs text-slate-500">
                        @{user.username} · {user.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-300">
                      {user.role}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-1 text-xs ${
                          user.is_active
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                        }`}
                      >
                        {user.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatDate(user.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={statusMutation.isPending || user.id === currentUserId}
                        onClick={() =>
                          statusMutation.mutate({
                            id: user.id,
                            is_active: !user.is_active,
                          })
                        }
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        title={
                          user.id === currentUserId
                            ? "You cannot disable your own account"
                            : undefined
                        }
                      >
                        {user.is_active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            {search ? "No accounts match your search." : "No accounts found."}
          </p>
        )}
        {users.data && users.data.total > users.data.limit && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 dark:border-slate-800">
            <p className="text-xs text-slate-500">
              Showing {offset + 1}–{Math.min(offset + users.data.users.length, users.data.total)} of{" "}
              {users.data.total}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - users.data!.limit))}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-50 dark:border-slate-700"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={offset + users.data.limit >= users.data.total}
                onClick={() => setOffset(offset + users.data!.limit)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-50 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="font-semibold text-slate-900 dark:text-white">
            All user workspaces
          </h2>
          <p className="text-xs text-slate-500">
            Read-only repository and saved feature summaries across accounts.
          </p>
        </div>
        {workspaces.isPending ? (
          <LoadingState label="Loading user workspaces..." />
        ) : workspaces.data?.workspaces.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-4 py-3 font-medium">Repository</th>
                    <th className="px-4 py-3 font-medium">Account</th>
                    <th className="px-4 py-3 font-medium">Language</th>
                    <th className="px-4 py-3 font-medium">Latest analysis</th>
                    <th className="px-4 py-3 text-right font-medium">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {workspaces.data.workspaces.map((workspace) => (
                    <tr key={workspace.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {workspace.full_name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {workspace.is_private ? "Private" : "Public"} ·{" "}
                          {workspace.default_branch}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/admin/users/${workspace.user_id}`}
                          className="text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          @{workspace.owner_username}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {workspace.primary_language || "Unknown"}
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-500">
                        {workspace.latest_analysis?.status || "Not analyzed"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/admin/workspaces/${workspace.id}`}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-indigo-600 hover:bg-slate-100 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-slate-800"
                        >
                          Workspace
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {workspaces.data.total > workspaces.data.limit && (
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                <p className="text-xs text-slate-500">
                  Showing {workspaceOffset + 1}–
                  {Math.min(
                    workspaceOffset + workspaces.data.workspaces.length,
                    workspaces.data.total,
                  )}{" "}
                  of {workspaces.data.total}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={workspaceOffset === 0}
                    onClick={() =>
                      setWorkspaceOffset(
                        Math.max(0, workspaceOffset - workspaces.data!.limit),
                      )
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-50 dark:border-slate-700"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={
                      workspaceOffset + workspaces.data.limit >=
                      workspaces.data.total
                    }
                    onClick={() =>
                      setWorkspaceOffset(
                        workspaceOffset + workspaces.data!.limit,
                      )
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-50 dark:border-slate-700"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">
            {search
              ? "No workspaces match your search."
              : "No workspaces have been saved."}
          </p>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="font-semibold text-slate-900 dark:text-white">Recent activity</h2>
        </div>
        {overview.data?.recent_activity.length ? (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {overview.data.recent_activity.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  <span className="font-medium">{item.username || "Deleted account"}</span>
                  {" · "}
                  {item.action.replaceAll(".", " ")}
                  {" · "}
                  {item.resource_type}
                </p>
                <time className="text-xs text-slate-500">{formatDate(item.created_at)}</time>
              </li>
            ))}
          </ul>
        ) : overview.isPending ? (
          <LoadingState label="Loading activity..." />
        ) : (
          <p className="p-8 text-center text-sm text-slate-500">No recent activity.</p>
        )}
      </Card>
    </div>
  );
}