import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  Play,
  Terminal,
  XCircle,
} from 'lucide-react';
import { RoadmapMilestone, UnitTestResult } from '../types/browser';
import { RUST_WORKSPACE_FILES } from '../data/rustWorkspaceFiles';
import { runPrivacyShieldUnitTests } from '../engine/adblockEngine';

interface RustWorkspaceViewProps {
  roadmap: RoadmapMilestone[];
  onToggleMilestone: (id: string) => void;
  onToast: (message: string) => void;
}

const ARCH_LAYERS = [
  {
    id: 'shell',
    title: 'Browser Shell (winit + egui)',
    crates: 'browser-ui · browser-shell',
    channel: 'crossbeam-channel (telemetry) & Arc<RwLock<ShieldState>>',
    summary:
      'GPU-composited Omnibox, collapsible vertical tabs, isolated workspaces, and dual WebViewId split-screen controls running at 60+ FPS.',
    targetFile: 'crates/browser-ui/src/lib.rs',
  },
  {
    id: 'shield',
    title: 'Native Privacy Shield Crate',
    crates: 'privacy-shield · adblock-rust · redb',
    channel: 'Pre-Fetch Network Hook + Stylo User Stylesheet',
    summary:
      'Microsecond EasyList/EasyPrivacy request matching, cosmetic CSS selector extraction, and zero-C++ redb key-value persistence.',
    targetFile: 'crates/privacy-shield/src/lib.rs',
  },
  {
    id: 'servo',
    title: 'Servo Core Engine (libservo)',
    crates: 'net/http_loader · SpiderMonkey · Stylo · WebRender',
    channel: 'Constellation ipc-channel pipelines & surfman GPU textures',
    summary:
      'Parallel CSS layout and hardware-accelerated compositing with isolated per-workspace CookieJars and direct network interception.',
    targetFile: 'crates/browser-shell/src/main.rs',
  },
];

export const RustWorkspaceView: React.FC<RustWorkspaceViewProps> = ({
  roadmap,
  onToggleMilestone,
  onToast,
}) => {
  const [selectedPath, setSelectedPath] = useState(
    'crates/privacy-shield/src/lib.rs'
  );
  const [activeLayerId, setActiveLayerId] = useState('shield');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<UnitTestResult[] | null>(null);
  const [runningTests, setRunningTests] = useState(false);

  const selectedFile = useMemo(
    () =>
      RUST_WORKSPACE_FILES.find((f) => f.path === selectedPath) ??
      RUST_WORKSPACE_FILES[0],
    [selectedPath]
  );

  const codeLines = useMemo(
    () => selectedFile.content.split('\n'),
    [selectedFile.content]
  );

  const completedCount = roadmap.filter((m) => m.completed).length;

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopiedPath(selectedFile.path);
      onToast(`Copied ${selectedFile.path} to clipboard.`);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      onToast('Clipboard access unavailable in this context.');
    }
  };

  const handleDownloadFile = () => {
    const blob = new Blob([selectedFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = selectedFile.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast(`Downloaded ${selectedFile.name}`);
  };

  const handleRunCargoTests = () => {
    setRunningTests(true);
    setTimeout(() => {
      const results = runPrivacyShieldUnitTests();
      setTestResults(results);
      setRunningTests(false);
    }, 240);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0C0E12]">
      <div className="mx-auto max-w-[1360px] px-6 py-7 space-y-7">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[#252A36] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#98A2B3]">
              <span>RustEdge Cargo Workspace</span>
              <span aria-hidden="true">·</span>
              <span>Rust 2021 Edition</span>
              <span aria-hidden="true">·</span>
              <span>Servo Engine</span>
              <span aria-hidden="true">·</span>
              <span>MPL-2.0</span>
            </div>
            <h1 className="mt-2 text-balance text-2xl font-semibold tracking-tight text-[#F1F4F9]">
              Rust Workspace & Architecture
            </h1>
            <p className="mt-1.5 text-sm text-[#98A2B3]">
              Inspect the modular Cargo workspace, run the live privacy-shield assertion suite, and track Phase 1–5 delivery milestones.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRunCargoTests}
            className="flex items-center gap-2 self-start lg:self-auto rounded-md bg-[#D95D39] px-4 py-2 text-xs font-medium text-white hover:bg-[#E56C48] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>
              {runningTests ? 'Running cargo test...' : 'Run cargo test -p privacy-shield'}
            </span>
          </button>
        </div>

        {/* Interactive Architecture Layers */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F1F4F9]">
              Servo Modular Architecture
            </h2>
            <span className="text-xs text-[#667085]">
              Select a layer to open its corresponding crate source
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ARCH_LAYERS.map((layer, index) => {
              const isSelected = activeLayerId === layer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => {
                    setActiveLayerId(layer.id);
                    setSelectedPath(layer.targetFile);
                  }}
                  className={`flex flex-col justify-between rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#D95D39] bg-[#1A1E28]'
                      : 'border-[#252A36] bg-[#14171E] hover:border-[#3A4256]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#98A2B3]">
                      <span className="font-mono text-[#D95D39] tabular-nums">
                        0{index + 1}
                      </span>
                      <span className="font-mono text-[11px] text-[#667085]">
                        {layer.crates}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-[#F1F4F9]">
                      {layer.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#98A2B3]">
                      {layer.summary}
                    </p>
                  </div>
                  <div className="mt-3.5 border-t border-[#252A36] pt-2.5 font-mono text-[11px] text-[#667085]">
                    {layer.channel}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Cargo Test Output Panel (Shown when tests have been executed) */}
        {testResults && (
          <section className="rounded-lg border border-[#252A36] bg-[#14171E] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A36] pb-3">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#D95D39]" />
                <span className="font-mono text-xs font-medium text-[#F1F4F9]">
                  cargo test -p privacy-shield
                </span>
              </div>
              <span className="font-mono text-xs text-[#16A34A] tabular-nums">
                {testResults.filter((r) => r.passed).length} passed ·{' '}
                {testResults.filter((r) => !r.passed).length} failed ·{' '}
                {testResults.reduce((acc, r) => acc + r.durationMs, 0).toFixed(2)} ms
              </span>
            </div>

            <div className="mt-3 divide-y divide-[#1E232E] font-mono text-xs">
              {testResults.map((res) => (
                <div
                  key={res.name}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {res.passed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                      )}
                      <span className="text-[#F1F4F9] break-all">{res.name}</span>
                    </div>
                    <p className="mt-1 pl-5.5 text-[11px] text-[#98A2B3]">{res.detail}</p>
                  </div>
                  <div className="flex items-center gap-3 pl-5.5 sm:pl-0 shrink-0 tabular-nums">
                    <span className={res.passed ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                      {res.passed ? 'ok' : 'FAILED'}
                    </span>
                    <span className="text-[#667085]">{res.durationMs.toFixed(2)}ms</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Workspace File Explorer + Source Viewer */}
        <section className="grid grid-cols-1 lg:grid-cols-12 rounded-lg border border-[#252A36] bg-[#14171E] overflow-hidden">
          {/* File Tree Sidebar */}
          <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[#252A36] bg-[#101319] p-3">
            <p className="px-2 pb-2 text-xs font-medium text-[#98A2B3]">
              rust-browser workspace
            </p>
            <div className="space-y-1">
              {RUST_WORKSPACE_FILES.map((file) => {
                const active = file.path === selectedFile.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1A1E28] text-[#F1F4F9] ring-1 ring-inset ring-[#32394A]'
                        : 'text-[#98A2B3] hover:bg-[#14171E] hover:text-[#F1F4F9]'
                    }`}
                  >
                    <FileCode2
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-[#D95D39]' : 'text-[#667085]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="font-mono text-xs truncate">{file.path}</p>
                      <p className="mt-0.5 text-[11px] text-[#667085] truncate">
                        {file.crate}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Code Viewer */}
          <div className="lg:col-span-8 xl:col-span-9 flex flex-col min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A36] bg-[#14171E] px-4 py-3">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-[#F1F4F9] truncate">
                  {selectedFile.path}
                </p>
                <p className="mt-0.5 text-xs text-[#98A2B3] truncate">
                  {selectedFile.description}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyFile}
                  className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#F1F4F9] hover:border-[#3A4256] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedPath === selectedFile.path ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFile}
                  className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#1A1E28] px-3 py-1.5 text-xs font-medium text-[#F1F4F9] hover:border-[#D95D39] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>

            <div className="max-h-[460px] overflow-auto bg-[#0C0E12] p-4 font-mono text-xs leading-6">
              <table className="w-full border-collapse">
                <tbody>
                  {codeLines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-[#14171E]/70">
                      <td className="w-10 select-none pr-4 text-right text-[#4B5565] tabular-nums align-top">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre text-[#D0D6E0]">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Interactive Phase 1–5 Execution Roadmap */}
        <section className="rounded-lg border border-[#252A36] bg-[#14171E] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#252A36] pb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F1F4F9]">
                Execution Roadmap (Phases 1–5)
              </h2>
              <p className="mt-0.5 text-xs text-[#98A2B3]">
                Track local Cargo workspace progress — persisted in browser storage.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono text-xs text-[#F1F4F9] tabular-nums">
                {completedCount} / {roadmap.length} complete
              </span>
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[#252A36]">
                <div
                  className="h-full bg-[#D95D39] transition-all duration-200"
                  style={{ width: `${(completedCount / roadmap.length) * 100}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-3 divide-y divide-[#1E232E]">
            {roadmap.map((milestone) => (
              <label
                key={milestone.id}
                className="flex items-start gap-3.5 py-3.5 cursor-pointer hover:bg-[#1A1E28]/40 px-2 -mx-2 rounded-md transition-colors"
              >
                <input
                  type="checkbox"
                  checked={milestone.completed}
                  onChange={() => onToggleMilestone(milestone.id)}
                  className="mt-1 h-4 w-4 rounded accent-[#D95D39] cursor-pointer"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-[#D95D39]">{milestone.phase}</span>
                    <span aria-hidden="true" className="text-[#667085]">·</span>
                    <span
                      className={`font-semibold ${
                        milestone.completed
                          ? 'text-[#98A2B3] line-through'
                          : 'text-[#F1F4F9]'
                      }`}
                    >
                      {milestone.title}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#98A2B3]">{milestone.summary}</p>
                </div>
              </label>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
