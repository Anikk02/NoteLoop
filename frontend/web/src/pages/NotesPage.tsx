import { useMemo, useState } from 'react';
import { NotebookPen, Plus, Trash2, Loader2, Search, Pin, PinOff } from 'lucide-react';
import { useApiQuery, insertRow, updateRow, deleteRow } from '@/lib/db';
import type { NoteRow } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';
import Modal from '@/components/Modal';
import EmptyState from '@/components/EmptyState';
import ConfirmDialog from '@/components/ConfirmDialog';
import FormattedAnswer from '@/components/FormattedAnswer';

export default function NotesPage() {
  const { data: notes, loading, refetch } = useApiQuery<NoteRow>('notes', '*', {
    column: 'updated_at',
    ascending: false,
  });

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NoteRow | null>(null);
  const [viewing, setViewing] = useState<NoteRow | null>(null);

  const filtered = useMemo(() => {
    if (!notes) return [];
    const q = search.trim().toLowerCase();
    const sorted = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned));
    if (!q) return sorted;
    return sorted.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q)
    );
  }, [notes, search]);

  const handleAdd = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setSaveError(null);
    const { error } = await insertRow('notes', {
      title: title.trim(),
      subject: subject.trim(),
      content,
      pinned: false,
    });
    setSaving(false);
    if (error) {
      setSaveError(error);
      return;
    }
    setModalOpen(false);
    setTitle('');
    setSubject('');
    setContent('');
    await refetch();
  };

  const togglePin = async (note: NoteRow) => {
    await updateRow('notes', note.id, { pinned: !note.pinned });
    await refetch();
  };

  const handleDelete = async (id: string) => {
    await deleteRow('notes', id);
    setViewing(null);
    await refetch();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 animate-fade-up">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes…"
            className="input-base pl-9"
          />
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] sm:w-auto"
        >
          <Plus className="h-4 w-4" /> New note
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-ink-400" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title={search ? 'No matching notes' : 'No notes yet'}
          message={search ? 'Try a different search term.' : 'Capture lecture notes, ideas and summaries — pin the important ones to the top.'}
          actionLabel={search ? undefined : 'Write your first note'}
          onAction={search ? undefined : () => setModalOpen(true)}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((note) => (
            <div
              key={note.id}
              className="group flex cursor-pointer flex-col rounded-2xl border border-ink-100 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift"
              onClick={() => setViewing(note)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {note.subject && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-600">
                      {note.subject}
                    </span>
                  )}
                  <h3 className="mt-1.5 truncate text-sm font-semibold text-ink-900">{note.title}</h3>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void togglePin(note);
                  }}
                  className={`rounded-lg p-1 transition ${note.pinned ? 'text-amber-500' : 'text-ink-300 hover:text-ink-500'}`}
                  aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                >
                  {note.pinned ? <Pin className="h-4 w-4 fill-current" /> : <PinOff className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-2 line-clamp-4 flex-1 text-sm leading-relaxed text-ink-600">
                {note.content || 'No content yet.'}
              </p>
              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-ink-400">{formatDateTime(note.updated_at)}</p>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(note);
                  }}
                  className="rounded-lg p-1.5 text-ink-400 opacity-80 transition hover:bg-red-50 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100"
                  aria-label="Delete note"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New note modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New note" wide>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="note-title">Title</label>
              <input id="note-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Krebs cycle overview" className="input-base" autoFocus />
            </div>
            <div>
              <label className="label-base" htmlFor="note-subject">Subject</label>
              <input id="note-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Biology" className="input-base" />
            </div>
          </div>
          <div>
            <label className="label-base" htmlFor="note-content">Content</label>
            <textarea id="note-content" value={content} onChange={(e) => setContent(e.target.value)} rows={8} placeholder="Write your note…" className="input-base resize-y leading-relaxed" />
          </div>
          {saveError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{saveError}</p>}
          <button
            onClick={() => void handleAdd()}
            disabled={!title.trim() || saving}
            className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save note'}
          </button>
        </div>
      </Modal>

      {/* View note modal */}
      <Modal open={viewing !== null} onClose={() => setViewing(null)} title={viewing?.title ?? ''} wide>
        {viewing && (
          <div>
            <div className="flex items-center gap-2">
              {viewing.subject && (
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-600">{viewing.subject}</span>
              )}
              <span className="text-xs text-ink-400">{formatDateTime(viewing.updated_at)}</span>
            </div>
            <div className="mt-4 text-[15px] leading-relaxed text-ink-700">
              {viewing.content ? <FormattedAnswer text={viewing.content} /> : 'No content yet.'}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && void handleDelete(deleteTarget.id)}
        title="Delete note?"
        message={`"${deleteTarget?.title}" will be permanently removed.`}
      />
    </div>
  );
}
