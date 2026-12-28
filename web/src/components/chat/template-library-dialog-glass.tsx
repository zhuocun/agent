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
import { ChevronRight, FileText, Plus } from "lucide-react";

import {
  EditorGlass,
  useEditorPages,
  type EditorHost,
} from "@/components/chat/settings-editor-glass";
import type { TemplateLibraryBody } from "@/components/chat/template-library-dialog";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import { FieldAreaGlass, FieldGlass } from "@/components/ui/field-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import {
  createPromptTemplate,
  deletePromptTemplate,
  fetchPromptTemplates,
  updatePromptTemplate,
} from "@/lib/apiClient";
import type { PromptTemplate } from "@/lib/types";

import "./dialogs-e2-glass.css";

const TITLE_MAX = 200;
const BODY_MAX = 10000;
const DESCRIPTION_MAX = 500;

function PromptEditor({
  template,
  host,
  onSaved,
  onDeleted,
  onFailedElsewhere,
  onDirtyChange,
}: {
  template: PromptTemplate | null;
  host: EditorHost;
  onSaved: (template: PromptTemplate) => void;
  onDeleted: (id: string) => void;
  onFailedElsewhere: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}): JSX.Element {
  const [title, setTitle] = useState(template?.title ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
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
          ?.setAttribute("data-testid", "template-delete-cancel");
        buttons
          .find((button) => button.textContent === "Delete Template")
          ?.setAttribute("data-testid", "template-delete-confirm");
        return;
      }
      frames += 1;
      if (frames < 30) raf = window.requestAnimationFrame(stamp);
    };
    raf = window.requestAnimationFrame(stamp);
    return () => window.cancelAnimationFrame(raf);
  }, [deleteOpen]);

  const dirty =
    title !== (template?.title ?? "") ||
    body !== (template?.body ?? "") ||
    description !== (template?.description ?? "");
  const canSave =
    title.trim().length > 0 && body.trim().length > 0 && dirty && !saving;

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
    const next = {
      title: title.trim(),
      body: body.trim(),
      description: description.trim() || null,
    };
    if (!next.title || !next.body || busyRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        template
          ? await updatePromptTemplate(template.id, next)
          : await createPromptTemplate(next),
      );
      done();
    } catch {
      fail(
        template
          ? "Couldn't update that template. Please try again."
          : "Couldn't save that template. Please try again.",
        setError,
      );
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!template || busyRef.current) return;
    busyRef.current = true;
    setDeleting(true);
    setError(null);
    setDeleteError(null);
    try {
      await deletePromptTemplate(template.id);
      onDeleted(template.id);
      done();
    } catch {
      fail("Couldn't delete that template. Please try again.", (message) => {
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
      testId="template-dialog"
      mount="template-library-dialog-glass"
      dirty={dirty}
      busy={saving || deleting}
      canSave={canSave}
      onSave={() => void handleSave()}
      saveTestId={template ? "template-edit-save" : "template-add-button"}
      backTestId="template-edit-cancel"
      onDirtyChange={onDirtyChange}
    >
      <section className="g-card e2-group">
        <div className="g-row e2-field-cell">
          <FieldGlass
            value={title}
            maxLength={TITLE_MAX}
            placeholder="Name"
            aria-label="Name"
            data-testid={template ? "template-edit-title" : "template-add-title"}
            onChange={(event) => setTitle(event.currentTarget.value)}
          />
        </div>
        <div className="g-row e2-field-cell">
          <FieldGlass
            value={description}
            maxLength={DESCRIPTION_MAX}
            placeholder="Description (optional)"
            aria-label="Description (optional)"
            data-testid={template ? "template-edit-description" : "template-add-description"}
            onChange={(event) => setDescription(event.currentTarget.value)}
          />
        </div>
      </section>
      <section className="g-card e2-group">
        <div className="g-row e2-field-cell">
          <FieldAreaGlass
            value={body}
            maxLength={BODY_MAX}
            rows={8}
            placeholder="Prompt text"
            aria-label="Prompt text"
            data-testid={template ? "template-edit-body" : "template-add-body"}
            onChange={(event) => setBody(event.currentTarget.value)}
          />
        </div>
      </section>
      <p className="e2-foot">
        Write a blank as {"{{name}}"}. The first blank is selected when you
        insert the template.
      </p>
      {template ? (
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
              data-testid="template-delete-button"
              disabled={deleting}
            >
              Delete Template
            </ConfirmGlassTrigger>
            <ConfirmGlassContent
              title={`Delete "${template.title}"?`}
              body="This can't be undone."
              action="Delete Template"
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

export function TemplateLibraryBodyGlass({
  active,
  onDirtyChange,
}: ComponentProps<typeof TemplateLibraryBody>): JSX.Element {
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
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
  }, [active]);

  const loading = active && !loaded && error === null;
  const showEmpty = !loading && !error && templates.length === 0;

  const editor = (
    template: PromptTemplate | null,
  ): [string, (host: EditorHost) => JSX.Element] => [
    template ? "Edit Template" : "New Template",
    (host) => (
      <PromptEditor
        template={template}
        host={host}
        onSaved={(saved) =>
          setTemplates((prev) =>
            template
              ? prev.map((row) => (row.id === saved.id ? saved : row))
              : [saved, ...prev],
          )
        }
        onDeleted={(id) =>
          setTemplates((prev) => prev.filter((row) => row.id !== id))
        }
        onFailedElsewhere={setListError}
        onDirtyChange={reportDirty}
      />
    ),
  ];

  const pages = useEditorPages({
    label: "Add a template",
    icon: <Plus aria-hidden="true" size={20} />,
    testId: undefined,
    item: () => editor(null),
  });
  const openEditor = (template: PromptTemplate | null) => {
    setError(null);
    setListError(null);
    pages.open(...editor(template));
  };

  if (pages.inline) return <>{pages.inline}</>;

  return (
    <div data-testid="template-dialog" className="e2-body">
      <span hidden data-glass-mount="template-library-dialog-glass" />
      {pages.bridge}
      {pages.inStack ? null : (
        <>
          <h2 className="e2-title">Prompt Templates</h2>
          <div className="e2-toolbar">
            <ButtonGlass type="button" onClick={() => openEditor(null)}>
              Add a template
            </ButtonGlass>
          </div>
        </>
      )}
      {error || listError ? (
        <p role="alert" className="e2-error">
          {error ?? listError}
        </p>
      ) : null}
      {loading ? (
        <section className="g-card e2-group" aria-busy="true">
          <div className="g-row">
            <SkeletonGlass width="70%" label="Loading templates" />
          </div>
        </section>
      ) : null}
      {showEmpty ? (
        <div className="e2-empty">
          <FileText aria-hidden="true" size={24} />
          <h2>No Templates</h2>
          <p>Save a prompt you use often.</p>
        </div>
      ) : null}
      {!loading && templates.length > 0 ? (
        <>
          <ul className="g-card e2-group" data-testid="template-list">
            {templates.map((template) => (
              <li key={template.id} data-testid="template-item">
                <button
                  type="button"
                  className="g-row"
                  data-testid="template-edit-button"
                  onClick={() => openEditor(template)}
                >
                  <span className="e2-row-main">
                    {template.title}
                    {template.description ? (
                      <span className="e2-sub">{template.description}</span>
                    ) : null}
                  </span>
                  <ChevronRight aria-hidden="true" size={16} className="e2-chev rtl-flip" />
                </button>
              </li>
            ))}
          </ul>
          <p className="e2-foot">
            Use one from the plus button in any chat. Words in {"{{braces}}"} are
            blanks to fill in.
          </p>
        </>
      ) : null}
    </div>
  );
}
