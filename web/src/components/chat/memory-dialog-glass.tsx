"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type JSX,
} from "react";
import { Brain, ChevronRight, Plus } from "lucide-react";

import type { MemoryBody } from "@/components/chat/memory-dialog";
import {
  EditorGlass,
  useEditorPages,
  type EditorHost,
} from "@/components/chat/settings-editor-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import { FieldAreaGlass } from "@/components/ui/field-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import { SwitchGlass } from "@/components/ui/switch-glass";
import {
  createMemoryFact,
  deleteMemoryFact,
  fetchMemoryFacts,
  updateMemoryFact,
} from "@/lib/apiClient";
import type { MemoryFact } from "@/lib/types";

import "./dialogs-e2-glass.css";

const FACT_MAX = 2000;

function FactEditor({
  fact,
  host,
  onSaved,
  onDeleted,
  onFailedElsewhere,
  onDirtyChange,
}: {
  fact: MemoryFact | null;
  host: EditorHost;
  onSaved: (fact: MemoryFact) => void;
  onDeleted: (id: string) => void;
  onFailedElsewhere: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}): JSX.Element {
  const [draft, setDraft] = useState(fact?.content ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!deleteOpen) return;
    let frames = 0;
    let raf = 0;
    const stamp = () => {
      const root = document.querySelector('[data-slot="confirm-content"]');
      if (root instanceof HTMLElement) {
        const buttons = [...root.querySelectorAll("button")];
        buttons
          .find((button) => button.textContent === "Cancel")
          ?.setAttribute("data-testid", "memory-delete-cancel");
        buttons
          .find((button) => button.textContent === "Delete Fact")
          ?.setAttribute("data-testid", "memory-delete-confirm");
        return;
      }
      frames += 1;
      if (frames < 30) raf = window.requestAnimationFrame(stamp);
    };
    raf = window.requestAnimationFrame(stamp);
    return () => window.cancelAnimationFrame(raf);
  }, [deleteOpen]);

  const dirty = draft.trim() !== (fact?.content ?? "");
  const canSave = draft.trim().length > 0 && dirty && !saving;

  const done = () => {
    if (!host.isCurrent()) return;
    host.release();
    onDirtyChange(false);
    host.close();
  };

  const fail = (message: string, show: (message: string) => void) => {
    if (host.isCurrent()) show(message);
    else onFailedElsewhere(message);
  };

  const handleSave = async () => {
    const content = draft.trim();
    if (!content || busyRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        fact
          ? await updateMemoryFact(fact.id, content)
          : await createMemoryFact(content),
      );
      done();
    } catch {
      fail(
        fact
          ? "Couldn't update that fact. Please try again."
          : "Couldn't save that fact. Please try again.",
        setError,
      );
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!fact || busyRef.current) return;
    busyRef.current = true;
    setDeleting(true);
    setError(null);
    setDeleteError(null);
    try {
      await deleteMemoryFact(fact.id);
      onDeleted(fact.id);
      done();
    } catch {
      fail("Couldn't delete that fact. Please try again.", (message) => {
        setDeleteError(message);
        setDeleteOpen(true);
      });
    } finally {
      busyRef.current = false;
      setDeleting(false);
    }
  };

  return (
    <EditorGlass
      host={host}
      testId="memory-dialog"
      mount="memory-dialog-glass"
      dirty={dirty}
      busy={saving || deleting}
      canSave={canSave}
      onSave={() => void handleSave()}
      saveTestId={fact ? "memory-edit-save" : "memory-add-button"}
      backTestId="memory-edit-cancel"
      onDirtyChange={onDirtyChange}
    >
      <section className="g-card e2-group">
        <div className="g-row e2-field-cell">
          <FieldAreaGlass
            value={draft}
            maxLength={FACT_MAX}
            rows={5}
            aria-label="Fact"
            placeholder="Something Glassbell should remember"
            data-testid={fact ? "memory-edit-input" : "memory-add-input"}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
        </div>
      </section>
      <p className="e2-foot">Up to 2,000 characters.</p>
      {fact ? (
        <section className="g-card e2-group">
          <ConfirmGlass
            open={deleteOpen}
            onOpenChange={(next) => {
              setDeleteOpen(next);
              if (!next) setDeleteError(null);
            }}
          >
            <ConfirmGlassTrigger
              className="g-row e2-act e2-red"
              data-testid="memory-delete-button"
              disabled={deleting}
            >
              Delete Fact
            </ConfirmGlassTrigger>
            <ConfirmGlassContent
              title="Delete this fact?"
              body="Glassbell will stop using it in new chats."
              action="Delete Fact"
              cancel="Cancel"
              onConfirm={() => void handleDelete()}
            >
              {deleteError ? (
                <p role="alert" className="e2-error e2-conf-error">
                  {deleteError}
                </p>
              ) : null}
            </ConfirmGlassContent>
          </ConfirmGlass>
        </section>
      ) : null}
      {error ? (
        <p role="alert" className="e2-error">
          {error}
        </p>
      ) : null}
    </EditorGlass>
  );
}

export function MemoryBodyGlass({
  active,
  memoryEnabled,
  onMemoryEnabledChange,
  onDirtyChange,
}: ComponentProps<typeof MemoryBody>): JSX.Element {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  // An edit page keeps the callbacks it was opened with.
  const dirtyRef = useRef(onDirtyChange);
  useLayoutEffect(() => {
    dirtyRef.current = onDirtyChange;
  });
  const reportDirty = useCallback((dirty: boolean) => {
    dirtyRef.current?.(dirty);
  }, []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let cancelled = false;
    void (async () => {
      try {
        const rows = await fetchMemoryFacts(controller.signal);
        if (cancelled) return;
        setFacts(rows);
        setLoaded(true);
      } catch {
        if (cancelled) return;
        setError("Couldn't load your memory. Please try again.");
        setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active]);

  const loading = active && !loaded && error === null;
  const showEmpty = !loading && !error && facts.length === 0;

  const editor = (
    fact: MemoryFact | null,
  ): [string, (host: EditorHost) => JSX.Element] => [
    fact ? "Edit Fact" : "New Fact",
    (host) => (
      <FactEditor
        fact={fact}
        host={host}
        onSaved={(saved) =>
          setFacts((prev) =>
            fact
              ? prev.map((row) => (row.id === saved.id ? saved : row))
              : [saved, ...prev],
          )
        }
        onDeleted={(id) =>
          setFacts((prev) => prev.filter((row) => row.id !== id))
        }
        onFailedElsewhere={setListError}
        onDirtyChange={reportDirty}
      />
    ),
  ];

  const pages = useEditorPages({
    label: "Add a fact",
    icon: <Plus aria-hidden="true" size={20} />,
    testId: "memory-add-button",
    item: () => editor(null),
  });
  const openEditor = (fact: MemoryFact | null) => {
    setError(null);
    setListError(null);
    pages.open(...editor(fact));
  };

  if (pages.inline) return <>{pages.inline}</>;

  return (
    <div data-testid="memory-dialog" className="e2-body">
      <span hidden data-glass-mount="memory-dialog-glass" />
      {pages.bridge}
      {pages.inStack ? null : (
        <>
          <h2 className="e2-title">Memory</h2>
          <div className="e2-toolbar">
            <ButtonGlass
              type="button"
              onClick={() => openEditor(null)}
              data-testid="memory-add-button"
            >
              Add a fact
            </ButtonGlass>
          </div>
        </>
      )}
      <section className="g-card e2-group">
        <div className="g-row">
          <span className="e2-row-main">
            Use Memory
            <span className="e2-sub">Never used in temporary chats.</span>
          </span>
          <SwitchGlass
            checked={memoryEnabled}
            onCheckedChange={onMemoryEnabledChange}
            aria-label="Use Memory"
            data-testid="memory-enabled-switch"
          />
        </div>
      </section>
      <p className="e2-foot">
        Glassbell adds these facts to new chats so you don&apos;t have to repeat
        them.
      </p>
      {error || listError ? (
        <p role="alert" className="e2-error">
          {error ?? listError}
        </p>
      ) : null}
      {loading ? (
        <section className="g-card e2-group" aria-busy="true">
          <div className="g-row">
            <SkeletonGlass width="80%" label="Loading memory" />
          </div>
        </section>
      ) : null}
      {showEmpty ? (
        <div className="e2-empty">
          <Brain aria-hidden="true" size={24} />
          <h2>Nothing Saved</h2>
          <p>Add a fact with the plus button.</p>
        </div>
      ) : null}
      {!loading && facts.length > 0 ? (
        <section className="e2-group">
          <h3>What Glassbell Remembers</h3>
          <ul className="g-card" data-testid="memory-list">
            {facts.map((fact) => (
              <li key={fact.id} data-testid="memory-fact">
                <button
                  type="button"
                  className="g-row"
                  data-testid="memory-edit-button"
                  onClick={() => openEditor(fact)}
                >
                  <span className="e2-row-main">{fact.content}</span>
                  <ChevronRight aria-hidden="true" size={16} className="e2-chev rtl-flip" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
