'use client';

import * as Dialog from '@radix-ui/react-dialog';
import {
  Bookmark,
  Check,
  Code2,
  Copy,
  ExternalLink,
  GitBranch,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import {
  TEMPLATE_SNIPPETS,
  deleteCustomSnippet,
  saveCustomSnippet,
  useCustomSnippets,
  type CustomSnippet,
} from '@/lib/custom-snippets';
import { LANGUAGE_IDS, LANGUAGES, type LanguageId } from '@/lib/languages';
import { CUSTOM_TEXT_LIMIT, updateSettings, useSettings } from '@/lib/settings';
import { normalizeCode, stripComments } from '@/lib/snippets';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectSnippet?: (code: string) => void;
}

type TabKey = 'editor' | 'github' | 'saved';

function GithubIcon({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  );
}

export default function CustomSnippetModal({ open, onOpenChange, onSelectSnippet }: Props) {
  const settings = useSettings();
  const savedSnippets = useCustomSnippets();

  const [tab, setTab] = useState<TabKey>('editor');

  // Editor State
  const [code, setCode] = useState(settings.customText || '');
  const [title, setTitle] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    settings.language === 'all' ? 'typescript' : settings.language
  );
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [copied, setCopied] = useState(false);

  // GitHub Import State
  const [githubUrl, setGithubUrl] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchedSnippet, setFetchedSnippet] = useState<{
    code: string;
    filename: string;
    language: string;
    totalLines: number;
    startLine: number;
    endLine: number;
  } | null>(null);
  const [startLine, setStartLine] = useState(1);
  const [endLine, setEndLine] = useState(40);

  // Sync code when modal opens if empty
  useEffect(() => {
    if (open && !code && settings.customText) {
      setCode(settings.customText);
    }
  }, [open, code, settings.customText]);

  const handleApplySnippet = (snippetCode: string, langHint?: string) => {
    const trimmed = snippetCode.slice(0, CUSTOM_TEXT_LIMIT);
    updateSettings({
      customText: trimmed,
      mode: 'custom',
    });
    if (onSelectSnippet) {
      onSelectSnippet(trimmed);
    }
    onOpenChange(false);
  };

  const handleSaveSnippet = () => {
    if (!code.trim()) return;
    const finalTitle = title.trim() || `Snippet (${code.trim().split('\n')[0].slice(0, 24)}...)`;
    const lang = (LANGUAGE_IDS as readonly string[]).includes(selectedLanguage)
      ? (selectedLanguage as LanguageId)
      : 'other';

    saveCustomSnippet({
      title: finalTitle,
      code: code.trim(),
      language: lang,
      source: 'manual',
    });

    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  const handleFormatIndent = () => {
    setCode((prev) => normalizeCode(prev));
  };

  const handleStripComments = () => {
    const lang = selectedLanguage as LanguageId;
    if (LANGUAGES[lang]?.comments) {
      setCode((prev) => stripComments(prev, LANGUAGES[lang].comments));
    }
  };

  const handleLoadTemplate = (index: number) => {
    const template = TEMPLATE_SNIPPETS[index];
    if (!template) return;
    setCode(template.code);
    setTitle(template.title);
    setSelectedLanguage(template.language);
    setTab('editor');
  };

  const handleFetchGitHub = async (overrideStart?: number, overrideEnd?: number) => {
    const trimmed = githubUrl.trim();
    if (!trimmed) {
      setFetchError('Please enter a GitHub repository or file URL');
      return;
    }

    setIsFetching(true);
    setFetchError(null);

    try {
      const res = await fetch('/api/snippets/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          startLine: overrideStart ?? startLine,
          endLine: overrideEnd ?? endLine,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFetchError(data.error || 'Failed to fetch GitHub file');
        setFetchedSnippet(null);
      } else {
        setFetchedSnippet(data);
        if (data.startLine) setStartLine(data.startLine);
        if (data.endLine) setEndLine(data.endLine);
      }
    } catch {
      setFetchError('Network error while importing from GitHub');
    } finally {
      setIsFetching(false);
    }
  };

  const handleUseFetchedCode = () => {
    if (!fetchedSnippet) return;
    setCode(fetchedSnippet.code);
    setTitle(fetchedSnippet.filename);
    if (fetchedSnippet.language && fetchedSnippet.language !== 'other') {
      setSelectedLanguage(fetchedSnippet.language);
    }
    handleApplySnippet(fetchedSnippet.code);
  };

  const handleCopy = () => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="data-[state=open]:animate-fade fixed inset-0 z-50 bg-backdrop/70 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[min(56rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-line bg-surface shadow-modal focus:outline-none data-[state=open]:animate-pop">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg border border-accent/30 bg-accent/10 text-accent">
                <Code2 size={20} />
              </div>
              <div>
                <Dialog.Title className="text-base font-bold text-ink">
                  Custom Snippet Builder & GitHub Importer
                </Dialog.Title>
                <Dialog.Description className="text-xs text-muted">
                  Practice typing your own code snippets, load developer templates, or import from GitHub.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink">
              <X size={18} />
            </Dialog.Close>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 border-b border-line bg-canvas/40 px-6 py-2">
            <button
              type="button"
              onClick={() => setTab('editor')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'editor'
                  ? 'bg-raised text-accent shadow-xs'
                  : 'text-muted hover:bg-raised/50 hover:text-ink'
              }`}
            >
              <Code2 size={14} />
              Editor & Templates
            </button>
            <button
              type="button"
              onClick={() => setTab('github')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'github'
                  ? 'bg-raised text-accent shadow-xs'
                  : 'text-muted hover:bg-raised/50 hover:text-ink'
              }`}
            >
              <GithubIcon size={14} />
              Import from GitHub
            </button>
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === 'saved'
                  ? 'bg-raised text-accent shadow-xs'
                  : 'text-muted hover:bg-raised/50 hover:text-ink'
              }`}
            >
              <Bookmark size={14} />
              Saved Library ({savedSnippets.length})
            </button>
          </div>

          {/* Tab 1: Editor & Templates */}
          {tab === 'editor' && (
            <div className="flex flex-1 flex-col overflow-y-auto p-6">
              {/* Quick Template Picker */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-strong bg-canvas/60 p-3">
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <Sparkles size={14} className="text-accent" />
                  <span>Quick Templates:</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {TEMPLATE_SNIPPETS.map((t, idx) => (
                    <button
                      key={t.title}
                      type="button"
                      onClick={() => handleLoadTemplate(idx)}
                      className="rounded-md border border-line bg-raised px-2.5 py-1 text-2xs font-semibold text-ink-dim transition-colors hover:border-accent hover:text-accent"
                    >
                      {t.title.split(':')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Title & Language Bar */}
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <div className="flex-1">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Snippet title (e.g. My Binary Search, Auth Hook)"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                  />
                </div>
                <select
                  value={selectedLanguage}
                  onChange={(e) => setSelectedLanguage(e.target.value)}
                  className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                >
                  {LANGUAGE_IDS.map((id) => (
                    <option key={id} value={id}>
                      {LANGUAGES[id].label}
                    </option>
                  ))}
                  <option value="other">Other</option>
                </select>
              </div>

              {/* Textarea */}
              <div className="relative flex flex-1 flex-col">
                <textarea
                  value={code}
                  onChange={(e) => setCode(e.target.value.slice(0, CUSTOM_TEXT_LIMIT))}
                  rows={12}
                  spellCheck={false}
                  placeholder={`// Paste your code here...\nfunction calculateVelocity(distance: number, time: number): number {\n  return distance / time;\n}`}
                  className="w-full flex-1 resize-y rounded-xl border border-line bg-canvas p-4 font-mono text-xs leading-relaxed text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />

                {/* Toolbar */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleFormatIndent}
                      title="Normalize whitespace and indentation"
                      className="flex items-center gap-1 rounded-md border border-line bg-raised px-2.5 py-1 text-2xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                    >
                      <Wand2 size={12} />
                      Format Indent
                    </button>
                    <button
                      type="button"
                      onClick={handleStripComments}
                      title="Remove line and block comments"
                      className="flex items-center gap-1 rounded-md border border-line bg-raised px-2.5 py-1 text-2xs font-medium text-ink transition-colors hover:border-accent hover:text-accent"
                    >
                      <RotateCcw size={12} />
                      Strip Comments
                    </button>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex items-center gap-1 rounded-md border border-line bg-raised px-2.5 py-1 text-2xs font-medium text-ink transition-colors hover:text-ink"
                    >
                      {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCode('')}
                      className="rounded-md border border-line bg-raised px-2 py-1 text-2xs text-muted transition-colors hover:text-red-400"
                    >
                      Clear
                    </button>
                  </div>

                  <span className="tabular-nums">
                    {code.length} / {CUSTOM_TEXT_LIMIT} characters
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex items-center justify-end gap-3 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={handleSaveSnippet}
                  disabled={!code.trim()}
                  className="flex items-center gap-1.5 rounded-lg border border-line bg-raised px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
                >
                  {saveSuccess ? (
                    <>
                      <Check size={14} className="text-emerald-400" />
                      Saved!
                    </>
                  ) : (
                    <>
                      <Bookmark size={14} />
                      Save to Library
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleApplySnippet(code, selectedLanguage)}
                  disabled={!code.trim()}
                  className="flex items-center gap-2 rounded-lg bg-accent-fill px-5 py-2 text-xs font-bold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <Play size={14} />
                  Start Typing Custom Snippet
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: GitHub Import */}
          {tab === 'github' && (
            <div className="flex flex-1 flex-col overflow-y-auto p-6">
              <div className="mb-4">
                <label htmlFor="gh-url" className="mb-1.5 block text-xs font-semibold text-ink">
                  GitHub File or Gist URL
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      id="gh-url"
                      type="url"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/owner/repo/blob/main/src/index.ts"
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleFetchGitHub()}
                    disabled={isFetching || !githubUrl.trim()}
                    className="flex shrink-0 items-center gap-2 rounded-lg bg-accent-fill px-4 py-2 text-xs font-bold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    {isFetching ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        Fetching...
                      </>
                    ) : (
                      <>
                        <GithubIcon size={14} />
                        Fetch Code
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Sample repos */}
              <div className="mb-4 flex flex-wrap items-center gap-2 text-2xs text-muted">
                <span>Try popular samples:</span>
                <button
                  type="button"
                  onClick={() => {
                    const sample =
                      'https://github.com/facebook/react/blob/main/packages/react/src/ReactHooks.js';
                    setGithubUrl(sample);
                  }}
                  className="rounded-md border border-line bg-raised px-2 py-0.5 text-ink-dim hover:text-accent"
                >
                  ReactHooks.js
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sample =
                      'https://github.com/torvalds/linux/blob/master/kernel/sched/core.c';
                    setGithubUrl(sample);
                  }}
                  className="rounded-md border border-line bg-raised px-2 py-0.5 text-ink-dim hover:text-accent"
                >
                  linux/sched/core.c
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sample =
                      'https://github.com/golang/go/blob/master/src/net/http/server.go';
                    setGithubUrl(sample);
                  }}
                  className="rounded-md border border-line bg-raised px-2 py-0.5 text-ink-dim hover:text-accent"
                >
                  go/net/http/server.go
                </button>
              </div>

              {/* Error Message */}
              {fetchError && (
                <div className="mb-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400">
                  {fetchError}
                </div>
              )}

              {/* Fetched Preview */}
              {fetchedSnippet && (
                <div className="flex flex-1 flex-col rounded-xl border border-line bg-canvas p-4">
                  {/* File Meta Header */}
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-ink">
                        {fetchedSnippet.filename}
                      </span>
                      <span className="rounded-md bg-accent/10 px-2 py-0.5 text-2xs font-semibold text-accent">
                        {fetchedSnippet.language}
                      </span>
                      <span className="text-2xs text-muted">
                        Total {fetchedSnippet.totalLines} lines
                      </span>
                    </div>

                    {/* Line Range Selector */}
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted">Lines:</span>
                      <input
                        type="number"
                        min={1}
                        max={fetchedSnippet.totalLines}
                        value={startLine}
                        onChange={(e) => setStartLine(Number(e.target.value))}
                        className="w-16 rounded border border-line bg-surface px-2 py-1 text-center text-xs text-ink"
                      />
                      <span className="text-muted">to</span>
                      <input
                        type="number"
                        min={startLine}
                        max={fetchedSnippet.totalLines}
                        value={endLine}
                        onChange={(e) => setEndLine(Number(e.target.value))}
                        className="w-16 rounded border border-line bg-surface px-2 py-1 text-center text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() => handleFetchGitHub(startLine, endLine)}
                        disabled={isFetching}
                        className="rounded border border-line bg-raised px-2.5 py-1 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
                      >
                        Apply Slice
                      </button>
                    </div>
                  </div>

                  {/* Code View Preview */}
                  <pre className="max-h-60 flex-1 overflow-auto rounded-lg bg-surface/80 p-3 font-mono text-2xs leading-relaxed text-ink">
                    {fetchedSnippet.code}
                  </pre>

                  {/* Submit buttons */}
                  <div className="mt-4 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCode(fetchedSnippet.code);
                        setTitle(fetchedSnippet.filename);
                        if (fetchedSnippet.language && fetchedSnippet.language !== 'other') {
                          setSelectedLanguage(fetchedSnippet.language);
                        }
                        setTab('editor');
                      }}
                      className="rounded-lg border border-line bg-raised px-4 py-2 text-xs font-semibold text-ink hover:border-accent hover:text-accent"
                    >
                      Edit in Snippet Editor
                    </button>
                    <button
                      type="button"
                      onClick={handleUseFetchedCode}
                      className="flex items-center gap-2 rounded-lg bg-accent-fill px-5 py-2 text-xs font-bold text-accent-ink hover:opacity-90"
                    >
                      <Play size={14} />
                      Start Typing This Code
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Saved Library */}
          {tab === 'saved' && (
            <div className="flex flex-1 flex-col overflow-y-auto p-6">
              {savedSnippets.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
                  <div className="mb-3 flex size-12 items-center justify-center rounded-xl border border-line bg-raised text-muted">
                    <Bookmark size={24} />
                  </div>
                  <p className="text-sm font-semibold text-ink">No saved snippets yet</p>
                  <p className="mt-1 max-w-sm text-xs text-muted">
                    Create custom snippets in the editor or import from GitHub, then click &quot;Save to
                    Library&quot; to keep them here for quick practice.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('editor')}
                    className="mt-4 rounded-lg bg-accent-fill px-4 py-2 text-xs font-bold text-accent-ink"
                  >
                    Create Your First Snippet
                  </button>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {savedSnippets.map((snippet) => (
                    <div
                      key={snippet.id}
                      className="flex flex-col justify-between rounded-xl border border-line bg-canvas p-4 transition-colors hover:border-accent/40"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold text-ink">
                            {snippet.title}
                          </span>
                          <span className="rounded bg-accent/10 px-2 py-0.5 text-2xs font-semibold text-accent uppercase">
                            {snippet.language}
                          </span>
                        </div>
                        <pre className="mt-2.5 max-h-24 overflow-hidden rounded-md bg-surface/50 p-2 font-mono text-2xs text-muted">
                          {snippet.code.slice(0, 160)}
                          {snippet.code.length > 160 && '...'}
                        </pre>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3">
                        <span className="text-2xs text-muted">
                          {snippet.code.split('\n').length} lines · {snippet.code.length} chars
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => deleteCustomSnippet(snippet.id)}
                            className="rounded p-1 text-muted hover:bg-raised hover:text-red-400"
                            title="Delete snippet"
                          >
                            <Trash2 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCode(snippet.code);
                              setTitle(snippet.title);
                              if (snippet.language !== 'other') {
                                setSelectedLanguage(snippet.language);
                              }
                              handleApplySnippet(snippet.code);
                            }}
                            className="flex items-center gap-1 rounded bg-accent-fill px-3 py-1 text-xs font-bold text-accent-ink hover:opacity-90"
                          >
                            <Play size={12} />
                            Type
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
