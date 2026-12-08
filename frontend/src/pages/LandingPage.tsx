import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Code2,
  FileText,
  GitBranch,
  GitPullRequest,
  Lock,
  Moon,
  Network,
  ShieldCheck,
  Sparkles,
  Sun,
  TestTube2,
} from 'lucide-react';
import { isValidGitHubRepoUrl } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';

export function LandingPage() {
  const navigate = useNavigate();
  const { token, theme, toggleTheme, setPendingRepoUrl } = useAppStore();
  const [repoUrl, setRepoUrl] = useState('https://github.com/fastapi/fastapi');
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleAnalyzeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = repoUrl.trim();
    const check = isValidGitHubRepoUrl(cleaned);
    if (!check.valid) {
      setUrlError(check.reason || 'Please enter a valid GitHub repository URL.');
      return;
    }
    setUrlError(null);
    setPendingRepoUrl(cleaned);
    navigate(token ? '/analyze' : '/register');
  };

  const features = [
    {
      icon: Network,
      title: 'Interactive Architecture Tree & Graph',
      desc: 'Explore Frontend, API, Service, and Database Model layers as both an expandable hierarchy tree and a React Flow graph.',
    },
    {
      icon: Bot,
      title: 'Evidence-Grounded AI Chat',
      desc: 'Hybrid pgvector + lexical RAG answers citing exact file paths and line ranges without hallucinating.',
    },
    {
      icon: Sparkles,
      title: 'Dependency & Change Impact',
      desc: 'BFS/DFS reachability, cycle detection, topological ordering, and affected test prediction.',
    },
    {
      icon: GitPullRequest,
      title: 'Pull Request & Code Review',
      desc: 'Inspect PR diffs, bug patterns, breaking-change risks, and structured review suggestions before merging.',
    },
    {
      icon: ShieldCheck,
      title: 'Static Security & Tech Debt',
      desc: 'Identify credential leaks, injection patterns, cyclomatic complexity, and maintainability gaps.',
    },
    {
      icon: TestTube2,
      title: 'Test & Docs Generation',
      desc: 'Generate Pytest/Vitest test scaffolds and evidence-backed README, Architecture, and API docs.',
    },
  ];

  const stack = [
    'React + TypeScript',
    'Tailwind CSS + React Flow',
    'FastAPI + Python 3.12+',
    'Tree-sitter + Python AST',
    'PostgreSQL + pgvector',
    'OpenAI Embeddings & RAG',
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold">
            <span className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white text-sm font-bold shadow-sm">
              RP
            </span>
            <span className="text-base tracking-tight">RepoPilot AI</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-300">
            <a href="#features" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              How It Works
            </a>
            <a href="#security" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              Security
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {token ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-20">
        <div className="max-w-3xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
            <GitBranch className="w-3.5 h-3.5" />
            <span>AI-Powered Repository Intelligence</span>
          </div>
          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight">
            Understand Any Codebase.{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-cyan-500 dark:from-indigo-400 dark:to-cyan-400">
              Instantly.
            </span>
          </h1>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed">
            Paste a valid public GitHub URL to map multi-language AST structure, trace architecture trees and dependency
            graphs, inspect bugs and security risks, and chat with evidence-grounded citations.
          </p>

          <form
            onSubmit={handleAnalyzeSubmit}
            className="mt-6 flex flex-col sm:flex-row gap-3 max-w-2xl mx-auto p-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 shadow-lg shadow-slate-200/60 dark:shadow-none"
          >
            <input
              type="url"
              required
              value={repoUrl}
              onChange={(e) => {
                setRepoUrl(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder="https://github.com/owner/repository"
              aria-label="GitHub repository URL"
              className="flex-1 px-4 py-3 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors shrink-0"
            >
              <span>Analyze Repository</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
          {urlError && (
            <div className="max-w-2xl mx-auto flex items-center justify-center gap-2 text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{urlError}</span>
            </div>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Static AST + Tree-sitter parsing • Never executes repository code • Strict SSRF host allowlist
          </p>
        </div>

        <div className="mt-16 grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Network className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Architecture Tree &amp; Graph Preview</span>
              </div>
              <span className="text-xs px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
                Provenance: Verified AST
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-cyan-200 dark:border-cyan-500/30 bg-cyan-50 dark:bg-cyan-500/10">
                <p className="font-semibold text-cyan-700 dark:text-cyan-400">API Layer</p>
                <p className="text-slate-600 dark:text-slate-400 mt-1">auth.py • repos.py</p>
              </div>
              <div className="p-3 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10">
                <p className="font-semibold text-indigo-700 dark:text-indigo-400">Services</p>
                <p className="text-slate-600 dark:text-slate-400 mt-1">graph.py • rag.py</p>
              </div>
              <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10">
                <p className="font-semibold text-amber-700 dark:text-amber-400">Data Models</p>
                <p className="text-slate-600 dark:text-slate-400 mt-1">models.py (19 tables)</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Navigate by architectural tree or interactive React Flow graph to inspect symbols, cycles, and file lines.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Bot className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>AI Repository Chat Preview</span>
              </div>
              <span className="text-xs px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
                Hybrid RAG + Citations
              </span>
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                <span className="font-semibold">Developer:</span> Where is repository URL validation enforced?
              </div>
              <div className="p-3 rounded-lg border border-indigo-200 dark:border-indigo-500/20 bg-indigo-50/70 dark:bg-indigo-500/5 space-y-1.5">
                <p className="font-semibold text-indigo-700 dark:text-indigo-400">Evidence:</p>
                <p className="text-slate-700 dark:text-slate-300">
                  <code>backend/app/security/ssrf.py:42-95</code> defines{' '}
                  <code>parse_github_repository_url()</code> enforcing HTTPS and host allowlisting.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 border-t border-slate-200 dark:border-slate-800">
        <div className="mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold">Full-Lifecycle Codebase Intelligence</h2>
          <p className="text-slate-600 dark:text-slate-400 mt-2">
            Built for students, developers, maintainers, and technical leads onboarding onto unfamiliar repositories.
          </p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f) => (
            <div
              key={f.title}
              className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 space-y-2.5 shadow-sm"
            >
              <f.icon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h3 className="font-semibold">{f.title}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 border-t border-slate-200 dark:border-slate-800">
        <div className="grid lg:grid-cols-2 gap-10">
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">How RepoPilot AI Works</h2>
            <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
              {[
                'Validate GitHub URL, branch, and non-empty status against strict SSRF & host allowlists.',
                'Retrieve eligible source files, manifests, and README safely via GitHub API.',
                'Parse Python, JS, TS, Java, C, C++, Go, HTML & CSS using Python AST & Tree-sitter.',
                'Compute dependency graphs, architecture trees, security rules, bugs, and complexity metrics.',
                'Chunk code with line ranges into pgvector for grounded AI Q&A, PR review & docs.',
              ].map((step, idx) => (
                <li key={step} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </div>
          <div id="security" className="space-y-4">
            <h2 className="text-2xl font-bold">Security &amp; Technology Stack</h2>
            <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/70 dark:bg-emerald-500/5 space-y-2 text-sm">
              <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                <Lock className="w-4 h-4" />
                <span>Zero Untrusted Execution Guarantee</span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">
                Repository code is never executed. Retrieved files are isolated inside untrusted-data boundaries to
                prevent prompt injection, and external writes require explicit user approval.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {stack.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>RepoPilot AI — Understand Any Codebase. Instantly.</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Create Account
            </Link>
            <span className="inline-flex items-center gap-1">
              <FileText className="w-3.5 h-3.5" /> MIT License
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
