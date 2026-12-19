import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, Download, Play, XCircle } from 'lucide-react';
import { UnitTestResult } from '../types/browser';
import { RUST_WORKSPACE_FILES } from '../data/rustWorkspaceFiles';
import { runPrivacyShieldUnitTests } from '../engine/adblockEngine';

export const RustWorkspaceView: React.FC = () => {
  const [selectedPath, setSelectedPath] = useState(RUST_WORKSPACE_FILES[0].path);
  const [copied, setCopied] = useState(false);
  const [testResults, setTestResults] = useState<UnitTestResult[] | null>(null);

  const selectedFile = useMemo(
    () =>
      RUST_WORKSPACE_FILES.find((f) => f.path === selectedPath) ??
      RUST_WORKSPACE_FILES[0],
    [selectedPath]
  );

  const lines = useMemo(() => selectedFile.content.split('\n'), [selectedFile.content]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard unavailability
    }
  };

  const handleDownload = () => {
    const blob = new Blob([selectedFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = selectedFile.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#242424] p-1.5">
      <div className="min-h-full rounded-[10px] border border-[#3A3A3A] bg-[#191919]">
      <div className="mx-auto max-w-5xl px-6 py-7 space-y-4">
        {/* Top Bar: File Tabs + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#3A3A3A] bg-[#2B2B2B] p-1">
            {RUST_WORKSPACE_FILES.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`rounded-md px-2.5 py-1 font-mono text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  file.path === selectedFile.path
                    ? 'bg-[#383838] text-white'
                    : 'text-[#C5C5C5] hover:text-white'
                }`}
              >
                {file.path}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTestResults(runPrivacyShieldUnitTests())}
              className="flex items-center gap-1.5 rounded-md bg-[#0078D4] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1084DD] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Tests</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-md border border-[#3A3A3A] bg-[#2B2B2B] px-3 py-1.5 text-xs text-white hover:bg-[#383838] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#3CCB7F]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded-md border border-[#3A3A3A] bg-[#2B2B2B] px-3 py-1.5 text-xs text-white hover:bg-[#383838] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Inline Test Output */}
        {testResults && (
          <div className="rounded-xl border border-[#3A3A3A] bg-[#2B2B2B] px-4 py-3 font-mono text-xs divide-y divide-white/6">
            {testResults.map((res) => (
              <div key={res.name} className="flex items-center justify-between gap-3 py-1.5">
                <span className="flex items-center gap-2 min-w-0 text-white truncate">
                  {res.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#3CCB7F]" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-[#FF99A4]" />
                  )}
                  <span className="truncate">{res.name}</span>
                </span>
                <span className="text-[#8E8E8E] tabular-nums shrink-0">
                  {res.passed ? 'ok' : 'fail'} · {res.durationMs.toFixed(2)}ms
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Source Viewer */}
        <div className="overflow-auto rounded-xl border border-[#3A3A3A] bg-[#1B1B1B] p-4 font-mono text-xs leading-6 max-h-[calc(100vh-11rem)]">
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx}>
                  <td className="w-9 select-none pr-4 text-right text-[#6E6E6E] tabular-nums align-top">
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre text-[#E0E0E0]">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </div>
  );
};
