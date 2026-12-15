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
    <div className="flex-1 overflow-y-auto bg-[#0C0E12]">
      <div className="mx-auto max-w-5xl px-6 py-7 space-y-4">
        {/* Top Bar: File Tabs + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#252A36] bg-[#14171E] p-1">
            {RUST_WORKSPACE_FILES.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  file.path === selectedFile.path
                    ? 'bg-[#1A1E28] text-[#F1F4F9]'
                    : 'text-[#98A2B3] hover:text-[#F1F4F9]'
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
              className="flex items-center gap-1.5 rounded-md bg-[#D95D39] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#E56C48] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Tests</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#14171E] px-3 py-1.5 text-xs text-[#F1F4F9] hover:border-[#3A4256] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded-md border border-[#252A36] bg-[#14171E] px-3 py-1.5 text-xs text-[#F1F4F9] hover:border-[#3A4256] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Inline Test Output */}
        {testResults && (
          <div className="rounded-lg border border-[#252A36] bg-[#14171E] px-4 py-3 font-mono text-xs divide-y divide-[#1E232E]">
            {testResults.map((res) => (
              <div key={res.name} className="flex items-center justify-between gap-3 py-1.5">
                <span className="flex items-center gap-2 min-w-0 text-[#F1F4F9] truncate">
                  {res.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                  )}
                  <span className="truncate">{res.name}</span>
                </span>
                <span className="text-[#667085] tabular-nums shrink-0">
                  {res.passed ? 'ok' : 'fail'} · {res.durationMs.toFixed(2)}ms
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Source Viewer */}
        <div className="overflow-auto rounded-lg border border-[#252A36] bg-[#101319] p-4 font-mono text-xs leading-6 max-h-[calc(100vh-11rem)]">
          <table className="w-full border-collapse">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx}>
                  <td className="w-9 select-none pr-4 text-right text-[#4B5565] tabular-nums align-top">
                    {idx + 1}
                  </td>
                  <td className="whitespace-pre text-[#D0D6E0]">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
