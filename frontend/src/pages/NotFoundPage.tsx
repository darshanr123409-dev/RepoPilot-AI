import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center space-y-4 bg-slate-50 dark:bg-slate-950">
      <span className="text-6xl font-bold text-indigo-500">404</span>
      <h1 className="text-2xl font-bold">Page Not Found</h1>
      <p className="text-sm text-slate-500 max-w-md">
        The requested workspace or repository view does not exist or has been
        moved.
      </p>
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Return to Dashboard</span>
      </Link>
    </div>
  );
}
