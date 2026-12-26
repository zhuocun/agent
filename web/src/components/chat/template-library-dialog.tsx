"use client";

import { useEffect, useRef, useState, type JSX } from "react";
import { FileText, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createPromptTemplate,
  deletePromptTemplate,
  fetchPromptTemplates,
  updatePromptTemplate,
} from "@/lib/apiClient";
import type { PromptTemplate } from "@/lib/types";

const TITLE_MAX = 200;
const BODY_MAX = 10000;
const DESCRIPTION_MAX = 500;
const DELETE_NAME_MAX = 80;

// Confirm copy names the template by title. A long title is shortened so the
// quoted name stays inside the dialog.
function templateDeleteName(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length <= DELETE_NAME_MAX) return trimmed;
  return `${trimmed.slice(0, DELETE_NAME_MAX - 1)}…`;
}

// One object so a successful save can clear every field together, and only
// when this editor is still the row that was saved.
interface TemplateEditor {
  id: string;
  title: string;
  body: string;
  description: string;
}

export interface TemplateLibraryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface TemplateLibraryBodyProps {
  // Drives the load lifecycle. When hosted in the Settings hub this is the "is
  // the Templates tab active" flag; standalone it mirrors dialog open.
  active: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

// The prompt library: user-authored, reusable templates. Lists / creates
// / edits / deletes the caller's templates. All endpoints are caller-scoped +
// anonymous-allowed. Selecting a template (from the composer picker) prefills
// the composer — this dialog is the editable store behind that affordance.
export function TemplateLibraryBody({
  active,
  onDirtyChange,
}: TemplateLibraryBodyProps): JSX.Element {
  const open = active;
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  // `loaded` flips true after the first fetch settles (success OR error) so the
  // loading state is derived without a synchronous setState in the effect body
  // (mirrors MemoryDialog; the repo lints react-hooks/set-state-in-effect).
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Working draft for the "add" form.
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [adding, setAdding] = useState(false);
  // The template currently being edited inline, plus its working fields.
  const [editor, setEditor] = useState<TemplateEditor | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Synchronous in-flight guard. `busyId` state is not visible until the next
  // render, so a second Save/Delete click in the same turn must read this.
  const busyIdRef = useRef<string | null>(null);
  const editRowRef = useRef<HTMLLIElement>(null);
  const editingId = editor?.id ?? null;
  // The template waiting on the confirmation dialog. Null when that dialog is closed.
  const [pendingDelete, setPendingDelete] = useState<PromptTemplate | null>(
    null,
  );
  const lastPendingDeleteRef = useRef<PromptTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);
  const addTitleRef = useRef<HTMLInputElement | null>(null);
  const deleteButtonRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    const editing = editor
      ? templates.find((template) => template.id === editor.id)
      : undefined;
    const dirty =
      draftTitle.trim().length > 0 ||
      draftBody.trim().length > 0 ||
      draftDescription.trim().length > 0 ||
      (editor !== null &&
        (editor.title !== (editing?.title ?? "") ||
          editor.body !== (editing?.body ?? "") ||
          (editor.description ?? "") !== (editing?.description ?? "")));
    onDirtyChange?.(dirty);
  }, [
    draftTitle,
    draftBody,
    draftDescription,
    editor,
    templates,
    onDirtyChange,
  ]);

  const focusAfterConfirmClose = (deletedId: string | null): void => {
    window.requestAnimationFrame(() => {
      if (deletedId === null) {
        const trigger = deleteTriggerRef.current;
        if (trigger && document.contains(trigger)) {
          trigger.focus();
          return;
        }
      } else {
        const next = templates.find((template) => template.id !== deletedId);
        const nextButton = next
          ? deleteButtonRefs.current.get(next.id)
          : undefined;
        if (nextButton && document.contains(nextButton)) {
          nextButton.focus();
          return;
        }
      }
      addTitleRef.current?.focus();
    });
  };

  useEffect(() => {
    if (editingId) {
      editRowRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [editingId]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let cancelled = false;
    void (async () => {
      try {
        const rows = await fetchPromptTemplates(controller.signal);
        if (cancelled) return;
        setTemplates(rows);
        setLoaded(true);
      } catch {
        if (cancelled) return;
        setError("Couldn't load your templates. Please try again.");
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
    const title = draftTitle.trim();
    const body = draftBody.trim();
    if (!title || !body || adding) return;
    setAdding(true);
    setError(null);
    try {
      const created = await createPromptTemplate({
        title,
        body,
        description: draftDescription.trim() || null,
      });
      // Newest-first, matching the BE list order.
      setTemplates((prev) => [created, ...prev]);
      setDraftTitle("");
      setDraftBody("");
      setDraftDescription("");
    } catch {
      setError("Couldn't save that template. Please try again.");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (template: PromptTemplate): void => {
    if (busyIdRef.current !== null) return;
    setEditor({
      id: template.id,
      title: template.title,
      body: template.body,
      description: template.description ?? "",
    });
  };

  const cancelEdit = (): void => {
    setEditor(null);
  };

  const handleSaveEdit = async (id: string): Promise<void> => {
    if (busyIdRef.current !== null) return;
    const title = editor?.id === id ? editor.title.trim() : "";
    const body = editor?.id === id ? editor.body.trim() : "";
    const description = editor?.id === id ? editor.description.trim() : "";
    if (!title || !body) return;
    busyIdRef.current = id;
    setBusyId(id);
    setError(null);
    try {
      const updated = await updatePromptTemplate(id, {
        title,
        body,
        description: description || null,
      });
      setTemplates((prev) => prev.map((t) => (t.id === id ? updated : t)));
      // Read the live editor from state, not the pre-await closure. Clear the
      // fields only together with the saved id; a newer edit of another row stays.
      setEditor((live) => (live?.id === id ? null : live));
    } catch {
      setError("Couldn't update that template. Please try again.");
    } finally {
      if (busyIdRef.current === id) {
        busyIdRef.current = null;
        setBusyId(null);
      }
    }
  };

  const requestDelete = (
    template: PromptTemplate,
    trigger: HTMLElement,
  ): void => {
    if (busyIdRef.current !== null || deleting) return;
    deleteTriggerRef.current = trigger;
    setError(null);
    lastPendingDeleteRef.current = template;
    setPendingDelete(template);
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
      await deletePromptTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      lastPendingDeleteRef.current = null;
      setPendingDelete(null);
      focusAfterConfirmClose(id);
    } catch {
      setError("Couldn't delete that template. Please try again.");
    } finally {
      if (busyIdRef.current === id) {
        busyIdRef.current = null;
        setBusyId(null);
      }
      setDeleting(false);
    }
  };

  const showEmpty = !loading && !error && templates.length === 0;
  const canAdd =
    draftTitle.trim().length > 0 && draftBody.trim().length > 0 && !adding;

  return (
    <div data-testid="template-dialog" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 text-center sm:text-left">
        <h2 className="text-lg leading-none font-semibold">Prompt templates</h2>
        <p className="ui-body text-muted-foreground">
          Reusable prompts you can drop into the composer. Use{" "}
          <code className="font-mono ui-caption">{"{{placeholders}}"}</code> for the
          parts you fill in each time.
        </p>
      </div>

      <div className="-mr-2 mt-4 min-h-0 max-h-[60dvh] flex-1 space-y-5 overflow-y-auto overscroll-contain pr-2 sm:max-h-none">
          {/* Add a template */}
          <div className="space-y-2">
            <Label htmlFor="template-add-title">Add a template</Label>
            <Input
              ref={addTitleRef}
              id="template-add-title"
              value={draftTitle}
              maxLength={TITLE_MAX}
              onChange={(event) => setDraftTitle(event.currentTarget.value)}
              className="h-auto py-2 leading-5 [@media(hover:none)]:h-auto focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
              placeholder="Title — e.g. Blog post outline"
              data-testid="template-add-title"
            />
            <Textarea
              id="template-add-body"
              value={draftBody}
              maxLength={BODY_MAX}
              rows={3}
              onChange={(event) => setDraftBody(event.currentTarget.value)}
              className="focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
              placeholder="Body — e.g. Write a blog post about {{topic}} for {{audience}}."
              data-testid="template-add-body"
            />
            <Input
              id="template-add-description"
              value={draftDescription}
              maxLength={DESCRIPTION_MAX}
              onChange={(event) =>
                setDraftDescription(event.currentTarget.value)
              }
              className="h-auto py-2 leading-5 [@media(hover:none)]:h-auto focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
              placeholder="Description (optional)"
              data-testid="template-add-description"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleAdd()}
                disabled={!canAdd}
                data-testid="template-add-button"
              >
                <Plus aria-hidden className="size-3.5" />
                <span>Add template</span>
              </Button>
            </div>
          </div>

          {error && pendingDelete === null ? (
            <Alert variant="inline">
              {error}
            </Alert>
          ) : null}

          {/* The library */}
          <section className="space-y-2">
            {loading ? (
              <p className="ui-body text-muted-foreground">Loading…</p>
            ) : showEmpty ? (
              <p className="ui-body text-muted-foreground">
                No templates yet. Add one above, and it&apos;ll appear here.
              </p>
            ) : (
              <ul className="space-y-2" data-testid="template-list">
                {templates.map((template) => (
                  <li
                    key={template.id}
                    ref={editor?.id === template.id ? editRowRef : undefined}
                    data-testid="template-item"
                  >
                    <Card variant="glass" density="regular">
                      {editor?.id === template.id ? (
                        <>
                          <Input
                            value={editor.title}
                            maxLength={TITLE_MAX}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              setEditor((live) =>
                                live && live.id === template.id
                                  ? { ...live, title: value }
                                  : live,
                              );
                            }}
                            className="h-auto py-2 leading-5 [@media(hover:none)]:h-auto focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
                            data-testid="template-edit-title"
                          />
                          <Textarea
                            value={editor.body}
                            maxLength={BODY_MAX}
                            rows={3}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              setEditor((live) =>
                                live && live.id === template.id
                                  ? { ...live, body: value }
                                  : live,
                              );
                            }}
                            className="focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
                            data-testid="template-edit-body"
                          />
                          <Input
                            value={editor.description}
                            maxLength={DESCRIPTION_MAX}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              setEditor((live) =>
                                live && live.id === template.id
                                  ? { ...live, description: value }
                                  : live,
                              );
                            }}
                            className="h-auto py-2 leading-5 [@media(hover:none)]:h-auto focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
                            placeholder="Description (optional)"
                            data-testid="template-edit-description"
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={cancelEdit}
                              data-testid="template-edit-cancel"
                            >
                              <X aria-hidden className="size-3.5" />
                              <span>Cancel</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void handleSaveEdit(template.id)}
                              disabled={
                                busyId !== null ||
                                editor.title.trim().length === 0 ||
                                editor.body.trim().length === 0
                              }
                              data-testid="template-edit-save"
                            >
                              Save
                            </Button>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-start gap-3">
                          <FileText
                            aria-hidden
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="ui-list-row font-medium break-words">
                              {template.title}
                            </p>
                            {template.description ? (
                              <p className="ui-caption text-muted-foreground break-words">
                                {template.description}
                              </p>
                            ) : null}
                            <p className="ui-body break-words whitespace-pre-wrap text-muted-foreground">
                              {template.body}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 [@media(hover:none)]:gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Edit template"
                              onClick={() => startEdit(template)}
                              disabled={busyId !== null}
                              data-testid="template-edit-button"
                            >
                              <Pencil aria-hidden className="size-3.5" />
                            </Button>
                            <Button
                              ref={(node) => {
                                if (node)
                                  deleteButtonRefs.current.set(template.id, node);
                                else deleteButtonRefs.current.delete(template.id);
                              }}
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Delete template: ${templateDeleteName(template.title)}`}
                              onClick={(event) =>
                                requestDelete(template, event.currentTarget)
                              }
                              disabled={busyId !== null}
                              data-testid="template-delete-button"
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
            <DialogTitle>Delete template?</DialogTitle>
            <DialogDescription>
              {pendingDelete
                ? `This will delete "${templateDeleteName(pendingDelete.title)}" permanently. This can't be undone.`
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
              data-testid="template-delete-cancel"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={deleting}
              data-testid="template-delete-confirm"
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

// Standalone dialog wrapper — preserved for any standalone caller. The body is
// the same one the Settings hub hosts as a tab.
export function TemplateLibraryDialog({
  open,
  onOpenChange,
}: TemplateLibraryDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex [--dialog-max-h:80dvh] max-h-[80dvh] min-h-0 flex-col overflow-hidden sm:max-h-[85dvh]">
        {open ? <TemplateLibraryBody active={open} /> : null}
      </DialogContent>
    </Dialog>
  );
}
