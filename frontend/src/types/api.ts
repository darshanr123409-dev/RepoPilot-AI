export interface User {
  id: string;
  email: string;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  preferences_json: Record<string, unknown>;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface RepositoryAnalysis {
  id: string;
  repository_id: string;
  branch: string;
  commit_sha: string | null;
  status: "pending" | "running" | "completed" | "failed";
  progress_pct: number;
  current_stage: string;
  file_count: number;
  total_lines: number;
  total_bytes: number;
  language_breakdown_json: Record<string, number>;
  summary_json: Record<string, any>;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface Repository {
  id: string;
  owner: string;
  name: string;
  full_name: string;
  github_url: string;
  default_branch: string;
  last_commit_sha: string | null;
  description: string;
  primary_language: string | null;
  is_private?: boolean;
  stars_count: number;
  forks_count: number;
  frameworks_json: string[];
  manifests_json: string[];
  entry_points_json: string[];
  readme_excerpt: string;
  created_at: string;
  updated_at: string;
  latest_analysis: RepositoryAnalysis | null;
}

export interface RepoTreeNode {
  name: string;
  path: string;
  type: "dir" | "file";
  language?: string;
  line_count?: number;
  is_test?: boolean;
  is_entry_point?: boolean;
  children?: RepoTreeNode[];
}

export interface FileListItem {
  id: string;
  path: string;
  language: string;
  size_bytes: number;
  line_count: number;
  is_test: boolean;
  is_entry_point: boolean;
}

export interface CodeSymbol {
  id: string;
  file_path: string;
  symbol_type: string;
  name: string;
  qualified_name: string;
  language: string;
  start_line: number;
  end_line: number;
  signature: string;
  docstring: string;
  provenance: "verified" | "statically_inferred" | "ai_hypothesized";
  confidence: number;
}

export interface FileDetail extends FileListItem {
  content: string;
  symbols: CodeSymbol[];
}

export interface ArchitectureNode {
  id: string;
  node_key: string;
  label: string;
  node_type: string;
  layer: string;
  file_path: string | null;
  provenance: string;
  confidence: number;
  metadata_json: Record<string, any>;
}

export interface ArchitectureEdge {
  id: string;
  source_node_key: string;
  target_node_key: string;
  edge_type: string;
  provenance: string;
  confidence: number;
  evidence: string;
}

export interface ArchitectureGraph {
  repository_id: string;
  analysis_id: string | null;
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  limitations: string[];
}

export interface DependencyGraph {
  repository_id: string;
  analysis_id: string | null;
  total_edges: number;
  internal_edges: number;
  external_edges: number;
  cycles: string[][];
  topological_order: string[];
  has_cycles: boolean;
  nodes: string[];
  edges: Array<{
    source_file: string;
    target_module: string;
    resolved_file: string | null;
    dependency_type: string;
    is_external: boolean;
    provenance: string;
    confidence: number;
    line_number: number;
  }>;
  limitations: string[];
}

export interface Citation {
  file_path: string;
  start_line: number;
  end_line: number;
  symbol_name: string | null;
  score: number;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  evidence_summary: Record<string, any>;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: ChatMessage[];
}

export interface ImpactAnalysisResult {
  target_file: string;
  symbol_name: string | null;
  disclaimer: string;
  confidence: number;
  direct_dependents: string[];
  transitive_dependents: string[];
  direct_dependencies: string[];
  dependent_symbols?: string[];
  breaking_change_risks?: string[];
  related_api_endpoints: string[];
  potentially_affected_tests: Array<{
    test_file: string;
    priority: string;
    reason: string;
  }>;
  impact_graph: {
    nodes: Array<{ id: string; role: string; label: string }>;
    edges: Array<{ source: string; target: string; type: string }>;
  };
  evidence: string[];
}

export interface CodeReviewFinding {
  id: string;
  severity: string;
  category: string;
  file_path: string;
  line_start: number;
  line_end: number;
  evidence: string;
  explanation: string;
  suggested_fix: string;
  provenance: string;
}

export interface SecurityFinding {
  id: string;
  rule_id: string;
  severity: string;
  finding_status: "confirmed_pattern" | "potential_risk";
  file_path: string;
  line_start: number;
  line_end: number;
  evidence: string;
  explanation: string;
  remediation: string;
  confidence: number;
}

export interface TechnicalDebtFinding {
  id: string;
  metric_name: string;
  metric_value: number;
  severity: string;
  file_path: string;
  line_start: number;
  line_end: number;
  explanation: string;
  suggestion: string;
}

export interface TestSuggestion {
  id: string;
  target_file: string;
  framework: string;
  priority: string;
  coverage_status: string;
  rationale: string;
  edge_cases_json: string[];
  generated_code: string;
}

export interface GeneratedDoc {
  id: string;
  doc_type: string;
  title: string;
  content: string;
  version: number;
  provenance_notes: string;
  created_at: string;
}

export interface PullRequestRecord {
  id: string;
  pr_number: number;
  title: string;
  author: string;
  state: string;
  head_branch: string;
  base_branch: string;
  changed_files_count: number;
  additions: number;
  deletions: number;
  analysis_report_json: Record<string, any>;
  analyzed_at: string | null;
}
