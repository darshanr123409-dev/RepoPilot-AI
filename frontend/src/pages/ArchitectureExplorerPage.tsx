import React, { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Activity,
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronRight,
  Columns,
  Cpu,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FlaskConical,
  FolderTree,
  GitFork,
  Globe,
  Layers,
  LayoutGrid,
  Link2,
  Play,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { extractApiError, repoApi } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { ArchitectureNode } from '@/types/api';
import { Card, ErrorBanner, LoadingState, ProvenanceBadge } from '@/components/common/UIPrimitives';
import { downloadTextFile } from '@/utils/format';

const LAYER_ORDER: Record<string, number> = {
  frontend: 0,
  entry_point: 1,
  api: 2,
  service: 3,
  model: 4,
  module: 5,
  test: 6,
};

const LAYER_META: Record<
  string,
  { label: string; shortLabel: string; color: string; badgeCls: string }
> = {
  frontend: {
    label: 'Presentation Layer',
    shortLabel: 'Presentation',
    color: '#06b6d4',
    badgeCls:
      'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-400 dark:border-cyan-500/30',
  },
  entry_point: {
    label: 'Entry & Bootstrap',
    shortLabel: 'Entry Point',
    color: '#8b5cf6',
    badgeCls:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/30',
  },
  api: {
    label: 'Coordination & API Layer',
    shortLabel: 'API / Routes',
    color: '#3b82f6',
    badgeCls:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-500/30',
  },
  service: {
    label: 'Services & Engines Layer',
    shortLabel: 'Services',
    color: '#6366f1',
    badgeCls:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/30',
  },
  model: {
    label: 'Persistence & Models Layer',
    shortLabel: 'Persistence',
    color: '#f59e0b',
    badgeCls:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30',
  },
  module: {
    label: 'Modules & Utilities',
    shortLabel: 'Modules',
    color: '#64748b',
    badgeCls:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-500/15 dark:text-slate-300 dark:border-slate-500/30',
  },
  test: {
    label: 'Test Suites',
    shortLabel: 'Tests',
    color: '#10b981',
    badgeCls:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
  },
};

const LANG_COLORS: Record<string, string> = {
  python: '#3b82f6',
  typescript: '#06b6d4',
  javascript: '#f59e0b',
  java: '#ef4444',
  go: '#10b981',
  c: '#6366f1',
  cpp: '#8b5cf6',
  html: '#f97316',
  css: '#ec4899',
  json: '#94a3b8',
  yaml: '#64748b',
  markdown: '#475569',
};

const FOLDER_PALETTE = [
  '#06b6d4',
  '#6366f1',
  '#f59e0b',
  '#10b981',
  '#ec4899',
  '#8b5cf6',
  '#3b82f6',
  '#f97316',
];

const CODE_LIKE_LANGS = new Set([
  'python',
  'javascript',
  'typescript',
  'java',
  'c',
  'cpp',
  'go',
  'html',
  'css',
]);

function LayerIcon({
  layer,
  className,
  style,
}: {
  layer: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  switch (layer) {
    case 'frontend':
      return <Globe className={className} style={style} />;
    case 'entry_point':
      return <Play className={className} style={style} />;
    case 'api':
      return <Server className={className} style={style} />;
    case 'service':
      return <Cpu className={className} style={style} />;
    case 'model':
      return <Database className={className} style={style} />;
    case 'test':
      return <FlaskConical className={className} style={style} />;
    default:
      return <Box className={className} style={style} />;
  }
}

interface ArchNodeData extends Record<string, unknown> {
  label: string;
  nodeKey: string;
  layer: string;
  language: string;
  accent: string;
  symCount: number;
  inDeg: number;
  outDeg: number;
  lineCount: number;
  isSelected: boolean;
  isConnected: boolean;
  dimmed: boolean;
  isDark: boolean;
  nodeStyle: 'orb' | 'card';
}

function ArchModuleNode({ data }: NodeProps<Node<ArchNodeData>>) {
  const {
    label,
    nodeKey,
    layer,
    language,
    accent,
    symCount,
    inDeg,
    outDeg,
    isSelected,
    isConnected,
    dimmed,
    isDark,
    nodeStyle,
  } = data;

  const totalDeg = inDeg + outDeg;
  const orbSize = Math.min(60, Math.max(40, 38 + Math.round(Math.sqrt(totalDeg) * 5)));

  if (nodeStyle === 'orb') {
    return (
      <div
        className="group relative flex flex-col items-center select-none transition-all duration-200"
        style={{ opacity: dimmed ? 0.22 : 1 }}
        title={`${nodeKey}\n${symCount} symbols • ${inDeg} inbound • ${outDeg} outbound`}
      >
        <Handle type="target" position={Position.Top} className="!opacity-0 !w-2 !h-2" />
        <div
          className="relative flex items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-110"
          style={{
            width: orbSize,
            height: orbSize,
            background: isSelected
              ? accent
              : isDark
                ? `radial-gradient(circle at 30% 30%, ${accent}38, #0f172a 85%)`
                : `radial-gradient(circle at 30% 30%, ${accent}24, #ffffff 85%)`,
            border: `${isSelected ? 2.5 : isConnected ? 2 : 1.75}px solid ${accent}`,
            boxShadow: isSelected
              ? `0 0 0 5px ${accent}33, 0 8px 20px -4px ${accent}55`
              : isConnected
                ? `0 0 12px ${accent}40`
                : isDark
                  ? '0 4px 12px rgba(0,0,0,0.45)'
                  : '0 3px 10px rgba(15,23,42,0.10)',
          }}
        >
          <LayerIcon
            layer={layer}
            className="w-4 h-4"
            style={{ color: isSelected ? '#ffffff' : accent } as React.CSSProperties}
          />
          {totalDeg > 0 && (
            <span
              className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center border"
              style={{
                backgroundColor: isDark ? '#0f172a' : '#ffffff',
                borderColor: accent,
                color: isDark ? '#f8fafc' : '#0f172a',
              }}
            >
              {totalDeg}
            </span>
          )}
        </div>
        <div
          className={`mt-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-semibold max-w-[148px] truncate border ${
            isSelected
              ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
              : isDark
                ? 'bg-slate-900/90 text-slate-100 border-slate-700/80'
                : 'bg-white/95 text-slate-800 border-slate-200 shadow-xs'
          }`}
        >
          {label}
        </div>
        <div className="text-[9px] text-slate-500 dark:text-slate-400 font-mono">
          {language} {symCount > 0 ? `• ${symCount} fn` : ''}
        </div>
        <Handle type="source" position={Position.Bottom} className="!opacity-0 !w-2 !h-2" />
      </div>
    );
  }

  return (
    <div
      className="relative rounded-xl px-3 py-2 text-left transition-all duration-150"
      style={{
        width: 215,
        opacity: dimmed ? 0.22 : 1,
        background: isDark ? '#0f172a' : '#ffffff',
        color: isDark ? '#f8fafc' : '#0f172a',
        borderTop: `1px solid ${isSelected ? accent : isDark ? '#334155' : '#cbd5e1'}`,
        borderRight: `1px solid ${isSelected ? accent : isDark ? '#334155' : '#cbd5e1'}`,
        borderBottom: `1px solid ${isSelected ? accent : isDark ? '#334155' : '#cbd5e1'}`,
        borderLeft: `4px solid ${accent}`,
        boxShadow: isSelected
          ? `0 0 0 3px ${accent}33`
          : isDark
            ? '0 4px 12px rgba(0,0,0,0.35)'
            : '0 2px 6px rgba(15,23,42,0.07)',
      }}
    >
      <Handle type="target" position={Position.Top} className="!opacity-0 !w-2 !h-2" />
      <div className="flex items-center gap-2">
        <span
          className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${accent}20`, color: accent }}
        >
          <LayerIcon layer={layer} className="w-3.5 h-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-[11.5px] truncate" title={nodeKey}>
            {label}
          </div>
          <div className="text-[9.5px] opacity-65 truncate font-mono" title={nodeKey}>
            {nodeKey}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between text-[9.5px] pt-1.5 mt-1.5 border-t border-slate-200/70 dark:border-slate-800">
        <span className="uppercase font-semibold tracking-wide" style={{ color: accent }}>
          {LAYER_META[layer]?.shortLabel || layer}
        </span>
        <span className="font-mono opacity-80">
          {symCount} sym • {inDeg}↓/{outDeg}↑
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} className="!opacity-0 !w-2 !h-2" />
    </div>
  );
}

function LayerBandNode({
  data,
}: NodeProps<Node<{ label: string; count: number; color: string; isDark: boolean }>>) {
  return (
    <div
      className={`px-3.5 py-2.5 rounded-xl border text-left pointer-events-none select-none shadow-xs ${
        data.isDark
          ? 'bg-slate-900/90 border-slate-700/80 text-slate-100'
          : 'bg-white/95 border-slate-200 text-slate-800'
      }`}
      style={{ width: 200, borderLeft: `4px solid ${data.color}` }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold tracking-wide">{data.label}</span>
        <span
          className="text-[10px] font-mono px-1.5 py-0.5 rounded-full font-semibold"
          style={{ backgroundColor: `${data.color}22`, color: data.color }}
        >
          {data.count}
        </span>
      </div>
    </div>
  );
}

const NODE_TYPES = {
  archModule: ArchModuleNode,
  layerBand: LayerBandNode,
};

function HealthGauge({ score, isDark }: { score: number; isDark: boolean }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const color = clamped >= 80 ? '#10b981' : clamped >= 55 ? '#f59e0b' : '#ef4444';
  const grade = clamped >= 85 ? 'A' : clamped >= 70 ? 'B' : clamped >= 55 ? 'C' : 'D';

  return (
    <div className="flex items-center gap-3">
      <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
        <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke={isDark ? '#1e293b' : '#e2e8f0'}
            strokeWidth="5"
          />
          <circle
            cx="28"
            cy="28"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute text-xs font-extrabold" style={{ color }}>
          {grade}
        </span>
      </div>
      <div>
        <div className="text-lg font-extrabold leading-tight">
          {clamped}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">/100</span>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
          Architecture Health
        </div>
      </div>
    </div>
  );
}

export function ArchitectureExplorerPage() {
  const { id } = useParams<{ id: string }>();
  const { theme } = useAppStore();
  const isDark = theme === 'dark';

  const [search, setSearch] = useState('');
  const [layerFilter, setLayerFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'split' | 'graph' | 'tree'>('split');
  const [layoutMode, setLayoutMode] = useState<'layered' | 'cluster' | 'grid'>('layered');
  const [colorBy, setColorBy] = useState<'layer' | 'folder' | 'coupling'>('layer');
  const [inspectorTab, setInspectorTab] = useState<'file' | 'patterns' | 'security'>('file');
  const [hideConfigDocs, setHideConfigDocs] = useState(true);
  const [selectedNode, setSelectedNode] = useState<ArchitectureNode | null>(null);
  const [expandedLayers, setExpandedLayers] = useState<Record<string, boolean>>({
    frontend: true,
    entry_point: true,
    api: true,
    service: true,
    model: true,
    module: true,
    test: false,
  });

  const archQuery = useQuery({
    queryKey: ['architecture', id],
    queryFn: () => repoApi.getArchitecture(id!),
  });
  const depsQuery = useQuery({
    queryKey: ['dependencies', id],
    queryFn: () => repoApi.getDependencies(id!),
  });
  const securityQuery = useQuery({
    queryKey: ['security', id],
    queryFn: () => repoApi.getSecurity(id!),
  });
  const debtQuery = useQuery({
    queryKey: ['technical-debt', id],
    queryFn: () => repoApi.getTechnicalDebt(id!),
  });

  const selectedFilePath = selectedNode?.file_path || selectedNode?.node_key || '';
  const impactQuery = useQuery({
    queryKey: ['impact-node', id, selectedFilePath],
    queryFn: () => repoApi.impactAnalysis(id!, selectedFilePath),
    enabled: Boolean(id && selectedFilePath),
    retry: false,
  });

  const rawNodes = useMemo(() => archQuery.data?.nodes || [], [archQuery.data]);
  const rawEdges = useMemo(() => archQuery.data?.edges || [], [archQuery.data]);

  const edgeCounts = useMemo(() => {
    const incoming: Record<string, number> = {};
    const outgoing: Record<string, number> = {};
    for (const e of rawEdges) {
      outgoing[e.source_node_key] = (outgoing[e.source_node_key] || 0) + 1;
      incoming[e.target_node_key] = (incoming[e.target_node_key] || 0) + 1;
    }
    return { incoming, outgoing };
  }, [rawEdges]);

  const filteredNodes = useMemo(() => {
    return rawNodes.filter((n) => {
      if (layerFilter !== 'all' && n.layer !== layerFilter) return false;
      if (hideConfigDocs && rawNodes.length > 6) {
        const lang = String(n.metadata_json?.language || '');
        const hasEdges =
          (edgeCounts.incoming[n.node_key] || 0) + (edgeCounts.outgoing[n.node_key] || 0) > 0;
        if (!CODE_LIKE_LANGS.has(lang) && !hasEdges) return false;
      }
      if (search && !n.node_key.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [rawNodes, layerFilter, hideConfigDocs, search, edgeCounts]);

  const telemetry = useMemo(() => {
    let totalSymbols = 0;
    let totalLines = 0;
    const langLines: Record<string, number> = {};
    let isolated = 0;

    for (const n of filteredNodes) {
      totalSymbols += Number(n.metadata_json?.symbol_count || 0);
      const lines = Number(n.metadata_json?.line_count || 0);
      totalLines += lines;
      const lang = String(n.metadata_json?.language || 'other').toLowerCase();
      langLines[lang] = (langLines[lang] || 0) + Math.max(1, lines);
      const deg = (edgeCounts.incoming[n.node_key] || 0) + (edgeCounts.outgoing[n.node_key] || 0);
      if (deg === 0) isolated += 1;
    }

    const totalWeight = Object.values(langLines).reduce((a, b) => a + b, 0) || 1;
    const languages = Object.entries(langLines)
      .map(([lang, count]) => ({
        lang,
        pct: Math.round((count / totalWeight) * 100),
        color: LANG_COLORS[lang] || '#64748b',
      }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6);

    const cyclesCount = depsQuery.data?.cycles?.length || 0;
    const secConfirmed = securityQuery.data?.confirmed_count || 0;
    const secPotential = securityQuery.data?.potential_risk_count || 0;
    const debtFindings = debtQuery.data?.findings || [];
    const highDebt = debtFindings.filter((f) => f.severity === 'high').length;
    const medDebt = debtFindings.filter((f) => f.severity === 'medium').length;
    const debtPenalty = Math.min(
      15,
      Math.round(((highDebt * 1.5 + medDebt * 0.4) / Math.max(1, filteredNodes.length)) * 12),
    );
    const healthScore = Math.max(
      25,
      100 - cyclesCount * 12 - secConfirmed * 8 - secPotential * 2 - debtPenalty,
    );

    return {
      totalSymbols,
      totalLines,
      isolated,
      languages,
      cyclesCount,
      healthScore,
    };
  }, [filteredNodes, edgeCounts, depsQuery.data, securityQuery.data, debtQuery.data]);

  const folderColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    let idx = 0;
    for (const n of filteredNodes) {
      const topDir = n.node_key.includes('/') ? n.node_key.split('/')[0] : '(root)';
      if (!map[topDir]) {
        map[topDir] = FOLDER_PALETTE[idx % FOLDER_PALETTE.length];
        idx += 1;
      }
    }
    return map;
  }, [filteredNodes]);

  const getNodeAccent = useCallback(
    (n: ArchitectureNode): string => {
      if (colorBy === 'folder') {
        const topDir = n.node_key.includes('/') ? n.node_key.split('/')[0] : '(root)';
        return folderColorMap[topDir] || '#64748b';
      }
      if (colorBy === 'coupling') {
        const deg = (edgeCounts.incoming[n.node_key] || 0) + (edgeCounts.outgoing[n.node_key] || 0);
        if (deg >= 6) return '#ef4444';
        if (deg >= 3) return '#f59e0b';
        if (deg >= 1) return '#06b6d4';
        return '#64748b';
      }
      return LAYER_META[n.layer]?.color || '#64748b';
    },
    [colorBy, folderColorMap, edgeCounts],
  );

  // Hierarchical tree grouped by Layer -> Directory
  const layerTree = useMemo(() => {
    const groups: Record<string, Record<string, ArchitectureNode[]>> = {};
    for (const node of filteredNodes) {
      const layer = node.layer || 'module';
      const parts = node.node_key.split('/');
      const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '(root)';
      ((groups[layer] ||= {})[dir] ||= []).push(node);
    }
    return Object.entries(groups).sort(
      (a, b) => (LAYER_ORDER[a[0]] ?? 99) - (LAYER_ORDER[b[0]] ?? 99),
    );
  }, [filteredNodes]);

  const flowNodes: Node[] = useMemo(() => {
    const selectedKey = selectedNode?.node_key;
    const connectedKeys = new Set<string>();
    if (selectedKey) {
      connectedKeys.add(selectedKey);
      rawEdges.forEach((e) => {
        if (e.source_node_key === selectedKey) connectedKeys.add(e.target_node_key);
        if (e.target_node_key === selectedKey) connectedKeys.add(e.source_node_key);
      });
    }

    const buildNode = (
      n: ArchitectureNode,
      x: number,
      y: number,
      nodeStyle: 'orb' | 'card',
    ): Node<ArchNodeData> => ({
      id: n.node_key,
      type: 'archModule',
      position: { x, y },
      data: {
        label: n.label,
        nodeKey: n.node_key,
        layer: n.layer,
        language: String(n.metadata_json?.language || 'file'),
        accent: getNodeAccent(n),
        symCount: Number(n.metadata_json?.symbol_count || 0),
        inDeg: edgeCounts.incoming[n.node_key] || 0,
        outDeg: edgeCounts.outgoing[n.node_key] || 0,
        lineCount: Number(n.metadata_json?.line_count || 0),
        isSelected: selectedKey === n.node_key,
        isConnected: Boolean(selectedKey && connectedKeys.has(n.node_key)),
        dimmed: Boolean(selectedKey && !connectedKeys.has(n.node_key)),
        isDark,
        nodeStyle,
      },
    });

    const out: Node[] = [];

    if (layoutMode === 'layered') {
      // CAST Imaging style horizontal swimlanes with left layer pill + orb nodes
      const byLayer: Record<string, ArchitectureNode[]> = {};
      filteredNodes.forEach((n) => {
        (byLayer[n.layer] ||= []).push(n);
      });
      const orderedLayers = Object.entries(byLayer).sort(
        (a, b) => (LAYER_ORDER[a[0]] ?? 99) - (LAYER_ORDER[b[0]] ?? 99),
      );
      let currentY = 20;
      const MAX_COLS = 5;
      for (const [layerKey, list] of orderedLayers) {
        const meta = LAYER_META[layerKey] || {
          label: layerKey,
          shortLabel: layerKey,
          color: '#64748b',
        };
        out.push({
          id: `__layer_band_${layerKey}`,
          type: 'layerBand',
          position: { x: 0, y: currentY + 12 },
          draggable: false,
          selectable: false,
          data: {
            label: meta.label,
            count: list.length,
            color: meta.color,
            isDark,
          },
        });

        list.forEach((n, idx) => {
          const col = idx % MAX_COLS;
          const row = Math.floor(idx / MAX_COLS);
          out.push(buildNode(n, 235 + col * 170, currentY + row * 105, 'orb'));
        });

        const totalRows = Math.max(1, Math.ceil(list.length / MAX_COLS));
        currentY += totalRows * 105 + 32;
      }
    } else if (layoutMode === 'cluster') {
      // CodeFlow style orbital cluster layout grouped by layer/folder ring
      const groups: Record<string, ArchitectureNode[]> = {};
      filteredNodes.forEach((n) => {
        const key =
          colorBy === 'folder'
            ? n.node_key.includes('/')
              ? n.node_key.split('/')[0]
              : '(root)'
            : n.layer;
        (groups[key] ||= []).push(n);
      });
      const entries = Object.entries(groups);
      const centerX = 460;
      const centerY = 340;
      const ringRadius = Math.max(180, entries.length * 42);

      entries.forEach(([, nodesInGroup], gIdx) => {
        const angle = (gIdx / Math.max(1, entries.length)) * 2 * Math.PI - Math.PI / 2;
        const gx = centerX + Math.cos(angle) * ringRadius;
        const gy = centerY + Math.sin(angle) * ringRadius;
        const innerR = Math.max(65, nodesInGroup.length * 16);

        nodesInGroup.forEach((n, idx) => {
          const subAngle = (idx / Math.max(1, nodesInGroup.length)) * 2 * Math.PI;
          const nx = gx + Math.cos(subAngle) * innerR;
          const ny = gy + Math.sin(subAngle) * innerR;
          out.push(buildNode(n, nx, ny, 'orb'));
        });
      });
    } else {
      const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(filteredNodes.length))));
      filteredNodes.forEach((n, idx) => {
        out.push(buildNode(n, (idx % cols) * 240, Math.floor(idx / cols) * 110, 'card'));
      });
    }

    return out;
  }, [filteredNodes, rawEdges, selectedNode, layoutMode, colorBy, isDark, edgeCounts, getNodeAccent]);

  const flowEdges: Edge[] = useMemo(() => {
    const visibleIds = new Set(filteredNodes.map((n) => n.node_key));
    const selectedKey = selectedNode?.node_key;
    const defaultEdgeColor = isDark ? '#334155' : '#cbd5e1';

    return rawEdges
      .filter((e) => visibleIds.has(e.source_node_key) && visibleIds.has(e.target_node_key))
      .map((e) => {
        const highlighted =
          selectedKey &&
          (e.source_node_key === selectedKey || e.target_node_key === selectedKey);
        const isOutbound = selectedKey && e.source_node_key === selectedKey;
        const strokeColor = highlighted
          ? isOutbound
            ? '#06b6d4'
            : '#10b981'
          : defaultEdgeColor;
        return {
          id: e.id,
          source: e.source_node_key,
          target: e.target_node_key,
          type: 'default',
          label: highlighted ? e.edge_type : undefined,
          animated: Boolean(highlighted),
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 14,
            height: 14,
            color: strokeColor,
          },
          style: {
            stroke: strokeColor,
            strokeWidth: highlighted ? 2.2 : 1.25,
            opacity: selectedKey && !highlighted ? 0.12 : 0.85,
          },
        };
      });
  }, [filteredNodes, rawEdges, selectedNode, isDark]);

  const topHubs = useMemo(() => {
    return [...filteredNodes]
      .map((n) => ({
        node: n,
        degree: (edgeCounts.incoming[n.node_key] || 0) + (edgeCounts.outgoing[n.node_key] || 0),
        inDeg: edgeCounts.incoming[n.node_key] || 0,
        outDeg: edgeCounts.outgoing[n.node_key] || 0,
      }))
      .sort((a, b) => b.degree - a.degree)
      .slice(0, 6);
  }, [filteredNodes, edgeCounts]);

  const affectedFiles = useMemo(() => {
    if (!impactQuery.data) return [];
    const seen = new Set<string>();
    return [...impactQuery.data.direct_dependents, ...impactQuery.data.transitive_dependents].filter(
      (f) => {
        if (seen.has(f)) return false;
        seen.add(f);
        return true;
      },
    );
  }, [impactQuery.data]);

  const relevantSecurity = useMemo(() => {
    const all = securityQuery.data?.findings || [];
    if (!selectedNode) return all;
    const path = selectedNode.file_path || selectedNode.node_key;
    return all.filter((f) => f.file_path === path);
  }, [securityQuery.data, selectedNode]);

  if (archQuery.isLoading) return <LoadingState label="Building CodeFlow & Layer architecture..." />;
  if (archQuery.error) return <ErrorBanner message={extractApiError(archQuery.error)} />;

  const handleExportGraph = () => {
    downloadTextFile(
      `repopilot-architecture-${id}.json`,
      JSON.stringify({ nodes: filteredNodes, edges: rawEdges }, null, 2),
    );
  };

  const selectedInbound = selectedNode
    ? rawEdges.filter((e) => e.target_node_key === selectedNode.node_key)
    : [];
  const selectedOutbound = selectedNode
    ? rawEdges.filter((e) => e.source_node_key === selectedNode.node_key)
    : [];

  const impactPct =
    filteredNodes.length > 0 && affectedFiles.length > 0
      ? Math.min(100, Math.round((affectedFiles.length / filteredNodes.length) * 100))
      : 0;

  return (
    <div className="space-y-3">
      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-600/10 dark:bg-indigo-500/15 border border-indigo-500/20 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight flex items-center gap-2">
              <span>Architecture Studio</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30">
                {filteredNodes.length} Modules • {flowEdges.length} Links
              </span>
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Interactive layered swimlanes, orbital dependency clusters, and live blast-radius inspection.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Canvas Layout Mode */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              onClick={() => setLayoutMode('layered')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                layoutMode === 'layered'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="CAST-style horizontal architectural swimlanes"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Layers</span>
            </button>
            <button
              onClick={() => setLayoutMode('cluster')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                layoutMode === 'cluster'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="CodeFlow-style orbital dependency clusters"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Cluster</span>
            </button>
            <button
              onClick={() => setLayoutMode('grid')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                layoutMode === 'grid'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Detailed card grid"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>

          {/* Workspace Split Switcher */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              onClick={() => setViewMode('split')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium ${
                viewMode === 'split' ? 'bg-slate-800 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
            <button
              onClick={() => setViewMode('graph')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium ${
                viewMode === 'graph' ? 'bg-slate-800 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Canvas</span>
            </button>
            <button
              onClick={() => setViewMode('tree')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium ${
                viewMode === 'tree' ? 'bg-slate-800 text-white dark:bg-slate-700' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              <span>Tree</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter modules..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-40"
            />
          </div>

          <select
            value={layerFilter}
            onChange={(e) => setLayerFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          >
            <option value="all">All Layers</option>
            {Object.keys(LAYER_ORDER).map((l) => (
              <option key={l} value={l}>
                {LAYER_META[l]?.label || l}
              </option>
            ))}
          </select>

          <button
            onClick={() => setHideConfigDocs(!hideConfigDocs)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
              hideConfigDocs
                ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950'
            }`}
          >
            {hideConfigDocs ? 'Code Only' : 'All Files'}
          </button>

          <button
            onClick={handleExportGraph}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane Studio Layout */}
      <div className="grid lg:grid-cols-12 gap-3">
        {/* Left Intelligence Sidebar */}
        {(viewMode === 'split' || viewMode === 'tree') && (
          <Card
            className={`${
              viewMode === 'tree' ? 'lg:col-span-8' : 'lg:col-span-3'
            } p-3.5 max-h-[650px] overflow-y-auto repopilot-scroll space-y-3.5`}
          >
            {/* Health Score + Color By */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <HealthGauge score={telemetry.healthScore} isDark={isDark} />
            </div>

            {/* Color By Selector */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Color By
              </div>
              <div className="grid grid-cols-3 gap-1 text-[11px]">
                {(['layer', 'folder', 'coupling'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setColorBy(mode)}
                    className={`py-1.5 px-2 rounded-lg border font-medium capitalize transition-colors ${
                      colorBy === mode
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/40 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* 4-Tile Telemetry Grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2 text-center">
                <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                  {filteredNodes.length}
                </div>
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Files
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2 text-center">
                <div className="text-base font-extrabold text-cyan-600 dark:text-cyan-400">
                  {telemetry.totalSymbols}
                </div>
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Symbols
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2 text-center">
                <div className="text-base font-extrabold text-indigo-600 dark:text-indigo-400">
                  {flowEdges.length}
                </div>
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Links
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2 text-center">
                <div className="text-base font-extrabold text-amber-600 dark:text-amber-400">
                  {telemetry.cyclesCount}
                </div>
                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Cycles
                </div>
              </div>
            </div>

            {/* LOC & Language Bar */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-extrabold">
                  {telemetry.totalLines.toLocaleString()}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  Lines of Code
                </span>
              </div>
              <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
                {telemetry.languages.map((item) => (
                  <div
                    key={item.lang}
                    style={{ width: `${Math.max(4, item.pct)}%`, backgroundColor: item.color }}
                    title={`${item.lang}: ${item.pct}%`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px]">
                {telemetry.languages.map((item) => (
                  <span key={item.lang} className="inline-flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      {item.lang} {item.pct}%
                    </span>
                  </span>
                ))}
              </div>
            </div>

            {/* Explorer Tree */}
            <div className="space-y-2">
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Explorer ({filteredNodes.length})
                </span>
                {selectedNode && (
                  <button
                    onClick={() => setSelectedNode(null)}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              {layerTree.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No modules match the active filters.
                </p>
              ) : (
                layerTree.map(([layerKey, dirMap]) => {
                  const meta = LAYER_META[layerKey] || {
                    label: layerKey,
                    shortLabel: layerKey,
                    color: '#64748b',
                    badgeCls: '',
                  };
                  const isOpen = expandedLayers[layerKey] ?? true;
                  const totalInLayer = Object.values(dirMap).reduce(
                    (sum, list) => sum + list.length,
                    0,
                  );

                  return (
                    <div
                      key={layerKey}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <button
                        onClick={() =>
                          setExpandedLayers((prev) => ({ ...prev, [layerKey]: !isOpen }))
                        }
                        className="w-full flex items-center justify-between px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate">{meta.shortLabel}</span>
                        </span>
                        <span className={`px-1.5 py-0.5 text-[10px] rounded border ${meta.badgeCls}`}>
                          {totalInLayer}
                        </span>
                      </button>

                      {isOpen && (
                        <div className="p-1.5 space-y-1.5 bg-white dark:bg-slate-900/40">
                          {Object.entries(dirMap)
                            .sort((a, b) => a[0].localeCompare(b[0]))
                            .map(([dir, items]) => (
                              <div key={dir} className="space-y-0.5">
                                <div className="px-2 text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                  {dir}/
                                </div>
                                {items.map((node) => {
                                  const active = selectedNode?.node_key === node.node_key;
                                  const inDeg = edgeCounts.incoming[node.node_key] || 0;
                                  const outDeg = edgeCounts.outgoing[node.node_key] || 0;
                                  return (
                                    <button
                                      key={node.node_key}
                                      onClick={() => {
                                        setSelectedNode(node);
                                        setInspectorTab('file');
                                      }}
                                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-[11.5px] text-left transition-colors ${
                                        active
                                          ? 'bg-indigo-600 text-white'
                                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1.5 min-w-0">
                                        <FileCode2 className="w-3 h-3 shrink-0 opacity-75" />
                                        <span className="truncate font-medium">{node.label}</span>
                                      </span>
                                      <span
                                        className={`text-[9.5px] font-mono shrink-0 ${
                                          active
                                            ? 'text-indigo-100'
                                            : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {inDeg}↓ {outDeg}↑
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        )}

        {/* Center Interactive ReactFlow Canvas */}
        {(viewMode === 'split' || viewMode === 'graph') && (
          <Card
            className={`${
              viewMode === 'graph' ? 'lg:col-span-9' : 'lg:col-span-6'
            } relative h-[650px] overflow-hidden`}
          >
            {filteredNodes.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 p-8 text-center">
                No graph nodes match your current filter. Try toggling &ldquo;All Files&rdquo; or clearing the search.
              </div>
            ) : (
              <>
                <ReactFlow
                  nodes={flowNodes}
                  edges={flowEdges}
                  nodeTypes={NODE_TYPES}
                  colorMode={theme}
                  fitView
                  fitViewOptions={{ padding: 0.18 }}
                  onNodeClick={(_evt, node) => {
                    const found = rawNodes.find((n) => n.node_key === node.id) || null;
                    if (found) {
                      setSelectedNode(found);
                      setInspectorTab('file');
                    }
                  }}
                  onPaneClick={() => setSelectedNode(null)}
                >
                  <Background
                    variant={BackgroundVariant.Dots}
                    gap={22}
                    size={1.2}
                    color={isDark ? '#1e293b' : '#cbd5e1'}
                  />
                  <Controls />
                  <MiniMap
                    zoomable
                    pannable
                    nodeColor={(n) => {
                      const found = rawNodes.find((r) => r.node_key === n.id);
                      return found ? getNodeAccent(found) : '#64748b';
                    }}
                  />
                </ReactFlow>

                {/* Floating Bottom Telemetry Pill */}
                <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur px-3 py-1.5 text-[11px] font-mono shadow-sm">
                  <span>{filteredNodes.length} files</span>
                  <span className="opacity-40">•</span>
                  <span>{flowEdges.length} links</span>
                  {selectedNode && (
                    <>
                      <span className="opacity-40">•</span>
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">
                        {affectedFiles.length} affected
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </Card>
        )}

        {/* Right 3-Tab Inspector */}
        <Card
          className={`${
            viewMode === 'tree' ? 'lg:col-span-4' : 'lg:col-span-3'
          } p-3.5 space-y-3 max-h-[650px] overflow-y-auto repopilot-scroll`}
        >
          {/* Inspector Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-950 p-1 text-[11px] font-semibold">
            <button
              onClick={() => setInspectorTab('file')}
              className={`py-1.5 rounded-md transition-colors ${
                inspectorTab === 'file'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              File
            </button>
            <button
              onClick={() => setInspectorTab('patterns')}
              className={`py-1.5 rounded-md transition-colors ${
                inspectorTab === 'patterns'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Patterns
            </button>
            <button
              onClick={() => setInspectorTab('security')}
              className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-colors ${
                inspectorTab === 'security'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <span>Security</span>
              {(securityQuery.data?.findings?.length || 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-rose-500/15 text-rose-600 dark:text-rose-400">
                  {securityQuery.data?.findings.length}
                </span>
              )}
            </button>
          </div>

          {inspectorTab === 'file' && (
            <>
              {selectedNode ? (
                <div className="space-y-3 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="font-bold truncate">{selectedNode.label}</span>
                    </div>
                    <p className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 break-all">
                      {selectedNode.node_key}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <ProvenanceBadge provenance={selectedNode.provenance} />
                      <span className="text-[11px] text-slate-600 dark:text-slate-400">
                        {selectedNode.metadata_json?.language || 'unknown'} •{' '}
                        {selectedNode.metadata_json?.line_count || 0} lines
                      </span>
                    </div>
                  </div>

                  {/* Live Blast Radius Card */}
                  <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/50 dark:bg-rose-950/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px] flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Blast Radius</span>
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                        {impactPct >= 40 ? 'CRITICAL' : impactPct >= 15 ? 'HIGH' : 'SCOPED'}
                      </span>
                    </div>

                    {impactQuery.isLoading ? (
                      <p className="text-[11px] text-slate-500">Computing downstream impact...</p>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-600 dark:text-slate-300">Impact</span>
                          <span className="font-mono font-semibold text-rose-700 dark:text-rose-300">
                            {affectedFiles.length} files ({impactPct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-rose-200/70 dark:bg-rose-950 overflow-hidden">
                          <div
                            className="h-full bg-rose-500 rounded-full transition-all"
                            style={{ width: `${Math.max(4, impactPct)}%` }}
                          />
                        </div>
                        {affectedFiles.length > 0 ? (
                          <div className="max-h-24 overflow-y-auto space-y-1 pt-1">
                            {affectedFiles.slice(0, 8).map((path) => (
                              <button
                                key={path}
                                onClick={() => {
                                  const match = rawNodes.find(
                                    (n) => n.file_path === path || n.node_key === path,
                                  );
                                  if (match) setSelectedNode(match);
                                }}
                                className="block w-full text-left font-mono text-[10.5px] truncate text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400"
                              >
                                • {path}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[10.5px] text-slate-500">
                            No downstream dependents detected.
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Connections */}
                  <div className="space-y-2">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                        <Link2 className="w-3 h-3" />
                        <span>Depends On ({selectedOutbound.length})</span>
                      </p>
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {selectedOutbound.length > 0 ? (
                          selectedOutbound.map((e) => (
                            <button
                              key={e.id}
                              onClick={() => {
                                const target = rawNodes.find(
                                  (n) => n.node_key === e.target_node_key,
                                );
                                if (target) setSelectedNode(target);
                              }}
                              className="block w-full text-left font-mono text-[11px] truncate text-cyan-700 dark:text-cyan-400 hover:underline"
                            >
                              → {e.target_node_key}
                            </button>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-500">No internal imports</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Used By ({selectedInbound.length})
                      </p>
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {selectedInbound.length > 0 ? (
                          selectedInbound.map((e) => (
                            <button
                              key={e.id}
                              onClick={() => {
                                const src = rawNodes.find(
                                  (n) => n.node_key === e.source_node_key,
                                );
                                if (src) setSelectedNode(src);
                              }}
                              className="block w-full text-left font-mono text-[11px] truncate text-emerald-700 dark:text-emerald-400 hover:underline"
                            >
                              ← {e.source_node_key}
                            </button>
                          ))
                        ) : (
                          <span className="text-[11px] text-slate-500">No internal dependents</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Symbols / Functions */}
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Functions &amp; Symbols ({(selectedNode.metadata_json?.symbols || []).length})
                    </p>
                    <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                      {(selectedNode.metadata_json?.symbols || []).length > 0 ? (
                        selectedNode.metadata_json.symbols.map((s: string) => (
                          <span
                            key={s}
                            className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 font-mono text-[10.5px]"
                          >
                            {s}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-slate-500">No symbols extracted</span>
                      )}
                    </div>
                  </div>

                  {selectedNode.file_path && (
                    <Link
                      to={`/repositories/${id}/files?path=${encodeURIComponent(selectedNode.file_path)}`}
                      className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline pt-1"
                    >
                      <span>Open in File Explorer</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-2">
                  <NetworkIconPlaceholder />
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Click any module in the Explorer or Graph to inspect its <strong>Blast Radius</strong>, connections, and functions.
                  </p>
                </div>
              )}
            </>
          )}

          {inspectorTab === 'patterns' && (
            <div className="space-y-3 text-xs">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Top Hub Modules
                </p>
                <div className="space-y-1.5">
                  {topHubs.map(({ node, degree, inDeg, outDeg }) => (
                    <button
                      key={node.node_key}
                      onClick={() => {
                        setSelectedNode(node);
                        setInspectorTab('file');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left"
                    >
                      <span className="font-mono text-[11px] truncate pr-2">{node.label}</span>
                      <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 shrink-0">
                        {degree} ({inDeg}↓/{outDeg}↑)
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Dependency Cycles ({depsQuery.data?.cycles?.length || 0})
                </p>
                {(depsQuery.data?.cycles || []).length === 0 ? (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    No circular dependencies detected.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {depsQuery.data!.cycles.slice(0, 5).map((cyc, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 font-mono text-[10.5px] break-all"
                      >
                        {cyc.join(' → ')}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-[10.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Graph Limitations
                </p>
                {(archQuery.data?.limitations || []).map((lim) => (
                  <p
                    key={lim}
                    className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed"
                  >
                    • {lim}
                  </p>
                ))}
              </div>
            </div>
          )}

          {inspectorTab === 'security' && (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {selectedNode ? `Findings in ${selectedNode.label}` : 'Repository Findings'}
                </span>
                {selectedNode && (
                  <button
                    onClick={() => setSelectedNode(null)}
                    className="text-[10.5px] text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Show All
                  </button>
                )}
              </div>
              {relevantSecurity.length === 0 ? (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-center text-[11px] text-slate-500">
                  {selectedNode
                    ? 'No security findings recorded for this file.'
                    : 'No security findings yet. Run a Security Analysis on this repo to populate findings.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {relevantSecurity.slice(0, 10).map((f) => (
                    <div
                      key={f.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] font-bold flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                          {f.rule_id}
                        </span>
                        <span className="text-[9.5px] uppercase font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400">
                          {f.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {f.explanation}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        {f.file_path}:{f.line_start}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function NetworkIconPlaceholder() {
  return (
    <div className="w-9 h-9 mx-auto rounded-full bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center">
      <GitFork className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
    </div>
  );
}
