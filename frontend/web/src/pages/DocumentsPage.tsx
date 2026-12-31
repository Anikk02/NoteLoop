import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Upload,
  FileText,
  Send,
  Trash2,
  Loader2,
  BookOpenText,
  User,
  Sparkles,
  Search,
  PanelLeftOpen,
  PanelLeftClose,
  Mic,
  ArrowLeft,
} from 'lucide-react';
import { api, apiFetch } from '@/lib/api';
import { useApiQuery } from '@/lib/db';
import { extractPdfText } from '@/lib/pdf';
import { formatBytes, formatDateTime } from '@/lib/utils';
import type { DocumentRow, ChatMessageRow } from '@/lib/types';
import EmptyState from '@/components/EmptyState';
import ConfirmDialog from '@/components/ConfirmDialog';
import VoiceTutorModal from '@/components/VoiceTutorModal';
import FormattedAnswer from '@/components/FormattedAnswer';

function redactCredentialText(message: string) {
  return message
    .replace(/([?&]key=)[^&\s"'<>]+/gi, '$1[redacted]')
    .replace(/\bAIza[A-Za-z0-9_-]{20,}\b/g, '[redacted API key]')
    .replace(/\bAQ\.[A-Za-z0-9_-]{20,}\b/g, '[redacted API key]')
    .replace(/\b(?:GEMINI|GOOGLE)_API_KEY\s*[:=]\s*\S+/gi, '[redacted API key]');
}

async function compressImageFile(file: File): Promise<File> {
  if (file.size <= 1_200_000) return file;
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not decode image file.'));
    image.src = dataUrl;
  });
  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  if (!blob || blob.size >= file.size) return file;
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'document';
  return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
}

export default function DocumentsPage() {
  const { data: documents, loading, refetch } = useApiQuery<DocumentRow>(
    'documents',
    'id,title,filename,size,created_at',
    { column: 'created_at', ascending: false }
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = searchParams.get('doc');

  const [activeDoc, setActiveDoc] = useState<DocumentRow | null>(null);
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showList, setShowList] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRow | null>(null);
  const [voiceTutorOpen, setVoiceTutorOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // On mobile viewports, automatically switch to the chat pane when a document is active
  useEffect(() => {
    if (activeId && window.innerWidth < 768) setShowList(false);
  }, [activeId]);

  // Load the active document + its chat history
  useEffect(() => {
    if (!activeId) {
      setActiveDoc(null);
      setMessages([]);
      return;
    }
    void (async () => {
      const [docRes, msgRes] = await Promise.all([
        api.from('documents').select('*').eq('id', activeId).maybeSingle(),
        api.from('chat_messages').select('*').eq('document_id', activeId).order('created_at'),
      ]);
      setActiveDoc((docRes.data as DocumentRow) ?? null);
      setMessages((msgRes.data ?? []) as ChatMessageRow[]);
    })();
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  const handleUpload = useCallback(
    async (files: FileList | null) => {
      const file = files?.[0];
      if (!file) return;
      setUploadError(null);

      const lower = file.name.toLowerCase();
      const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
      const isDocx = lower.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const isImage = /\.(jpe?g|png|webp)$/i.test(lower) || ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
      if (!isPdf && !isDocx && !isImage) {
        setUploadError('Only PDF, Word (.docx), and JPG/PNG/WebP images are supported.');
        return;
      }
      if (file.size > 25 * 1024 * 1024) {
        setUploadError('That file is too large — please keep uploads under 25 MB.');
        return;
      }

      setUploading(true);
      try {
        let insertedId = '';
        if (isPdf) {
          const text = await extractPdfText(file);
          if (!text.trim()) {
            setUploadError('No readable text found in that PDF (it may be a scanned image).');
            setUploading(false);
            return;
          }
          const { data: inserted, error } = await api
            .from('documents')
            .insert({ title: file.name.replace(/\.pdf$/i, ''), filename: file.name, content: text, size: file.size })
            .select()
            .single();
          if (error) throw new Error(error.message);
          insertedId = inserted.id;
        } else {
          const uploadFile = isImage ? await compressImageFile(file) : file;
          const form = new FormData();
          form.append('file', uploadFile);
          const response = await apiFetch('/api/documents/upload', { method: 'POST', body: form });
          const payload = await response.json();
          if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Upload failed.');
          insertedId = payload.id;
        }
        await refetch();
        if (insertedId) setSearchParams({ doc: insertedId });
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Something went wrong while processing the document.');
      } finally {
        setUploading(false);
      }
    },
    [refetch, setSearchParams]
  );

  const handleDelete = useCallback(
    async (doc: DocumentRow) => {
      const { error } = await api.from('documents').delete().eq('id', doc.id);
      if (!error) {
        if (activeId === doc.id) setSearchParams({});
        await refetch();
      }
    },
    [activeId, refetch, setSearchParams]
  );

  const ask = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed || !activeDoc || thinking) return;

      setInput('');
      setThinking(true);
      const userMsg: ChatMessageRow = {
        id: `temp-${Date.now()}`,
        document_id: activeDoc.id,
        role: 'user',
        content: trimmed,
        created_at: new Date().toISOString(),
      };
      setMessages((m) => [...m, userMsg]);

      try {
        const response = await apiFetch('/api/chat', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ document_id: activeDoc.id, question: trimmed }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.detail || 'Chat request failed');
        const assistantMessages = (payload.messages as ChatMessageRow[]).filter((message) => message.role !== 'user');
        setMessages((m) => [...m, ...assistantMessages]);
      } catch (err) {
        setMessages((m) => [
          ...m,
          {
            id: `temp-${Date.now()}-err`,
            document_id: activeDoc.id,
            role: 'assistant',
            content: redactCredentialText(err instanceof Error ? err.message : 'Something went wrong while generating the answer.'),
            created_at: new Date().toISOString(),
          },
        ]);
      } finally {
        setThinking(false);
      }
    },
    [activeDoc, thinking]
  );

  const suggestions = [
    'Summarise the key ideas in this document',
    'What are the main definitions I should remember?',
    'Explain the most important concept simply',
  ];

  return (
    <div className="relative flex h-[calc(100dvh-6rem)] overflow-hidden rounded-2xl border border-ink-100 bg-ink-50/40 md:h-[calc(100dvh-8rem)]">
      {/* Document list panel */}
      <div
        className={`${!activeId || showList ? 'flex' : 'hidden'} w-full flex-col border-r border-ink-100 bg-white md:flex md:w-80 md:shrink-0`}
      >
        <div className="border-b border-ink-100 p-4">
          <label
            htmlFor="pdf-upload"
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading ? 'Processing…' : 'Upload PDF, Word, or Image'}
          </label>
          <input
            id="pdf-upload"
            type="file"
            accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => {
              void handleUpload(e.target.files);
              e.target.value = '';
            }}
          />
          {uploadError && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{uploadError}</p>
          )}
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-2 scrollbar-thin">
          {loading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-ink-400" />
            </div>
          )}
          {!loading && documents?.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-ink-500">
              No documents yet. Upload your first PDF to start chatting.
            </p>
          )}
          {documents?.map((doc) => (
            <div
              key={doc.id}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition cursor-pointer ${
                activeId === doc.id ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-ink-50'
              }`}
              onClick={() => {
                setSearchParams({ doc: doc.id });
                if (window.innerWidth < 768) setShowList(false);
              }}
            >
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${activeId === doc.id ? 'bg-brand-100 text-brand-700' : 'bg-ink-100 text-ink-500'}`}>
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-900">{doc.title}</p>
                <p className="text-xs text-ink-400">{formatBytes(doc.size)}</p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteTarget(doc);
                }}
                className="rounded-lg p-1.5 text-ink-400 opacity-80 transition hover:bg-red-50 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100"
                aria-label={`Delete ${doc.title}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Chat area */}
      <div className={`${activeId && !showList ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
        {activeId && (documents?.length ?? 0) > 0 && (
          <button
            onClick={() => setShowList((s) => !s)}
            className="hidden rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 md:absolute md:left-2 md:top-3 md:z-10 md:block"
            aria-label={showList ? 'Hide document list' : 'Show document list'}
          >
            {showList ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
        )}

        {!activeId ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="max-w-md text-center animate-fade-up">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-brand-500 to-emerald-700 text-white shadow-lift">
                <BookOpenText className="h-8 w-8" />
              </div>
              <h2 className="mt-5 font-display text-xl font-bold text-ink-900">Chat with your study material</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-500">
                Upload a PDF and NoteLoop reads it, finds the relevant passages, and answers your questions with the source shown.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-center gap-2.5 border-b border-ink-100 bg-white/80 px-3 py-3 backdrop-blur sm:gap-3 md:px-6">
              <button
                type="button"
                onClick={() => setShowList(true)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink-200 text-ink-600 hover:bg-ink-50 md:hidden"
                aria-label="Back to documents"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 sm:flex">
                <FileText className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink-900">{activeDoc?.title ?? 'Loading…'}</p>
                {activeDoc && (
                  <p className="text-xs text-ink-400">
                    {formatBytes(activeDoc.size)} · uploaded {formatDateTime(activeDoc.created_at)}
                  </p>
                )}
              </div>
              <button type="button" disabled={!activeDoc} onClick={() => setVoiceTutorOpen(true)} className="ml-auto flex shrink-0 items-center gap-2 rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40 md:px-4" aria-label="Start AI voice tutor">
                <Mic className="h-4 w-4" /><span className="hidden sm:inline">AI voice tutor</span><span className="sm:hidden">Tutor</span>
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-6 scrollbar-thin md:px-8">
              {messages.length === 0 && (
                <div className="mx-auto max-w-lg animate-fade-up">
                  <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                      <Sparkles className="h-4 w-4 text-amber-500" /> Try asking
                    </h3>
                    <div className="mt-3 space-y-2">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          onClick={() => void ask(s)}
                          className="flex w-full items-center gap-2 rounded-xl border border-ink-100 px-4 py-2.5 text-left text-sm text-ink-700 transition hover:border-brand-300 hover:bg-brand-50"
                        >
                          <Search className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                let answer = msg.content;
                if (!isUser) {
                  try {
                    const decoded = JSON.parse(msg.content) as unknown;
                    const findAnswer = (value: unknown): string | null => {
                      if (Array.isArray(value)) {
                        for (const item of value) { const found = findAnswer(item); if (found) return found; }
                      }
                      if (value && typeof value === 'object') {
                        const record = value as Record<string, unknown>;
                        if (typeof record.answer === 'string' && record.answer.trim()) return record.answer.trim();
                        if (typeof record.text === 'string' && record.text.trim()) return record.text.trim();
                        if (typeof record.content === 'string' && record.content.trim()) return record.content.trim();
                        if (record.content && typeof record.content === 'object') return findAnswer(record.content);
                        if (Array.isArray(record.parts)) return record.parts.map((part) => part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string' ? (part as Record<string, string>).text : '').join('').trim() || null;
                      }
                      return null;
                    };
                    const extracted = findAnswer(decoded);
                    answer = extracted ?? (typeof decoded === 'string' ? decoded : 'The tutor returned an empty answer. Please try again.');
                  } catch {
                    // legacy plain-text message
                  }
                }
                return (
                  <div key={msg.id} className={`flex gap-3 ${isUser ? 'justify-end' : ''} animate-fade-up`}>
                    {!isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-emerald-700 text-white">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}
                    <div className={`max-w-[85%] md:max-w-[70%] ${isUser ? 'order-1' : ''}`}>
                      <div
                        className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? 'rounded-br-md bg-brand-600 text-white'
                            : 'rounded-bl-md border border-ink-100 bg-white text-ink-800 shadow-card'
                        }`}
                      >
                        {isUser ? answer : <FormattedAnswer text={answer} />}
                      </div>
                    </div>
                    {isUser && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-200 text-ink-600">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                );
              })}

              {thinking && (
                <div className="flex gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-emerald-700 text-white">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-ink-100 bg-white px-4 py-3.5 shadow-card">
                    <span className="typing-dot h-2 w-2 rounded-full bg-brand-500" />
                    <span className="typing-dot h-2 w-2 rounded-full bg-brand-500" />
                    <span className="typing-dot h-2 w-2 rounded-full bg-brand-500" />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <div className="border-t border-ink-100 bg-white p-3 md:p-4">
              <form
                className="mx-auto flex max-w-3xl items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask(input);
                }}
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={activeDoc ? 'Ask anything about this document…' : 'Loading document…'}
                  disabled={!activeDoc || thinking}
                  className="input-base flex-1"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || !activeDoc || thinking}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-40 active:scale-95"
                  aria-label="Send"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && void handleDelete(deleteTarget)}
        title="Delete document?"
        message={`"${deleteTarget?.title}" and its chat history will be permanently removed.`}
      />
      {activeDoc && <VoiceTutorModal open={voiceTutorOpen} documentId={activeDoc.id} title={activeDoc.title} onClose={() => setVoiceTutorOpen(false)} />}
    </div>
  );
}
