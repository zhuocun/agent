"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type JSX } from "react";
import { Brain, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createMemoryFact,
  deleteMemoryFact,
  fetchMemoryFacts,
  updateMemoryFact,
} from "@/lib/apiClient";
import type { MemoryFact } from "@/lib/types";

const FACT_MAX = 2000;
const DELETE_NAME_MAX = 80;

// Confirm copy names the fact. A 2000-character body would overflow the
// dialog, so the quoted name is a short prefix of the saved text.
function factDeleteName(content: string): string {
  const trimmed = content.trim();
  if (trimmed.length <= DELETE_NAME_MAX) return trimmed;
  return `${trimmed.slice(0, DELETE_NAME_MAX - 1)}…`;
}

// One object so a successful save can clear the id and the text together, and
// only when this editor is still the row that was saved.
interface FactEditor {
  id: string;
  text: string;
}

export interface MemoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The current opt-in state + a persister wired by the parent through the
  // existing preferences flow (so the toggle round-trips to the BE).
  memoryEnabled: boolean;
  onMemoryEnabledChange: (next: boolean) => void;
}

export interface MemoryBodyProps {
  // Drives the load/reset lifecycle. When hosted inside the Settings hub this
  // is the "is the Memory tab active" flag; standalone it mirrors dialog open.
  active: boolean;
  memoryEnabled: boolean;
  onMemoryEnabledChange: (next: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

// The editable, attributed fact ledger — the glass-box differentiator
// made operable. Lists/adds/edits/deletes the caller's saved facts and exposes
// the opt-in toggle. All endpoints are caller-scoped + anonymous-allowed.
//
// The inner body is extracted so the Settings hub can host it as a tab while the
// `<MemoryDialog>` wrapper below stays exported for any standalone caller. The
// `memory-dialog` testid lives on the body's root so `getByTestId('memory-dialog')`
// resolves whether the body sits in its own dialog or inside the Settings hub.
export function MemoryBody({
  active,
  memoryEnabled,
  onMemoryEnabledChange,
  onDirtyChange,
}: MemoryBodyProps): JSX.Element {
  const open = active;
  const toggleId = useId();
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  // `loaded` flips true after the first fetch settles (success OR error) so the
  // loading state is derived without a synchronous setState in the effect body
  // (mirrors ActivityDialog; the repo lints react-hooks/set-state-in-effect).
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  // The fact currently being edited inline, plus its working text.
  const [editor, setEditor] = useState<FactEditor | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Synchronous in-flight guard. `busyId` state is not visible until the next
  // render, so a second Save/Delete click in the same turn must read this.
  const busyIdRef = useRef<string | null>(null);
  // The fact waiting on the confirmation dialog. Null when that dialog is closed.
  const [pendingDelete, setPendingDelete] = useState<MemoryFact | null>(null);
  const lastPendingDeleteRef = useRef<MemoryFact | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);
  const addInputRef = useRef<HTMLTextAreaElement | null>(null);
  const deleteButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  useLayoutEffect(() => {
    const editingFact = editor
      ? facts.find((fact) => fact.id === editor.id)
      : undefined;
    const dirty =
      draft.trim().length > 0 ||
      (editor !== null && editor.text !== (editingFact?.content ?? ""));
    onDirtyChange?.(dirty);
  }, [draft, editor, facts, onDirtyChange]);

  const focusAfterConfirmClose = (deletedId: string | null): void => {
    window.requestAnimationFrame(() => {
      if (deletedId === null) {
        const trigger = deleteTriggerRef.current;
        if (trigger && document.contains(trigger)) {
          trigger.focus();
          return;
        }
      } else {
        const next = facts.find((fact) => fact.id !== deletedId);
        const nextButton = next
          ? deleteButtonRefs.current.get(next.id)
          : undefined;
        if (nextButton && document.contains(nextButton)) {
          nextButton.focus();
          return;
        }
      }
      addInputRef.current?.focus();
    });
  };

  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  const loading = open && !loaded && error === null;

  const handleAdd = async (): Promise<void> => {
    const content = draft.trim();
    if (!content || adding) return;
    setAdding(true);
    setError(null);
    try {
      const created = await createMemoryFact(content);
      // Newest-first, matching the BE list order.
      setFacts((prev) => [created, ...prev]);
      setDraft("");
    } catch {
      setError("Couldn't save that fact. Please try again.");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (fact: MemoryFact): void => {
    if (busyIdRef.current !== null) return;
    setEditor({ id: fact.id, text: fact.content });
  };

  const cancelEdit = (): void => {
    setEditor(null);
  };

  const handleSaveEdit = async (id: string): Promise<void> => {
    if (busyIdRef.current !== null) return;
    const content = editor?.id === id ? editor.text.trim() : "";
    if (!content) return;
    busyIdRef.current = id;
    setBusyId(id);
    setError(null);
    try {
      const updated = await updateMemoryFact(id, content);
      setFacts((prev) => prev.map((f) => (f.id === id ? updated : f)));
      // Read the live editor from state, not the pre-await closure. Clear the
      // text only together with the saved id; a newer edit of another fact stays.
      setEditor((live) => (live?.id === id ? null : live));
    } catch {
      setError("Couldn't update that fact. Please try again.");
    } finally {
      if (busyIdRef.current === id) {
        busyIdRef.current = null;
        setBusyId(null);
      }
    }
  };

  const requestDelete = (fact: MemoryFact, trigger: HTMLElement): void => {
    if (busyIdRef.current !== null || deleting) return;
    deleteTriggerRef.current = trigger;
    setError(null);
    lastPendingDeleteRef.current = fact;
    setPendingDelete(fact);
  };

  const closeDeleteConfirm = (): void => {
    if (deleting) return;
    setPendingDelete(null);
    focusAfterConfirmClose(null);
  };

  const handleDelete = async (): Promise<void> => {
    const target = pendingDelete;
    if (target === null || busyIdRef.current !== null) return;
    const id = target.id;
    busyIdRef.current = id;
    setBusyId(id);
    setDeleting(true);
    setError(null);
    try {
      await deleteMemoryFact(id);
      setFacts((prev) => prev.filter((f) => f.id !== id));
      lastPendingDeleteRef.current = null;
      setPendingDelete(null);
      focusAfterConfirmClose(id);
    } catch {
      setError("Couldn't delete that fact. Please try again.");
    } finally {
      if (busyIdRef.current === id) {
        busyIdRef.current = null;
        setBusyId(null);
      }
      setDeleting(false);
    }
  };

  const showEmpty = !loading && !error && facts.length === 0;

  return (
    <div data-testid="memory-dialog" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 text-center sm:text-left">
        <h2 className="text-lg leading-none font-semibold">Memory</h2>
        <p className="ui-body text-muted-foreground">
          The facts the assistant can remember about you. Add, edit, or remove
          them anytime — they&apos;re only used when memory is on, and never in
          temporary chats.
        </p>
      </div>

      <div className="-mr-2 mt-4 min-h-0 max-h-[60dvh] flex-1 space-y-5 overflow-y-auto overscroll-contain pr-2 sm:max-h-none">
          {/* Opt-in toggle */}
          <label
            htmlFor={toggleId}
            className="flex min-h-11 cursor-pointer items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <span className="ui-list-row font-medium">Use memory in chats</span>
              <p className="mt-0.5 ui-caption text-muted-foreground">
                Off by default. When on, your saved facts are added to new,
                non-temporary chats.
              </p>
            </div>
            <Switch
              id={toggleId}
              className="shrink-0"
              checked={memoryEnabled}
              onCheckedChange={onMemoryEnabledChange}
              data-testid="memory-enabled-switch"
            />
          </label>

          {/* Add a fact */}
          <div className="space-y-2">
            <Label htmlFor="memory-add-input">Add a fact</Label>
            <Textarea
              ref={addInputRef}
              id="memory-add-input"
              value={draft}
              maxLength={FACT_MAX}
              rows={2}
              onChange={(event) => setDraft(event.currentTarget.value)}
              className="min-h-16 [@media(hover:none)]:min-h-16 focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
              placeholder="e.g. I prefer concise answers and metric units."
              data-testid="memory-add-input"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleAdd()}
                disabled={adding || draft.trim().length === 0}
                data-testid="memory-add-button"
              >
                <Plus aria-hidden className="size-3.5" />
                <span>Add fact</span>
              </Button>
            </div>
          </div>

          {error && pendingDelete === null ? (
            <Alert variant="inline">
              {error}
            </Alert>
          ) : null}

          {/* The ledger */}
          <section className="space-y-2">
            {loading ? (
              <p className="ui-body text-muted-foreground">Loading…</p>
            ) : showEmpty ? (
              <p className="ui-body text-muted-foreground">
                No saved facts yet. Add one above, and it&apos;ll appear here.
              </p>
            ) : (
              <ul className="space-y-2" data-testid="memory-list">
                {facts.map((fact) => (
                  <li
                    key={fact.id}
                    data-testid="memory-fact"
                  >
                    <Card variant="glass" density="regular">
                      {editor?.id === fact.id ? (
                        <>
                          <Textarea
                            value={editor.text}
                            maxLength={FACT_MAX}
                            rows={2}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              setEditor((live) =>
                                live && live.id === fact.id
                                  ? { ...live, text: value }
                                  : live,
                              );
                            }}
                            className="min-h-16 [@media(hover:none)]:min-h-16 focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
                            data-testid="memory-edit-input"
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={cancelEdit}
                              data-testid="memory-edit-cancel"
                            >
                              <X aria-hidden className="size-3.5" />
                              <span>Cancel</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void handleSaveEdit(fact.id)}
                              disabled={
                                busyId !== null || editor.text.trim().length === 0
                              }
                              data-testid="memory-edit-save"
                            >
                              Save
                            </Button>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-start gap-3">
                          <Brain
                            aria-hidden
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          />
                          <p className="min-w-0 flex-1 ui-list-row break-words whitespace-pre-wrap">
                            {fact.content}
                          </p>
                          <div className="flex shrink-0 items-center gap-1 [@media(hover:none)]:gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Edit fact"
                              onClick={() => startEdit(fact)}
                              disabled={busyId !== null}
                              data-testid="memory-edit-button"
                            >
                              <Pencil aria-hidden className="size-3.5" />
                            </Button>
                            <Button
                              ref={(node) => {
                                if (node) deleteButtonRefs.current.set(fact.id, node);
                                else deleteButtonRefs.current.delete(fact.id);
                              }}
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete fact: ${factDeleteName(fact.content)}`}
                              onClick={(event) =>
                                requestDelete(fact, event.currentTarget)
                              }
                              disabled={busyId !== null}
                              data-testid="memory-delete-button"
                            >
                              <Trash2 aria-hidden className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
      </div>

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(next) => {
          if (next) {
            if (lastPendingDeleteRef.current) {
              setPendingDelete(lastPendingDeleteRef.current);
            }
            return;
          }
          closeDeleteConfirm();
        }}
      >
        <DialogContent className="sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Delete fact?</DialogTitle>
            <DialogDescription>
              {pendingDelete
                ? `This will delete "${factDeleteName(pendingDelete.content)}" permanently. This can't be undone.`
                : null}
            </DialogDescription>
          </DialogHeader>
          {error && pendingDelete !== null ? (
            <Alert variant="inline">{error}</Alert>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={closeDeleteConfirm}
              disabled={deleting}
              className="h-11 rounded-full px-6"
              autoFocus
              data-testid="memory-delete-cancel"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={deleting}
              data-testid="memory-delete-confirm"
              className="h-11 rounded-full bg-destructive px-6 text-destructive-foreground hover:bg-destructive/90 dark:bg-destructive dark:text-destructive-foreground dark:hover:bg-destructive/90"
            >
              {deleting ? (
                <>
                  <Loader2
                    aria-hidden
                    className="size-4 motion-safe:animate-spin"
                  />
                  <span>Deleting…</span>
                </>
              ) : (
                "Delete"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Standalone dialog wrapper — preserved so existing/standalone callers keep
// working. The body is the same one the Settings hub hosts as a tab; here it is
// wrapped in its own Dialog. `active` mirrors the dialog's open state so the
// fetch lifecycle fires on open.
export function MemoryDialog({
  open,
  onOpenChange,
  memoryEnabled,
  onMemoryEnabledChange,
}: MemoryDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex [--dialog-max-h:80dvh] max-h-[80dvh] min-h-0 flex-col overflow-hidden sm:max-h-[85dvh]">
        {open ? (
          <MemoryBody
            active={open}
            memoryEnabled={memoryEnabled}
            onMemoryEnabledChange={onMemoryEnabledChange}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
