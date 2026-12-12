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
  Shield,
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
          label: "Analysis",
          icon: Activity,
        },
        {
          to: `/repositories/${repoId}/explorer`,
          label: "Explorer",
          icon: FolderGit2,
        },
        {
          to: `/repositories/${repoId}/files`,
          label: "Files",
          icon: FileCode2,
        },
        {
          to: `/repositories/${repoId}/architecture`,
          label: "Architecture",
          icon: Network,
        },
        {
          to: `/repositories/${repoId}/chat`,
          label: "AI Chat",
          icon: Bot,
        },
        {
          to: `/repositories/${repoId}/impact`,
          label: "Impact",
          icon: Sparkles,
        },
        {
          to: `/repositories/${repoId}/pull-requests`,
          label: "PRs",
          icon: GitPullRequest,
        },
        {
          to: `/repositories/${repoId}/code-review`,
          label: "Code Review",
          icon: Code2,
        },
        {
          to: `/repositories/${repoId}/security`,
          label: "Security",
          icon: ShieldAlert,
        },
        {
          to: `/repositories/${repoId}/technical-debt`,
          label: "Debt",
          icon: Wrench,
        },
        {
          to: `/repositories/${repoId}/tests`,
          label: "Tests",
          icon: TestTube2,
        },
        {
          to: `/repositories/${repoId}/documentation`,
          label: "Docs",
          icon: FileText,
        },
      ]
    : [];

  const topNavClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
      isActive
        ? "bg-indigo-600 text-white shadow-xs"
        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80"
    }`;

  const subNavClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
      isActive
        ? "bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30"
        : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70"
    }`;

  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? "bg-indigo-600 text-white shadow-xs"
        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      {/* Horizontal Primary Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link
              to="/dashboard"
              className="flex items-center gap-2.5 font-semibold text-slate-900 dark:text-white shrink-0"
            >
              <span className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white text-sm font-bold">
                RP
              </span>
              <span className="tracking-tight">RepoPilot AI</span>
            </Link>
          </div>

          {/* Horizontal Main Workspace Buttons */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1.5 overflow-x-auto"
          >
            {globalLinks.map((item) => (
              <NavLink key={item.to} to={item.to} className={topNavClass}>
                <item.icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right User & Theme Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block text-right leading-tight">
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[140px]">
                {user?.full_name || user?.username || "Developer"}
              </p>
              <p className="text-[11px] text-slate-500 truncate max-w-[140px]">
                {user?.email}
              </p>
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
            <button
              onClick={handleLogout}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {/* Horizontal Repository Sub-Navigation when inside a repository */}
        {repoLinks.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80">
            <nav
              aria-label="Repository tools"
              className="max-w-7xl mx-auto px-4 py-2 flex items-center gap-1.5 overflow-x-auto repopilot-scroll"
            >
              {repoLinks.map((item) => (
                <NavLink key={item.to} to={item.to} className={subNavClass}>
                  <item.icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        )}
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-68 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-full">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-semibold text-sm">RepoPilot AI</span>
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-4">
              <div className="space-y-1">
                <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Workspace
                </p>
                {globalLinks.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={mobileLinkClass}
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
                      className={mobileLinkClass}
                      onClick={() => setMobileOpen(false)}
                    >
                      <item.icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  ))}
                </div>
              )}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-rose-500 hover:bg-rose-500/10"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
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
  );
}
