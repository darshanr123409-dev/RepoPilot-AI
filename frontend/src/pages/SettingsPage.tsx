import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Lock, Moon, Sun, Unlink } from "lucide-react";
import { authApi, extractApiError } from "@/services/api";
import { useAppStore } from "@/store/useAppStore";
import { Card, ErrorBanner } from "@/components/common/UIPrimitives";

export function SettingsPage() {
  const { user, setUser, theme, setTheme } = useAppStore();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [githubPat, setGithubPat] = useState("");
  const [ghMessage, setGhMessage] = useState<string | null>(null);

  const prefs = (user?.preferences_json || {}) as Record<string, any>;
  const hasGithubToken = Boolean(prefs.has_github_token);
  const githubLogin = prefs.github_connected_login as string | undefined;

  const updateMutation = useMutation({
    mutationFn: () =>
      authApi.updateMe({
        full_name: fullName,
        ...(newPassword
          ? { current_password: currentPassword, new_password: newPassword }
          : {}),
      }),
    onSuccess: (updated) => {
      setUser(updated);
      setCurrentPassword("");
      setNewPassword("");
      setSavedMsg("Settings updated successfully.");
    },
  });

  const connectGhMutation = useMutation({
    mutationFn: (token: string) => authApi.connectGithubToken(token),
    onSuccess: (updated) => {
      setUser(updated);
      setGithubPat("");
      setGhMessage("Private GitHub access token verified, encrypted, and saved.");
    },
  });

  const disconnectGhMutation = useMutation({
    mutationFn: () => authApi.disconnectGithubToken(),
    onSuccess: (updated) => {
      setUser(updated);
      setGhMessage("GitHub private access token disconnected.");
    },
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Account Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage workspace appearance, private GitHub repository access, and account credentials.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="text-sm font-semibold">Appearance</h2>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`flex-1 py-2.5 px-4 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 ${
              theme === "dark"
                ? "border-indigo-500 bg-indigo-500/10 text-indigo-400"
                : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>Dark Mode</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`flex-1 py-2.5 px-4 rounded-lg border text-sm font-medium inline-flex items-center justify-center gap-2 ${
              theme === "light"
                ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                : "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Light Mode</span>
          </button>
        </div>
      </Card>

      {/* Private GitHub Repository Access */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold">Private GitHub Repository Access</h2>
          </div>
          <span
            className={`px-2 py-0.5 text-[11px] font-medium rounded-md border ${
              hasGithubToken
                ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
            }`}
          >
            {hasGithubToken ? `Connected${githubLogin ? ` (@${githubLogin})` : ""}` : "Public Repos Only"}
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Connect a read-only GitHub Personal Access Token (<code>repo</code> scope) to scan your private repositories.
          Tokens are encrypted at rest with Fernet AES before storage and are never returned to the browser.
        </p>

        {(connectGhMutation.error || disconnectGhMutation.error) && (
          <ErrorBanner message={extractApiError(connectGhMutation.error || disconnectGhMutation.error)} />
        )}
        {ghMessage && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 p-3 rounded-lg">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{ghMessage}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setGhMessage(null);
            if (githubPat.trim()) connectGhMutation.mutate(githubPat.trim());
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="password"
            value={githubPat}
            onChange={(e) => setGithubPat(e.target.value)}
            placeholder="ghp_... or github_pat_..."
            className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
          />
          <button
            type="submit"
            disabled={connectGhMutation.isPending || !githubPat.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{connectGhMutation.isPending ? "Verifying..." : "Connect Token"}</span>
          </button>
          {hasGithubToken && (
            <button
              type="button"
              disabled={disconnectGhMutation.isPending}
              onClick={() => {
                setGhMessage(null);
                disconnectGhMutation.mutate();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-semibold"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </form>
      </Card>

      <Card className="p-6 space-y-4">
        <h2 className="text-sm font-semibold">Profile &amp; Security</h2>
        {updateMutation.error && (
          <ErrorBanner message={extractApiError(updateMutation.error)} />
        )}
        {savedMsg && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 p-3 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSavedMsg(null);
            updateMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Display Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Change Password (optional)
            </p>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={updateMutation.isPending}
            className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
          >
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
          </button>
        </form>
      </Card>
    </div>
  );
}
