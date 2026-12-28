"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type JSX,
} from "react";
import { Brain, ChevronRight } from "lucide-react";

import type { MemoryBody } from "@/components/chat/memory-dialog";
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

type MemoryPage =
  | { kind: "list" }
  | { kind: "new" }
  | { kind: "edit"; fact: MemoryFact };

export function MemoryBodyGlass({
  active,
  memoryEnabled,
  onMemoryEnabledChange,
  onDirtyChange,
}: ComponentProps<typeof MemoryBody>): JSX.Element {
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<MemoryPage>({ kind: "list" });
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const busyRef = useRef(false);
  // Read by a request that settles after the reader has moved on.
  const pageRef = useRef(page);
  useLayoutEffect(() => {
    pageRef.current = page;
  });

  useEffect(() => {
    const dirty =
      page.kind !== "list" &&
      draft.trim() !== (page.kind === "edit" ? page.fact.content : "");
    onDirtyChange?.(dirty);
  }, [draft, onDirtyChange, page]);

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

  const loading = active && !loaded && error === null;
  const showEmpty = !loading && !error && facts.length === 0;

  const openNew = () => {
    setPage({ kind: "new" });
    setDraft("");
    setError(null);
  };

  const openEdit = (fact: MemoryFact) => {
    setPage({ kind: "edit", fact });
    setDraft(fact.content);
    setError(null);
    setDeleteOpen(false);
    setDeleteError(null);
  };

  const goList = () => {
    setPage({ kind: "list" });
    setDraft("");
    setDeleteOpen(false);
    setDeleteError(null);
  };

  const handleSave = async () => {
    const content = draft.trim();
    if (!content || busyRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setError(null);
    setListError(null);
    try {
      if (page.kind === "new") {
        const created = await createMemoryFact(content);
        setFacts((prev) => [created, ...prev]);
      } else if (page.kind === "edit") {
        const updated = await updateMemoryFact(page.fact.id, content);
        setFacts((prev) =>
          prev.map((fact) => (fact.id === updated.id ? updated : fact)),
        );
      }
      if (pageRef.current === page) goList();
    } catch {
      const message =
        page.kind === "new"
          ? "Couldn't save that fact. Please try again."
          : "Couldn't update that fact. Please try again.";
      if (pageRef.current === page) setError(message);
      else setListError(message);
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (page.kind !== "edit" || busyRef.current) return;
    busyRef.current = true;
    setDeleting(true);
    setError(null);
    setDeleteError(null);
    setListError(null);
    const id = page.fact.id;
    const stillThere = () =>
      pageRef.current.kind === "edit" && pageRef.current.fact.id === id;
    try {
      await deleteMemoryFact(id);
      setFacts((prev) => prev.filter((fact) => fact.id !== id));
      if (stillThere()) goList();
    } catch {
      const message = "Couldn't delete that fact. Please try again.";
      if (stillThere()) {
        setDeleteError(message);
        setDeleteOpen(true);
      } else {
        setListError(message);
      }
    } finally {
      busyRef.current = false;
      setDeleting(false);
    }
  };

  if (page.kind !== "list") {
    const canSave =
      draft.trim().length > 0 &&
      (page.kind === "new" || draft.trim() !== page.fact.content) &&
      !saving;
    return (
      <div data-testid="memory-dialog" className="e2-body">
        <span hidden data-glass-mount="memory-dialog-glass" />
        <div className="e2-toolbar e2-back">
          <ButtonGlass type="button" onClick={goList} data-testid="memory-edit-cancel">
            Back
          </ButtonGlass>
          <ButtonGlass
            type="button"
            variant="primary"
            disabled={!canSave}
            onClick={() => void handleSave()}
            data-testid={page.kind === "new" ? "memory-add-button" : "memory-edit-save"}
          >
            Save
          </ButtonGlass>
        </div>
        <section className="g-card e2-group">
          <div className="g-row e2-field-cell">
            <FieldAreaGlass
              value={draft}
              maxLength={FACT_MAX}
              rows={5}
              aria-label="Fact"
              placeholder="Something Glassbell should remember"
              data-testid={
                page.kind === "new" ? "memory-add-input" : "memory-edit-input"
              }
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
          </div>
        </section>
        <p className="e2-foot">Up to 2,000 characters.</p>
        {page.kind === "edit" ? (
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
      </div>
    );
  }

  return (
    <div data-testid="memory-dialog" className="e2-body">
      <span hidden data-glass-mount="memory-dialog-glass" />
      <h2 className="e2-title">Memory</h2>
      <div className="e2-toolbar">
        <ButtonGlass
          type="button"
          onClick={openNew}
          data-testid="memory-add-button"
        >
          Add a fact
        </ButtonGlass>
      </div>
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
                  onClick={() => openEdit(fact)}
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
