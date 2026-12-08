import { useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  Activity,
  Shield,
  Bot,
  Code2,
  FileCode2,
  FileText,
  FolderGit2,
  GitPullRequest,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Network,
  Radar,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  TestTube2,
  User,
  Wrench,
  X,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { authApi } from "@/services/api";

export function AppShell() {
  const { id: repoId } = useParams<{ id: string }>();
  const { user, theme, toggleTheme, clearAuth } = useAppStore();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore network errors on logout
    }
    clearAuth();
    navigate("/login");
  };

  const globalLinks = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/analyze", label: "Analyze Repo", icon: Radar },
    { to: "/history", label: "Project History", icon: History },
    { to: "/profile", label: "Profile", icon: User },
    { to: "/settings", label: "Settings", icon: Settings },
    ...(user?.role === "admin"
      ? [{ to: "/admin", label: "Administration", icon: Shield }]
      : []),
  ];

  const repoLinks = repoId
    ? [
        {
          to: `/repositories/${repoId}/analysis`,
          label: "Analysis Status",
          icon: Activity,
        },
        {
          to: `/repositories/${repoId}/explorer`,
          label: "Repo Explorer",
          icon: FolderGit2,
        },
        {
          to: `/repositories/${repoId}/files`,
          label: "File Explorer",
          icon: FileCode2,
        },
        {
          to: `/repositories/${repoId}/architecture`,
          label: "Architecture",
          icon: Network,
        },
        {
          to: `/repositories/${repoId}/chat`,
          label: "AI Repo Chat",
          icon: Bot,
        },
        {
          to: `/repositories/${repoId}/impact`,
          label: "Dependency Impact",
          icon: Sparkles,
        },
        {
          to: `/repositories/${repoId}/pull-requests`,
          label: "PR Analyzer",
          icon: GitPullRequest,
        },
        {
          to: `/repositories/${repoId}/code-review`,
          label: "AI Code Review",
          icon: Code2,
        },
        {
          to: `/repositories/${repoId}/security`,
          label: "Security Analysis",
          icon: ShieldAlert,
        },
        {
          to: `/repositories/${repoId}/technical-debt`,
          label: "Technical Debt",
          icon: Wrench,
        },
        {
          to: `/repositories/${repoId}/tests`,
          label: "Test Intelligence",
          icon: TestTube2,
        },
        {
          to: `/repositories/${repoId}/documentation`,
          label: "Docs Generator",
          icon: FileText,
        },
      ]
    : [];

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? "bg-indigo-600 text-white shadow-sm"
        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
    }`;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <Link
          to="/dashboard"
          className="flex items-center gap-2.5 font-semibold text-slate-900 dark:text-white"
        >
          <span className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white text-sm font-bold">
            RP
          </span>
          <span className="tracking-tight">RepoPilot AI</span>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto repopilot-scroll p-3 space-y-5">
        <div className="space-y-1">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Workspace
          </p>
          {globalLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={navClass}
              onClick={() => setMobileOpen(false)}
            >
              <item.icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>

        {repoLinks.length > 0 && (
          <div className="space-y-1">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Repository Tools
            </p>
            {repoLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={navClass}
                onClick={() => setMobileOpen(false)}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between px-2 py-1.5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {user?.full_name || user?.username || "Developer"}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
          </div>
          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle color theme"
            title="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-rose-500 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
            {sidebarContent}
          </div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900/60">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-semibold text-sm">RepoPilot AI</span>
          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">
          {user?.role === "admin" && repoId && (
            <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
              Administrator view: saved workspace pages are read-only. Running
              scans, changing data, and opening raw source files require the
              workspace owner.
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
