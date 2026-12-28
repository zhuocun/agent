"use client";

import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

import { useDiscardConfirm } from "@/components/chat/discard-confirm-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  SheetGlassPage,
  useSheetGlassPageHeader,
  useSheetGlassPages,
} from "@/components/ui/sheet-glass";

import "./dialogs-e2-glass.css";

export interface EditorHost {
  // False once the reader has left this edit page, so a request that settles
  // late does not move them or ask them anything.
  isCurrent: () => boolean;
  release: () => void;
  close: () => void;
}

type Pages = ReturnType<typeof useSheetGlassPages>;

// useSheetGlassPages throws outside a page stack, so only this child calls it.
function PagesHandle({
  pagesRef,
}: {
  pagesRef: RefObject<Pages | null>;
}): null {
  const pages = useSheetGlassPages();
  useLayoutEffect(() => {
    pagesRef.current = pages;
  });
  return null;
}

// Where a settings list shows its edit page: pushed onto the sheet's pages
// when the list is in a page stack, in the list's place otherwise.
export function useEditorPages(action: {
  label: string;
  icon: ReactNode;
  testId?: string;
  item: () => [title: string, editor: (host: EditorHost) => ReactNode];
}) {
  const pagesRef = useRef<Pages | null>(null);
  const currentRef = useRef(0);
  const lastRef = useRef(0);
  const [inline, setInline] = useState<ReactNode>(null);

  const open = (title: string, editor: (host: EditorHost) => ReactNode) => {
    const token = ++lastRef.current;
    currentRef.current = token;
    const host: EditorHost = {
      isCurrent: () => currentRef.current === token,
      release: () => {
        if (currentRef.current === token) currentRef.current = 0;
      },
      close: () => {
        if (pagesRef.current) pagesRef.current.pop();
        else setInline(null);
      },
    };
    const content = <Fragment key={token}>{editor(host)}</Fragment>;
    if (pagesRef.current) {
      pagesRef.current.push(
        <SheetGlassPage title={title}>{content}</SheetGlassPage>,
      );
    } else {
      setInline(content);
    }
  };

  const inStack = useSheetGlassPageHeader({
    action: {
      label: action.label,
      icon: action.icon,
      testId: action.testId,
      onClick: () => open(...action.item()),
    },
  });

  return {
    inStack,
    inline,
    open,
    bridge: inStack ? <PagesHandle pagesRef={pagesRef} /> : null,
  };
}

export function EditorGlass({
  host,
  testId,
  mount,
  dirty,
  busy,
  canSave,
  onSave,
  saveTestId,
  backTestId,
  onDirtyChange,
  children,
}: {
  host: EditorHost;
  testId: string;
  mount: string;
  dirty: boolean;
  busy: boolean;
  canSave: boolean;
  onSave: () => void;
  saveTestId: string;
  backTestId: string;
  onDirtyChange: (dirty: boolean) => void;
  children: ReactNode;
}): JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const leaveRef = useRef<() => void>(() => {});

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const go = () => {
    host.release();
    onDirtyChange(false);
    leaveRef.current();
  };
  const discard = useDiscardConfirm(go);

  const requestLeave = (leave: () => void) => {
    leaveRef.current = leave;
    if (!dirty) {
      go();
      return;
    }
    discard.ask(
      rootRef.current
        ?.closest('[data-slot="dialog-content"], .e2-body')
        ?.querySelector<HTMLElement>(`[data-testid="${backTestId}"]`) ?? null,
    );
  };

  const inStack = useSheetGlassPageHeader({
    done: "Save",
    doneDisabled: !canSave,
    onDone: onSave,
    doneTestId: saveTestId,
    backTestId,
    onLeaveRequest: dirty || busy ? requestLeave : undefined,
  });

  return (
    <div
      ref={rootRef}
      className="e2-body"
      onFocus={discard.remember}
      data-testid={inStack ? undefined : testId}
    >
      <span hidden data-glass-mount={mount} />
      {inStack ? null : (
        <div className="e2-toolbar e2-back">
          <ButtonGlass
            type="button"
            data-testid={backTestId}
            onClick={() => requestLeave(host.close)}
          >
            Back
          </ButtonGlass>
          <ButtonGlass
            type="button"
            variant="primary"
            disabled={!canSave}
            onClick={onSave}
            data-testid={saveTestId}
          >
            Save
          </ButtonGlass>
        </div>
      )}
      {children}
      {discard.confirm}
    </div>
  );
}
