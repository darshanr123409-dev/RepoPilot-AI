import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from '@/pages/DashboardPage';
import { ArchitectureExplorerPage } from '@/pages/ArchitectureExplorerPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { useAppStore } from '@/store/useAppStore';
import * as apiModule from '@/services/api';

vi.mock('@/services/api', async () => {
  const actual = await vi.importActual<typeof import('@/services/api')>('@/services/api');
  return {
    ...actual,
    repoApi: {
      ...actual.repoApi,
      list: vi.fn(),
      validate: vi.fn(),
      create: vi.fn(),
      analyze: vi.fn(),
      remove: vi.fn(),
      getArchitecture: vi.fn(),
      getDependencies: vi.fn(),
      getSecurity: vi.fn(),
      getTechnicalDebt: vi.fn(),
      impactAnalysis: vi.fn(),
    },
    authApi: {
      ...actual.authApi,
      profile: vi.fn(),
      updateMe: vi.fn(),
      deleteMe: vi.fn(),
    },
  };
});

function renderPage(ui: React.ReactElement, routePath = '/', routePattern = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[routePath]}>
        <Routes>
          <Route path={routePattern} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Workspace Pages (Dashboard, Architecture, Profile)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.getState().setAuth('test-jwt', {
      id: 'u1',
      email: 'dev@repopilot.ai',
      username: 'devuser',
      full_name: 'Dev User',
      role: 'developer',
      is_active: true,
      preferences_json: {
        job_title: 'Senior Engineer',
        skills: ['Python', 'TypeScript'],
        has_github_token: true,
      },
      created_at: '2026-11-26T00:00:00Z',
    });
  });

  it('DashboardPage renders repos, private badge, and rejects invalid non-GitHub URLs', async () => {
    vi.mocked(apiModule.repoApi.list).mockResolvedValue({
      items: [
        {
          id: 'r1',
          owner: 'acme',
          name: 'private-core',
          full_name: 'acme/private-core',
          github_url: 'https://github.com/acme/private-core',
          default_branch: 'main',
          last_commit_sha: 'abc1234',
          description: 'Internal core API',
          primary_language: 'Python',
          is_private: true,
          stars_count: 10,
          forks_count: 1,
          frameworks_json: ['FastAPI'],
          manifests_json: ['pyproject.toml'],
          entry_points_json: ['app/main.py'],
          readme_excerpt: '',
          created_at: '2026-11-26T00:00:00Z',
          updated_at: '2026-11-26T00:00:00Z',
          latest_analysis: {
            id: 'a1',
            repository_id: 'r1',
            branch: 'main',
            commit_sha: 'abc1234',
            status: 'completed',
            progress_pct: 100,
            current_stage: 'completed',
            file_count: 12,
            total_lines: 500,
            total_bytes: 12000,
            language_breakdown_json: { python: 12 },
            summary_json: {},
            error_message: null,
            started_at: null,
            completed_at: null,
            created_at: '2026-11-26T00:00:00Z',
          },
        },
      ],
      total: 1,
      page: 1,
      page_size: 50,
    });

    renderPage(<DashboardPage />, '/dashboard', '/dashboard');
    expect(await screen.findByText('acme/private-core')).toBeInTheDocument();
    expect(screen.getByText('Private')).toBeInTheDocument();
    expect(screen.getByText('FastAPI')).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/https:\/\/github\.com\/owner\/repository/i);
    fireEvent.change(input, { target: { value: 'https://evil.example.com/owner/repo' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByText(/Only github\.com repositories are supported/i)).toBeInTheDocument();
    expect(apiModule.repoApi.create).not.toHaveBeenCalled();
  });

  it('ArchitectureExplorerPage renders Tree + Graph and inspects selected module', async () => {
    vi.mocked(apiModule.repoApi.getArchitecture).mockResolvedValue({
      repository_id: 'r1',
      analysis_id: 'a1',
      nodes: [
        {
          id: 'n1',
          node_key: 'backend/app/main.py',
          label: 'main.py',
          node_type: 'entry_point',
          layer: 'entry_point',
          file_path: 'backend/app/main.py',
          provenance: 'verified',
          confidence: 1.0,
          metadata_json: { language: 'python', line_count: 42, symbol_count: 3, symbols: ['create_app'] },
        },
        {
          id: 'n2',
          node_key: 'backend/app/auth.py',
          label: 'auth.py',
          node_type: 'service',
          layer: 'service',
          file_path: 'backend/app/auth.py',
          provenance: 'verified',
          confidence: 1.0,
          metadata_json: { language: 'python', line_count: 30, symbol_count: 2, symbols: ['verify_token'] },
        },
      ],
      edges: [
        {
          id: 'e1',
          source_node_key: 'backend/app/main.py',
          target_node_key: 'backend/app/auth.py',
          edge_type: 'imports',
          provenance: 'verified',
          confidence: 1.0,
          evidence: 'backend/app/main.py:2 imports auth',
        },
      ],
      limitations: ['Static import resolution limitation.'],
    });

    vi.mocked(apiModule.repoApi.getDependencies).mockResolvedValue({
      repository_id: 'r1',
      analysis_id: 'a1',
      total_edges: 1,
      internal_edges: 1,
      external_edges: 0,
      cycles: [],
      topological_order: ['backend/app/main.py', 'backend/app/auth.py'],
      has_cycles: false,
      nodes: ['backend/app/main.py', 'backend/app/auth.py'],
      edges: [],
      limitations: [],
    });

    vi.mocked(apiModule.repoApi.getSecurity).mockResolvedValue({
      disclaimer: 'Static security scan.',
      confirmed_count: 0,
      potential_risk_count: 0,
      findings: [],
    });
    vi.mocked(apiModule.repoApi.getTechnicalDebt).mockResolvedValue({
      summary: {},
      findings: [],
    });
    vi.mocked(apiModule.repoApi.impactAnalysis).mockResolvedValue({
      target_file: 'backend/app/main.py',
      symbol_name: null,
      disclaimer: 'Static impact estimate.',
      confidence: 0.9,
      direct_dependents: ['backend/app/auth.py'],
      transitive_dependents: [],
      direct_dependencies: [],
      related_api_endpoints: [],
      potentially_affected_tests: [],
      impact_graph: { nodes: [], edges: [] },
      evidence: [],
    });

    renderPage(<ArchitectureExplorerPage />, '/repositories/r1/architecture', '/repositories/:id/architecture');
    expect(await screen.findByText(/Architecture Studio/i)).toBeInTheDocument();
    expect(screen.getByText(/Explorer \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Architecture Health/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByText('main.py')[0]);
    expect(await screen.findByText('create_app')).toBeInTheDocument();
    expect(screen.getByText(/Blast Radius/i)).toBeInTheDocument();
    expect(screen.getAllByText('backend/app/main.py').length).toBeGreaterThanOrEqual(1);
  });

  it('ProfilePage displays full details, opens edit form, adds skills, and opens delete modal', async () => {
    vi.mocked(apiModule.authApi.profile).mockResolvedValue({
      user: {
        id: 'u1',
        email: 'dev@repopilot.ai',
        username: 'devuser',
        full_name: 'Dev User',
        role: 'developer',
        is_active: true,
        preferences_json: {
          job_title: 'Senior Engineer',
          company: 'Acme Corp',
          location: 'Remote',
          skills: ['Python'],
        },
        created_at: '2026-11-26T00:00:00Z',
      },
      stats: {
        repositories_count: 2,
        analyses_count: 3,
        conversations_count: 1,
        docs_count: 4,
      },
      recent_activity: [
        {
          id: 'log1',
          action: 'repository.analyze',
          resource_type: 'repository_analysis',
          resource_id: 'a1',
          created_at: '2026-11-26T00:00:00Z',
        },
      ],
    });
    vi.mocked(apiModule.authApi.updateMe).mockResolvedValue({
      id: 'u1',
      email: 'dev@repopilot.ai',
      username: 'devuser',
      full_name: 'Dev User Updated',
      role: 'developer',
      is_active: true,
      preferences_json: { skills: ['Python', 'FastAPI'] },
      created_at: '2026-11-26T00:00:00Z',
    });

    renderPage(<ProfilePage />, '/profile', '/profile');
    expect(await screen.findByText('Senior Engineer @ Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('repository.analyze')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Edit Profile/i }));
    expect(screen.getByText(/Modify Profile Details/i)).toBeInTheDocument();

    const skillInput = screen.getByPlaceholderText(/Add skill/i);
    fireEvent.change(skillInput, { target: { value: 'FastAPI' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    await waitFor(() => expect(screen.getByText('FastAPI')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Delete Account/i }));
    expect(screen.getByText(/Delete Account Permanently/i)).toBeInTheDocument();
  });
});
