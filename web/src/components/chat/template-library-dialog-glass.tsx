"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type JSX,
} from "react";
import { ChevronRight, FileText } from "lucide-react";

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

type TemplatePage =
  | { kind: "list" }
  | { kind: "new" }
  | { kind: "edit"; template: PromptTemplate };

export function TemplateLibraryBodyGlass({
  active,
  onDirtyChange,
}: ComponentProps<typeof TemplateLibraryBody>): JSX.Element {
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<TemplatePage>({ kind: "list" });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [description, setDescription] = useState("");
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
    if (page.kind === "list") {
      onDirtyChange?.(false);
      return;
    }
    const original =
      page.kind === "edit"
        ? page.template
        : { title: "", body: "", description: "" };
    const dirty =
      title !== original.title ||
      body !== original.body ||
      description !== (original.description ?? "");
    onDirtyChange?.(dirty);
  }, [body, description, onDirtyChange, page, title]);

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

  const loading = active && !loaded && error === null;
  const showEmpty = !loading && !error && templates.length === 0;

  const goList = () => {
    setPage({ kind: "list" });
    setTitle("");
    setBody("");
    setDescription("");
    setDeleteOpen(false);
    setDeleteError(null);
  };

  const openEdit = (template: PromptTemplate) => {
    setPage({ kind: "edit", template });
    setTitle(template.title);
    setBody(template.body);
    setDescription(template.description ?? "");
    setError(null);
    setDeleteOpen(false);
    setDeleteError(null);
  };

  const handleSave = async () => {
    const nextTitle = title.trim();
    const nextBody = body.trim();
    if (!nextTitle || !nextBody || busyRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setError(null);
    setListError(null);
    try {
      if (page.kind === "new") {
        const created = await createPromptTemplate({
          title: nextTitle,
          body: nextBody,
          description: description.trim() || null,
        });
        setTemplates((prev) => [created, ...prev]);
      } else if (page.kind === "edit") {
        const updated = await updatePromptTemplate(page.template.id, {
          title: nextTitle,
          body: nextBody,
          description: description.trim() || null,
        });
        setTemplates((prev) =>
          prev.map((template) =>
            template.id === updated.id ? updated : template,
          ),
        );
      }
      if (pageRef.current === page) goList();
    } catch {
      const message =
        page.kind === "new"
          ? "Couldn't save that template. Please try again."
          : "Couldn't update that template. Please try again.";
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
    const id = page.template.id;
    const stillThere = () =>
      pageRef.current.kind === "edit" && pageRef.current.template.id === id;
    try {
      await deletePromptTemplate(id);
      setTemplates((prev) => prev.filter((template) => template.id !== id));
      if (stillThere()) goList();
    } catch {
      const message = "Couldn't delete that template. Please try again.";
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
    const original =
      page.kind === "edit"
        ? page.template
        : { title: "", body: "", description: "" };
    const canSave =
      title.trim().length > 0 &&
      body.trim().length > 0 &&
      (title !== original.title ||
        body !== original.body ||
        description !== (original.description ?? "")) &&
      !saving;
    return (
      <div data-testid="template-dialog" className="e2-body">
        <span hidden data-glass-mount="template-library-dialog-glass" />
        <div className="e2-toolbar e2-back">
          <ButtonGlass
            type="button"
            onClick={goList}
            data-testid="template-edit-cancel"
          >
            Back
          </ButtonGlass>
          <ButtonGlass
            type="button"
            variant="primary"
            disabled={!canSave}
            onClick={() => void handleSave()}
            data-testid={
              page.kind === "new" ? "template-add-button" : "template-edit-save"
            }
          >
            Save
          </ButtonGlass>
        </div>
        <section className="g-card e2-group">
          <div className="g-row e2-field-cell">
            <FieldGlass
              value={title}
              maxLength={TITLE_MAX}
              placeholder="Name"
              aria-label="Name"
              data-testid={
                page.kind === "new" ? "template-add-title" : "template-edit-title"
              }
              onChange={(event) => setTitle(event.currentTarget.value)}
            />
          </div>
          <div className="g-row e2-field-cell">
            <FieldGlass
              value={description}
              maxLength={DESCRIPTION_MAX}
              placeholder="Description (optional)"
              aria-label="Description (optional)"
              data-testid={
                page.kind === "new"
                  ? "template-add-description"
                  : "template-edit-description"
              }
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
              data-testid={
                page.kind === "new" ? "template-add-body" : "template-edit-body"
              }
              onChange={(event) => setBody(event.currentTarget.value)}
            />
          </div>
        </section>
        <p className="e2-foot">
          Write a blank as {"{{name}}"}. The first blank is selected when you
          insert the template.
        </p>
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
                data-testid="template-delete-button"
                disabled={deleting}
              >
                Delete Template
              </ConfirmGlassTrigger>
              <ConfirmGlassContent
                title={`Delete "${page.template.title}"?`}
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
      </div>
    );
  }

  return (
    <div data-testid="template-dialog" className="e2-body">
      <span hidden data-glass-mount="template-library-dialog-glass" />
      <h2 className="e2-title">Prompt Templates</h2>
      <div className="e2-toolbar">
        <ButtonGlass type="button" onClick={() => setPage({ kind: "new" })}>
          Add a template
        </ButtonGlass>
      </div>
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
                  onClick={() => openEdit(template)}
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
