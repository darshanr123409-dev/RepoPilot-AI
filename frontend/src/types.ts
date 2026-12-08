export type Finding = {
  title: string;
  category: string;
  severity: string;
  path: string;
  line: number | null;
  evidence: string;
  recommendation: string;
};
export type Analysis = {
  id: string;
  repository: {
    owner: string;
    name: string;
    full_name: string;
    description: string | null;
    html_url: string;
    default_branch: string;
    stars: number;
    forks: number;
    language: string | null;
    updated_at: string | null;
  };
  commit_sha: string;
  scanned_at: string;
  total_files: number;
  analyzed_files: number;
  total_bytes: number;
  languages: Record<string, number>;
  frameworks: string[];
  entry_points: string[];
  readme_excerpt: string | null;
  file_tree: string[];
  symbols: { name: string; kind: string; path: string; line: number }[];
  dependencies: Record<string, string[]>;
  findings: Finding[];
  limitations: string[];
};
