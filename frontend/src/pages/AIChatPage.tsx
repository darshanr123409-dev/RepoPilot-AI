import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, ExternalLink, Loader2, Send, ShieldCheck } from "lucide-react";
import { extractApiError, repoApi } from "@/services/api";
import { ChatMessage } from "@/types/api";
import {
  Card,
  ErrorBanner,
  LoadingState,
} from "@/components/common/UIPrimitives";

const EXAMPLE_PROMPTS = [
  "Explain this repository and its main entry points.",
  "How does authentication work in this codebase?",
  "Which files contain API endpoints or database models?",
  "Where should I add a new feature or service module?",
];

export function AIChatPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [localMessages, setLocalMessages] = useState<ChatMessage[]>([]);

  const convQuery = useQuery({
    queryKey: ["conversations", id],
    queryFn: () => repoApi.listConversations(id!),
  });

  const chatMutation = useMutation({
    mutationFn: (q: string) => repoApi.chat(id!, q, activeConvId),
    onSuccess: (res) => {
      setActiveConvId(res.conversation_id);
      setQuestion("");
      queryClient.invalidateQueries({ queryKey: ["conversations", id] });
      setLocalMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: res.answer,
          citations: res.citations,
          evidence_summary: res.evidence_summary,
          created_at: new Date().toISOString(),
        },
      ]);
    },
  });

  const conversations = convQuery.data || [];
  const selectedConv =
    conversations.find((c) => c.id === activeConvId) || conversations[0];
  const messages = selectedConv ? selectedConv.messages : localMessages;

  const handleSend = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatMutation.isPending) return;
    if (!selectedConv) {
      setLocalMessages((prev) => [
        ...prev,
        {
          id: `user-${Date.now()}`,
          role: "user",
          content: trimmed,
          citations: [],
          evidence_summary: {},
          created_at: new Date().toISOString(),
        },
      ]);
    }
    chatMutation.mutate(trimmed);
  };

  if (convQuery.isLoading)
    return <LoadingState label="Loading AI conversations..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Bot className="w-5 h-5 text-indigo-500" />
            <span>AI Repository Chat (RAG)</span>
          </h1>
          <p className="text-xs text-slate-500">
            Answers are strictly grounded in retrieved repository chunks with
            file and line citations.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <ShieldCheck className="w-3.5 h-3.5" />
          Prompt Injection Boundary Active
        </span>
      </div>

      {chatMutation.error && (
        <ErrorBanner message={extractApiError(chatMutation.error)} />
      )}

      <div className="grid lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-3 p-3 space-y-2 max-h-[600px] overflow-y-auto">
          <button
            onClick={() => {
              setActiveConvId(null);
              setLocalMessages([]);
            }}
            className="w-full py-2 px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
          >
            + New Conversation
          </button>
          <div className="space-y-1 pt-2">
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveConvId(c.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs truncate ${
                  selectedConv?.id === c.id
                    ? "bg-slate-200 dark:bg-slate-800 font-semibold"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800/60"
                }`}
              >
                {c.title}
              </button>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-9 flex flex-col h-[600px]">
          <div className="flex-1 overflow-y-auto repopilot-scroll p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="space-y-4 py-8 text-center">
                <p className="text-sm text-slate-500">
                  Ask a question or pick a starter prompt:
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {EXAMPLE_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => handleSend(p)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-indigo-500"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-4 rounded-xl text-sm space-y-3 ${
                    m.role === "user"
                      ? "bg-indigo-600/10 border border-indigo-500/20 ml-8"
                      : "bg-slate-100/70 dark:bg-slate-800/60 mr-8"
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {m.role === "user" ? "You" : "RepoPilot AI"}
                  </p>
                  <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">
                    {m.content}
                  </div>
                  {m.citations && m.citations.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-400">
                        Retrieved Citations
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {m.citations.map((cit, idx) => (
                          <Link
                            key={`${cit.file_path}-${idx}`}
                            to={`/repositories/${id}/files?path=${encodeURIComponent(cit.file_path)}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200 dark:bg-slate-900 text-[11px] font-mono hover:text-indigo-400"
                          >
                            <span>
                              {cit.file_path}:{cit.start_line}-{cit.end_line}
                            </span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(question);
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about auth, endpoints, modules, or where to add a feature..."
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={chatMutation.isPending || !question.trim()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              {chatMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Ask</span>
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
