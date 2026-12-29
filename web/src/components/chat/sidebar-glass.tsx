"use client";

import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  CircleCheck,
  ClipboardCopy,
  CloudOff,
  Download,
  Ellipsis,
  ListFilter,
  LogIn,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  Search,
  Settings,
  SquarePen,
  Tag as TagIcon,
  Trash2,
  User,
  X,
} from "lucide-react";

import type { Sidebar } from "@/components/chat/sidebar";
import type { ChatListSidebarProps } from "@/components/chat/chat-list-area";
import { InstallAppRow } from "@/components/chat/install-app-row";
import { ButtonGlass } from "@/components/ui/button-glass";
import {
  ContextMenuGlass,
  ContextMenuGlassTrigger,
  MenuGlass,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassSeparator,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import {
  DialogGlass,
  DialogGlassContent,
  DialogGlassDescription,
  DialogGlassTitle,
} from "@/components/ui/dialog-glass";
import { FieldGlass } from "@/components/ui/field-glass";
import { IconButtonGlass } from "@/components/ui/icon-button-glass";
import { SkeletonGlass } from "@/components/ui/skeleton-glass";
import {
  getNewChatDraftPreview,
  subscribeNewChatDraft,
} from "@/lib/new-chat-draft-store";
import { useLayout } from "@/lib/use-layout";
import { useSwipeActionsGlass } from "@/lib/use-swipe-actions-glass";
import {
  isAnonymousAccount,
  type ConversationSummary,
  type ProjectSummary,
  type Tag,
} from "@/lib/types";

import "./chat-list-glass.css";

const RECENCY_LABELS = {
  pinned: "Pinned",
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 Days",
  month: "Previous 30 Days",
  older: "Older",
} as const;

type RecencyKey = keyof typeof RECENCY_LABELS;

const GROUP_ORDER: RecencyKey[] = [
  "pinned",
  "today",
  "yesterday",
  "week",
  "month",
  "older",
];

const RETENTION_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "Use default" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
];

function retentionKey(value: number | null | undefined): string {
  return value == null ? "default" : String(value);
}

type ListFilter =
  | { type: "all" }
  | { type: "arch" }
  | { type: "proj"; id: string }
  | { type: "tag"; id: string };

function dayNumber(ms: number): number {
  const d = new Date(ms);
  return Math.floor(
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000,
  );
}

function groupConversations(
  conversations: ConversationSummary[],
): Map<RecencyKey, ConversationSummary[]> {
  const groups = new Map<RecencyKey, ConversationSummary[]>();
  if (conversations.length === 0) return groups;
  const referenceMs = Math.max(
    ...conversations.map((c) => Date.parse(c.updatedAt)),
  );
  const referenceDay = dayNumber(referenceMs);
  const push = (key: RecencyKey, item: ConversationSummary) => {
    const existing = groups.get(key);
    if (existing) existing.push(item);
    else groups.set(key, [item]);
  };
  for (const conversation of conversations) {
    if (conversation.pinned) {
      push("pinned", conversation);
      continue;
    }
    const diff = referenceDay - dayNumber(Date.parse(conversation.updatedAt));
    if (diff <= 0) push("today", conversation);
    else if (diff === 1) push("yesterday", conversation);
    else if (diff <= 7) push("week", conversation);
    else if (diff <= 30) push("month", conversation);
    else push("older", conversation);
  }
  return groups;
}

function expiresHint(
  retentionDays: number | null | undefined,
  updatedAt: string,
): string | null {
  if (retentionDays == null) return null;
  const updatedMs = Date.parse(updatedAt);
  if (Number.isNaN(updatedMs)) return null;
  const expiresMs = updatedMs + retentionDays * 86_400_000;
  const dayDiff = Math.ceil((expiresMs - Date.now()) / 86_400_000);
  if (dayDiff <= 0) return "expires soon";
  if (dayDiff === 1) return "expires in ~1 day";
  return `expires in ~${dayDiff} days`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function shortWhen(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const now = Date.now();
  const day = 86_400_000;
  const date = new Date(at);
  if (now - at < day && date.getDate() === new Date(now).getDate()) {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }
  if (now - at < 7 * day) {
    return new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date);
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const index = text.toLowerCase().indexOf(q.toLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="g-hit">{text.slice(index, index + q.length)}</mark>
      {text.slice(index + q.length)}
    </>
  );
}

function isMacPlatform(): boolean {
  return (
    typeof navigator !== "undefined" &&
    (navigator.platform?.toLowerCase() ?? "").includes("mac")
  );
}

function summonPalette(): void {
  const isMac = isMacPlatform();
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "k",
      code: "KeyK",
      metaKey: isMac,
      ctrlKey: !isMac,
      bubbles: true,
    }),
  );
}

function useDraftPreview(): string | null {
  return useSyncExternalStore(
    subscribeNewChatDraft,
    getNewChatDraftPreview,
    () => null,
  );
}

// The draft preview changes on each keystroke and on send. Only these two read
// it, so those changes do not re-render the whole sidebar.
function DraftRow({
  active,
  onOpen,
  onDelete,
}: {
  active: boolean;
  onOpen: () => void;
  onDelete: (() => void) | undefined;
}) {
  const preview = useDraftPreview();
  if (!preview) return null;
  return (
    <div role="list" aria-label="Drafts">
      <div className="g-rowwrap" data-testid="sidebar-draft-row">
        <div className="g-rowacts">
          {onDelete ? (
            <button
              type="button"
              style={{ background: "#b8001b" }}
              aria-label="Delete draft"
              data-testid="sidebar-draft-delete"
              onClick={onDelete}
            >
              <Trash2 />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="g-row"
          data-testid="sidebar-draft-link"
          aria-current={active ? "page" : undefined}
          aria-label={`New chat, draft: ${preview}`}
          onClick={onOpen}
        >
          <span className="m">
            <span className="t-bd g-clip">New Chat</span>
            <span className="meta">
              <b className="g-drf">Draft</b>
              <span className="g-clip">{preview}</span>
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}

function EmptyChats({
  filter,
  considerDraft,
}: {
  filter: ListFilter["type"];
  considerDraft: boolean;
}) {
  const preview = useDraftPreview();
  if (considerDraft && preview) return null;
  return (
    <div className="g-empty" data-sidebar-empty-chats="">
      <MessageSquare aria-hidden className="size-6" />
      <p className="g-empty-title">
        {filter === "all"
          ? "No Chats Yet"
          : filter === "arch"
            ? "Nothing Archived"
            : "No Chats Here"}
      </p>
      <p>
        {filter === "all"
          ? "Your saved conversations will appear here."
          : filter === "arch"
            ? "Archived chats leave the list but stay searchable."
            : "Add a chat from its menu, or start a new one here."}
      </p>
    </div>
  );
}

function ListSkeleton({ phone }: { phone: boolean }) {
  return (
    <>
      <p className="sr-only" role="status">
        Loading chats
      </p>
      <div aria-hidden="true">
        <div className="g-gh">
          <SkeletonGlass width={64} height={10} announce={false} />
        </div>
        {[78, 62, 86, 54, 72, 66, 80, 48].map((width) => (
          <div className="g-skr" key={width}>
            <SkeletonGlass width={`${width}%`} announce={false} />
            {phone ? (
              <SkeletonGlass
                width="40%"
                height={10}
                announce={false}
                style={{ marginTop: 9 }}
              />
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}

function RowMenuItems({
  conversation,
  bulkEnabled,
  selectionMode,
  onRename,
  onTogglePin,
  onArchive,
  onCopy,
  onDownload,
  onDelete,
  onEnterSelection,
  onOrganize,
}: {
  conversation: ConversationSummary;
  bulkEnabled: boolean;
  selectionMode: boolean;
  onRename: () => void;
  onTogglePin: () => void;
  onArchive?: (archived: boolean) => void;
  onCopy: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onEnterSelection?: () => void;
  onOrganize: () => void;
}) {
  return (
    <>
      {!selectionMode && bulkEnabled && onEnterSelection ? (
        <MenuGlassItem
          data-testid="sidebar-select-from-row"
          icon={<CircleCheck className="size-4" />}
          onClick={onEnterSelection}
        >
          Select
        </MenuGlassItem>
      ) : null}
      <MenuGlassItem icon={<Pencil className="size-4" />} onClick={onRename}>
        Rename
      </MenuGlassItem>
      <MenuGlassItem
        icon={
          conversation.pinned ? (
            <PinOff className="size-4" />
          ) : (
            <Pin className="size-4" />
          )
        }
        onClick={onTogglePin}
      >
        {conversation.pinned ? "Unpin" : "Pin"}
      </MenuGlassItem>
      <MenuGlassItem
        data-testid="sidebar-conversation-organize"
        icon={<ListFilter className="size-4" />}
        onClick={onOrganize}
      >
        Organize…
      </MenuGlassItem>
      {onArchive ? (
        <MenuGlassItem
          data-testid="sidebar-conversation-archive"
          icon={
            conversation.archived ? (
              <ArchiveRestore className="size-4" />
            ) : (
              <Archive className="size-4" />
            )
          }
          onClick={() => onArchive(!conversation.archived)}
        >
          {conversation.archived ? "Unarchive" : "Archive"}
        </MenuGlassItem>
      ) : null}
      <MenuGlassItem
        icon={<ClipboardCopy className="size-4" />}
        onClick={onCopy}
      >
        Copy conversation
      </MenuGlassItem>
      <MenuGlassItem icon={<Download className="size-4" />} onClick={onDownload}>
        Download Markdown
      </MenuGlassItem>
      <MenuGlassSeparator />
      <MenuGlassItem
        destructive
        icon={<Trash2 className="size-4" />}
        onClick={onDelete}
      >
        Delete
      </MenuGlassItem>
    </>
  );
}

function ChatRow({
  conversation,
  phone,
  mouse,
  searching,
  searchQuery,
  active,
  selecting,
  selected,
  renaming,
  tabStop,
  draftPreview,
  tags,
  projects,
  bulkEnabled,
  onOpen,
  onToggleSelect,
  onRename,
  onCommitRename,
  onCancelRename,
  onTogglePin,
  onArchive,
  onCopy,
  onDownload,
  onDelete,
  onEnterSelection,
  onAssignProject,
  onAssignTags,
  onSetRetention,
  onFocusRow,
}: {
  conversation: ConversationSummary;
  phone: boolean;
  mouse: boolean;
  searching: boolean;
  searchQuery: string;
  active: boolean;
  selecting: boolean;
  selected: boolean;
  renaming: boolean;
  tabStop: boolean;
  draftPreview: string | null;
  tags: Tag[];
  projects: ProjectSummary[];
  bulkEnabled: boolean;
  onOpen: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onToggleSelect: () => void;
  onRename: () => void;
  onCommitRename: (title: string) => void;
  onCancelRename: () => void;
  onTogglePin: () => void;
  onArchive?: (archived: boolean) => void;
  onCopy: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onEnterSelection?: () => void;
  onAssignProject?: (projectId: string | null) => void;
  onAssignTags?: (tagIds: string[]) => void;
  onSetRetention: (days: number | null) => void;
  onFocusRow: () => void;
}) {
  const swipe = useSwipeActionsGlass({
    actionsWidth: 146,
    onFullSwipe: onDelete,
    disabled: selecting || renaming,
  });
  const [draft, setDraft] = useState(conversation.title);
  const [draftSource, setDraftSource] = useState(conversation.title);
  const [organizeOpen, setOrganizeOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const assignedTags = (conversation.tagIds ?? [])
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined);
  const hint = expiresHint(conversation.retentionDays, conversation.updatedAt);
  const rawSnippet = conversation.matchSnippet?.trim();
  const snippet =
    rawSnippet && rawSnippet !== conversation.title ? rawSnippet : undefined;

  if (renaming && draftSource !== `${conversation.id}:${conversation.title}`) {
    setDraftSource(`${conversation.id}:${conversation.title}`);
    setDraft(conversation.title);
  }

  const row = (
    <div
      className={`g-rowwrap${mouse && !phone ? " g-lr" : ""}${swipe.open ? " open" : ""}${renaming ? " g-rn" : ""}`}
      data-conversation-id={conversation.id}
    >
      {!selecting ? (
        <div
          className="g-rowacts"
          aria-hidden={!swipe.open}
          style={{
            visibility: swipe.offset < -1 || swipe.open ? "visible" : "hidden",
          }}
        >
          <button
            type="button"
            style={{ background: "#5b6170" }}
            aria-label={conversation.pinned ? "Unpin" : "Pin"}
            tabIndex={-1}
            onClick={() => {
              onTogglePin();
              swipe.close();
            }}
          >
            {conversation.pinned ? <PinOff /> : <Pin />}
          </button>
          <button
            type="button"
            style={{ background: "#b8001b" }}
            aria-label="Delete"
            tabIndex={-1}
            onClick={() => {
              onDelete();
              swipe.close();
            }}
          >
            <Trash2 />
          </button>
        </div>
      ) : null}
      <div
        {...swipe.handlers}
        style={{
          transform: `translate3d(${swipe.offset}px, 0, 0)`,
          touchAction: "pan-y",
        }}
      >
        {renaming ? (
          <input
            className="g-ren"
            value={draft}
            aria-label="Rename conversation"
            data-testid="sidebar-conversation-rename-input"
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => onCommitRename(draft)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onCommitRename(draft);
              }
              if (event.key === "Escape") {
                event.preventDefault();
                onCancelRename();
              }
            }}
          />
        ) : null}
        <button
          type="button"
          className="g-row"
          data-testid="sidebar-conversation-link"
          tabIndex={tabStop ? 0 : -1}
          aria-label={`${conversation.title}${conversation.pinned ? ", pinned" : ""}`}
          aria-current={active && !selecting ? "page" : undefined}
          role={selecting ? "checkbox" : undefined}
          aria-checked={selecting ? selected : undefined}
          onFocus={onFocusRow}
          onClick={(event) => {
            if (selecting) {
              onToggleSelect();
              return;
            }
            onOpen(event);
          }}
        >
          {selecting ? (
            <span
              className={selected ? "g-ck on" : "g-ck"}
              data-testid="sidebar-conversation-checkbox"
            >
              <Check aria-hidden className="size-4" />
            </span>
          ) : null}
          <span className="m">
            <span
              className="t-bd g-clip"
              data-testid="sidebar-conversation-title"
            >
              {searching
                ? highlightMatch(conversation.title, searchQuery)
                : conversation.title}
            </span>
            {phone || !mouse ? (
              <span className="meta">
                {draftPreview && !snippet ? (
                  <>
                    <b className="g-drf">Draft</b>
                    <span className="g-clip">{draftPreview}</span>
                  </>
                ) : (
                  <span className="g-clip">
                    {searching && snippet ? (
                      <>
                        {shortWhen(conversation.updatedAt)}
                        {" · "}
                        {highlightMatch(snippet, searchQuery)}
                      </>
                    ) : snippet ? (
                      highlightMatch(snippet, searchQuery)
                    ) : (
                      shortWhen(conversation.updatedAt)
                    )}
                    {hint && !snippet ? ` · ${hint}` : ""}
                  </span>
                )}
              </span>
            ) : null}
            {assignedTags.length > 0 ? (
              <span data-testid="sidebar-conversation-tags">
                {assignedTags.map((tag) => (
                  <span
                    key={tag.id}
                    data-testid="sidebar-conversation-tag-chip"
                  >
                    {tag.name}
                  </span>
                ))}
              </span>
            ) : null}
            {hint && mouse && !phone ? (
              <span
                className="sr-only"
                data-testid="sidebar-conversation-retention-hint"
              >
                {hint}
              </span>
            ) : null}
          </span>
          {mouse && !phone && !selecting ? (
            <span className="g-aux">
              {draftPreview ? <b className="g-drf">Draft</b> : null}
              {hint && !draftPreview ? (
                <span title={hint}>
                  <span className="sr-only">{hint}</span>
                </span>
              ) : null}
              <span className="g-when">{shortWhen(conversation.updatedAt)}</span>
            </span>
          ) : null}
        </button>
      </div>
      {!selecting ? (
        <MenuGlass>
          <MenuGlassTrigger
            ref={menuTriggerRef}
            className="g-rm"
            aria-label="Conversation actions"
            tabIndex={-1}
          >
            <Ellipsis aria-hidden className="size-4" />
          </MenuGlassTrigger>
          <MenuGlassContent>
            <RowMenuItems
              conversation={conversation}
              bulkEnabled={bulkEnabled}
              selectionMode={selecting}
              onRename={onRename}
              onTogglePin={onTogglePin}
              onArchive={onArchive}
              onCopy={onCopy}
              onDownload={onDownload}
              onDelete={onDelete}
              onEnterSelection={onEnterSelection}
              onOrganize={() => setOrganizeOpen(true)}
            />
          </MenuGlassContent>
        </MenuGlass>
      ) : null}
    </div>
  );

  if (selecting) return row;

  return (
    <ContextMenuGlass>
      <ContextMenuGlassTrigger render={row} />
      <MenuGlassContent>
        <RowMenuItems
          conversation={conversation}
          bulkEnabled={bulkEnabled}
          selectionMode={selecting}
          onRename={onRename}
          onTogglePin={onTogglePin}
          onArchive={onArchive}
          onCopy={onCopy}
          onDownload={onDownload}
          onDelete={onDelete}
          onEnterSelection={onEnterSelection}
          onOrganize={() => setOrganizeOpen(true)}
        />
      </MenuGlassContent>
      <OrganizeDialog
        open={organizeOpen}
        conversation={conversation}
        projects={projects}
        tags={tags}
        onOpenChange={setOrganizeOpen}
        onAssignProject={onAssignProject}
        onAssignTags={onAssignTags}
        onSetRetention={onSetRetention}
      />
    </ContextMenuGlass>
  );
}

function OrganizeDialog({
  open,
  conversation,
  projects,
  tags,
  onOpenChange,
  onAssignProject,
  onAssignTags,
  onSetRetention,
}: {
  open: boolean;
  conversation: ConversationSummary;
  projects: ProjectSummary[];
  tags: Tag[];
  onOpenChange: (open: boolean) => void;
  onAssignProject?: (projectId: string | null) => void;
  onAssignTags?: (tagIds: string[]) => void;
  onSetRetention: (days: number | null) => void;
}) {
  const assigned = new Set(conversation.tagIds ?? []);
  return (
    <DialogGlass open={open} onOpenChange={onOpenChange}>
      <DialogGlassContent>
        <DialogGlassTitle>Organize conversation</DialogGlassTitle>
        <DialogGlassDescription>{conversation.title}</DialogGlassDescription>
        <div className="g-org">
          <section className="g-org-sec">
            <h3>Retention</h3>
            <div
              role="radiogroup"
              aria-label="Retention"
              className="g-org-grp"
              data-testid="sidebar-conversation-retention"
            >
              {RETENTION_OPTIONS.map((option) => {
                const selected =
                  retentionKey(conversation.retentionDays) ===
                  retentionKey(option.value);
                return (
                  <button
                    key={retentionKey(option.value)}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className="g-org-opt"
                    onClick={() => onSetRetention(option.value)}
                  >
                    <span>{option.label}</span>
                    {selected ? <Check aria-hidden className="size-4" /> : null}
                  </button>
                );
              })}
            </div>
          </section>
          {onAssignProject ? (
            <section className="g-org-sec">
              <h3>Assign to project</h3>
              <div
                role="radiogroup"
                aria-label="Assign to project"
                className="g-org-grp"
                data-testid="sidebar-conversation-assign-project"
              >
                {[{ id: "none", name: "No project" }, ...projects].map(
                  (project) => {
                    const value = project.id === "none" ? null : project.id;
                    const selected =
                      (conversation.projectId ?? null) === value;
                    return (
                      <button
                        key={project.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className="g-org-opt"
                        onClick={() => onAssignProject(value)}
                      >
                        <span>{project.name}</span>
                        {selected ? (
                          <Check aria-hidden className="size-4" />
                        ) : null}
                      </button>
                    );
                  },
                )}
              </div>
            </section>
          ) : null}
          {onAssignTags && tags.length > 0 ? (
            <section className="g-org-sec">
              <h3>Assign tags</h3>
              <div
                className="g-org-grp"
                data-testid="sidebar-conversation-assign-tags"
              >
                {tags.map((tag) => {
                  const isAssigned = assigned.has(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      role="checkbox"
                      aria-checked={isAssigned}
                      className="g-org-opt"
                      data-testid="sidebar-conversation-tag-option"
                      onClick={() => {
                        const next = isAssigned
                          ? (conversation.tagIds ?? []).filter(
                              (id) => id !== tag.id,
                            )
                          : [...(conversation.tagIds ?? []), tag.id];
                        onAssignTags(next);
                      }}
                    >
                      <span>{tag.name}</span>
                      {isAssigned ? (
                        <Check aria-hidden className="size-4" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      </DialogGlassContent>
    </DialogGlass>
  );
}

export function SidebarGlass({
  current: _Current,
  listLoading = false,
  listFailed = false,
  onRetryList,
  conversations,
  activeId,
  account,
  search,
  searchResults,
  searchPending = false,
  onSearchChange,
  onOpenAdvancedSearch,
  onSelect,
  onNewChat,
  showNewChatDraft = false,
  newChatDraftActive = false,
  onOpenNewChatDraft,
  onDeleteNewChatDraft,
  onRenameConversation,
  onDeleteConversation,
  onTogglePinConversation,
  onSetConversationRetention,
  onCopyConversation,
  onDownloadConversation,
  onOpenSettings,
  projects = [],
  onAssignConversationToProject,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onManageProjects,
  tags = [],
  activeTagId = null,
  onSetTagFilter,
  onCreateTag,
  onRenameTag,
  onDeleteTag,
  onAssignConversationTags,
  onArchiveConversation,
  onBulkArchive,
  onBulkDelete,
  onBulkAddTag,
  onBulkRemoveTag,
  onSignIn,
  onSignOut,
  onCollapse,
  className,
}: ChatListSidebarProps & {
  current: typeof Sidebar;
}) {
  void _Current;
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const mouse = layout.input === "mouse";
  const anonymous = isAnonymousAccount(account);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(activeId);
  const [localFilter, setLocalFilter] = useState<ListFilter>({ type: "all" });
  const filter: ListFilter = useMemo(
    () =>
      activeTagId ? { type: "tag", id: activeTagId } : localFilter,
    [activeTagId, localFilter],
  );
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [pendingDelete, setPendingDelete] =
    useState<ConversationSummary | null>(null);
  const [pendingBulkDelete, setPendingBulkDelete] = useState<string[] | null>(
    null,
  );
  const [projectDialog, setProjectDialog] = useState<
    { mode: "create" } | { mode: "rename"; id: string; name: string } | null
  >(null);
  const [projectDraft, setProjectDraft] = useState("");
  const [pendingProjectDelete, setPendingProjectDelete] =
    useState<ProjectSummary | null>(null);
  const [tagDialog, setTagDialog] = useState<
    { mode: "create" } | { mode: "rename"; id: string; name: string } | null
  >(null);
  const [tagDraft, setTagDraft] = useState("");
  const [pendingTagDelete, setPendingTagDelete] = useState<Tag | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const trimmedSearch = search.trim();
  const searching = trimmedSearch.length > 0;
  const remote =
    searching && searchResults !== undefined && searchResults !== null
      ? searchResults
      : null;

  const visible = useMemo(() => {
    const source = remote ?? conversations;
    if (searching && !remote) {
      const q = trimmedSearch.toLowerCase();
      return source.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.matchSnippet ?? "").toLowerCase().includes(q),
      );
    }
    if (searching) return source;
    switch (filter.type) {
      case "all":
        return source.filter((c) => c.archived !== true);
      case "arch":
        return source.filter((c) => c.archived === true);
      case "proj":
        return source.filter(
          (c) => c.archived !== true && c.projectId === filter.id,
        );
      case "tag":
        return source.filter(
          (c) =>
            c.archived !== true && (c.tagIds ?? []).includes(filter.id),
        );
      default: {
        const exhaustive: never = filter;
        return exhaustive;
      }
    }
  }, [conversations, filter, remote, searching, trimmedSearch]);

  const archived = conversations.filter((c) => c.archived === true);
  const groups = searching ? null : groupConversations(visible);
  const rowIds = visible.map((c) => c.id);
  const tabStopId =
    (focusedId && rowIds.includes(focusedId) ? focusedId : null) ??
    (activeId && rowIds.includes(activeId) ? activeId : null) ??
    rowIds[0] ??
    null;

  const filterName = (() => {
    switch (filter.type) {
      case "all":
        return null;
      case "arch":
        return "Archive";
      case "proj":
        return projects.find((project) => project.id === filter.id)?.name ?? "Project";
      case "tag":
        return tags.find((tag) => tag.id === filter.id)?.name ?? "Tag";
      default: {
        const exhaustive: never = filter;
        return exhaustive;
      }
    }
  })();

  const applyFilter = (next: ListFilter) => {
    setLocalFilter(next);
    if (next.type === "tag") onSetTagFilter?.(next.id);
    else onSetTagFilter?.(null);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedList = [...selectedIds];
  const bulkEnabled = Boolean(onBulkArchive || onBulkDelete || onBulkAddTag);

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const rows = [
      ...(listRef.current?.querySelectorAll<HTMLButtonElement>(
        '[data-testid="sidebar-conversation-link"]',
      ) ?? []),
    ];
    const index = rows.findIndex((row) => row === event.target);
    if (index < 0) return;
    const move = (next: number) => {
      const row = rows[Math.max(0, Math.min(rows.length - 1, next))];
      row?.focus();
      row?.scrollIntoView({ block: "nearest" });
    };
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(index + 1);
        return;
      case "ArrowUp":
        event.preventDefault();
        move(index - 1);
        return;
      case "Home":
        event.preventDefault();
        move(0);
        return;
      case "End":
        event.preventDefault();
        move(rows.length - 1);
        return;
      case "F2": {
        event.preventDefault();
        const id = rows[index]
          ?.closest("[data-conversation-id]")
          ?.getAttribute("data-conversation-id");
        if (id) setRenamingId(id);
        return;
      }
      case "ArrowRight": {
        event.preventDefault();
        rows[index]
          ?.closest(".g-rowwrap")
          ?.querySelector<HTMLButtonElement>(".g-rm")
          ?.click();
        return;
      }
      default:
        return;
    }
  };

  const renderRows = (items: ConversationSummary[]) =>
    items.map((conversation) => (
      <ChatRow
        key={conversation.id}
        conversation={conversation}
        phone={phone}
        mouse={mouse}
        searching={searching}
        searchQuery={trimmedSearch}
        active={conversation.id === activeId}
        selecting={selecting}
        selected={selectedIds.has(conversation.id)}
        renaming={renamingId === conversation.id}
        tabStop={conversation.id === tabStopId}
        draftPreview={null}
        tags={tags}
        projects={projects}
        bulkEnabled={bulkEnabled}
        onOpen={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey) {
            setSelecting(true);
            toggleSelect(conversation.id);
            return;
          }
          onSelect(conversation.id);
        }}
        onToggleSelect={() => toggleSelect(conversation.id)}
        onRename={() => setRenamingId(conversation.id)}
        onCommitRename={(title) => {
          const next = title.trim();
          if (next && next !== conversation.title) {
            onRenameConversation(conversation.id, next);
          }
          setRenamingId(null);
        }}
        onCancelRename={() => setRenamingId(null)}
        onTogglePin={() => onTogglePinConversation(conversation.id)}
        onArchive={
          onArchiveConversation
            ? (archivedFlag) =>
                onArchiveConversation(conversation.id, archivedFlag)
            : undefined
        }
        onCopy={() => onCopyConversation(conversation.id)}
        onDownload={() => onDownloadConversation(conversation.id)}
        onDelete={() => setPendingDelete(conversation)}
        onEnterSelection={
          bulkEnabled
            ? () => {
                setSelecting(true);
                setSelectedIds(new Set([conversation.id]));
              }
            : undefined
        }
        onAssignProject={
          onAssignConversationToProject
            ? (projectId) =>
                onAssignConversationToProject(conversation.id, projectId)
            : undefined
        }
        onAssignTags={
          onAssignConversationTags
            ? (tagIds) => onAssignConversationTags(conversation.id, tagIds)
            : undefined
        }
        onSetRetention={(days) =>
          onSetConversationRetention(conversation.id, days)
        }
        onFocusRow={() => setFocusedId(conversation.id)}
      />
    ));

  const headingLevel = phone ? "h2" : "h3";
  const Heading = headingLevel;

  return (
    <nav
      aria-label="Conversation history"
      className={[
        "g-list",
        phone ? "g-list-phone" : "",
        mouse ? "" : "g-list-touch",
        selecting ? "g-selecting selecting" : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span hidden data-glass-mount="sidebar-glass" />
      <div className="g-list-top">
        {selecting ? (
          <>
            <b className="g-list-select-title">
              {selectedIds.size ? `${selectedIds.size} Selected` : "Select Chats"}
            </b>
            <span style={{ flex: 1 }} />
            <ButtonGlass
              size="sm"
              data-testid="sidebar-bulk-cancel"
              onClick={() => {
                setSelecting(false);
                setSelectedIds(new Set());
              }}
            >
              Done
            </ButtonGlass>
          </>
        ) : (
          <>
            {phone ? null : onCollapse ? (
              <IconButtonGlass
                label="Collapse sidebar"
                data-sidebar-collapse=""
                onClick={onCollapse}
              >
                <PanelLeft aria-hidden className="size-5" />
              </IconButtonGlass>
            ) : (
              <span />
            )}
            <span style={{ flex: 1 }} />
            <MenuGlass>
              <MenuGlassTrigger
                className="g-ibtn"
                aria-label="Filter chats"
              >
                <ListFilter aria-hidden className="size-5" />
              </MenuGlassTrigger>
              <MenuGlassContent>
                <MenuGlassItem onClick={() => applyFilter({ type: "all" })}>
                  All Chats
                </MenuGlassItem>
                <MenuGlassItem onClick={() => applyFilter({ type: "arch" })}>
                  Archive
                </MenuGlassItem>
                {projects.map((project) => (
                  <MenuGlassItem
                    key={project.id}
                    data-testid="sidebar-project"
                    onClick={() => applyFilter({ type: "proj", id: project.id })}
                  >
                    <span data-testid="sidebar-project-name">{project.name}</span>
                  </MenuGlassItem>
                ))}
                {tags.map((tag) => (
                  <MenuGlassItem
                    key={tag.id}
                    data-testid="sidebar-tag"
                    onClick={() => applyFilter({ type: "tag", id: tag.id })}
                  >
                    <span data-testid="sidebar-tag-filter">{tag.name}</span>
                  </MenuGlassItem>
                ))}
              </MenuGlassContent>
            </MenuGlass>
            <MenuGlass>
              <MenuGlassTrigger className="g-ibtn" aria-label="More">
                <MoreHorizontal aria-hidden className="size-5" />
              </MenuGlassTrigger>
              <MenuGlassContent>
                {onOpenAdvancedSearch ? (
                  <MenuGlassItem
                    data-testid={
                      phone
                        ? "sidebar-advanced-search-mobile"
                        : "sidebar-advanced-search"
                    }
                    onClick={onOpenAdvancedSearch}
                  >
                    Advanced search
                  </MenuGlassItem>
                ) : null}
                {bulkEnabled && !searching ? (
                  <MenuGlassItem
                    data-testid={
                      phone ? "sidebar-select-mobile" : "sidebar-select-toggle"
                    }
                    icon={<CircleCheck className="size-4" />}
                    onClick={() => setSelecting(true)}
                  >
                    Select
                  </MenuGlassItem>
                ) : null}
                <MenuGlassItem
                  data-testid="sidebar-collections-toggle"
                  onClick={() => setCollectionsOpen((value) => !value)}
                >
                  Collections
                </MenuGlassItem>
                {onCreateProject ? (
                  <MenuGlassItem
                    data-testid="sidebar-new-project"
                    onClick={() => {
                      setProjectDraft("");
                      setProjectDialog({ mode: "create" });
                    }}
                  >
                    New project
                  </MenuGlassItem>
                ) : null}
                {onCreateTag ? (
                  <MenuGlassItem
                    data-testid="sidebar-new-tag"
                    onClick={() => {
                      setTagDraft("");
                      setTagDialog({ mode: "create" });
                    }}
                  >
                    New tag
                  </MenuGlassItem>
                ) : null}
                {onManageProjects ? (
                  <MenuGlassItem onClick={onManageProjects}>
                    Manage projects
                  </MenuGlassItem>
                ) : null}
                <MenuGlassItem onClick={onOpenSettings}>Settings</MenuGlassItem>
              </MenuGlassContent>
            </MenuGlass>
            {phone ? (
              <MenuGlass>
                <MenuGlassTrigger
                  className="g-ibtn g-acct-phone"
                  aria-label={`${account.name}, ${account.planLabel}, Account menu`}
                >
                  {anonymous ? (
                    <User aria-hidden className="size-5" />
                  ) : (
                    <span className="g-ava">{initials(account.name)}</span>
                  )}
                </MenuGlassTrigger>
                <MenuGlassContent>
                  {anonymous ? (
                    <MenuGlassItem
                      icon={<LogIn className="size-4" />}
                      onClick={onSignIn}
                    >
                      Sign in
                    </MenuGlassItem>
                  ) : null}
                  <MenuGlassItem
                    icon={<Settings className="size-4" />}
                    onClick={onOpenSettings}
                  >
                    Settings
                  </MenuGlassItem>
                  {!anonymous ? (
                    <>
                      <MenuGlassSeparator />
                      <MenuGlassItem
                        icon={<LogOut className="size-4" />}
                        onClick={onSignOut}
                      >
                        Sign out
                      </MenuGlassItem>
                    </>
                  ) : null}
                </MenuGlassContent>
              </MenuGlass>
            ) : null}
            {!phone ? (
              <IconButtonGlass
                label="New chat"
                data-testid="sidebar-new-chat"
                onClick={onNewChat}
              >
                <SquarePen aria-hidden className="size-5" />
              </IconButtonGlass>
            ) : null}
          </>
        )}
      </div>

      {!phone && !selecting ? (
        <div className="g-list-search-wrap">
          <button
            type="button"
            className="g-lsearch"
            onClick={summonPalette}
          >
            <Search aria-hidden className="size-4" />
            <span>Search</span>
            {mouse ? (
              <kbd className="g-lcaps" aria-hidden="true">
                {isMacPlatform() ? "⌘K" : "Ctrl+K"}
              </kbd>
            ) : null}
          </button>
          {filter.type !== "all" ? (
            <div className="g-lfil">
              <b>{filterName}</b>
              {filter.type === "proj" && onManageProjects ? (
                <IconButtonGlass
                  label="Project defaults"
                  onClick={onManageProjects}
                >
                  <ListFilter aria-hidden className="size-4" />
                </IconButtonGlass>
              ) : null}
              <IconButtonGlass
                label="Show all chats"
                onClick={() => applyFilter({ type: "all" })}
              >
                <X aria-hidden className="size-4" />
              </IconButtonGlass>
            </div>
          ) : null}
        </div>
      ) : null}

      {phone && searching ? (
        <div className="g-toks">
          <button
            type="button"
            className="g-tok"
            onClick={() => onOpenAdvancedSearch?.()}
          >
            Filters
          </button>
        </div>
      ) : null}

      {collectionsOpen ? (
        <div className="g-collections" data-testid="sidebar-collections">
          {filter.type === "tag" ? (
            <button
              type="button"
              data-testid="sidebar-collections-clear-filter"
              onClick={() => applyFilter({ type: "all" })}
            >
              Clear filter
            </button>
          ) : null}
          {filter.type === "tag" ? (
            <span data-testid="sidebar-collections-active-filter">
              {filterName}
            </span>
          ) : null}
          <div data-testid="sidebar-projects">
            {projects.map((project) => (
              <div key={project.id} data-testid="sidebar-project">
                <button
                  type="button"
                  data-testid="sidebar-project-name"
                  onClick={() => applyFilter({ type: "proj", id: project.id })}
                >
                  {project.name}
                </button>
                {onRenameProject ? (
                  <button
                    type="button"
                    onClick={() => {
                      setProjectDraft(project.name);
                      setProjectDialog({
                        mode: "rename",
                        id: project.id,
                        name: project.name,
                      });
                    }}
                  >
                    Rename
                  </button>
                ) : null}
                {onDeleteProject ? (
                  <button
                    type="button"
                    onClick={() => setPendingProjectDelete(project)}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <div data-testid="sidebar-tags">
            {tags.map((tag) => (
              <div key={tag.id} data-testid="sidebar-tag">
                <button
                  type="button"
                  data-testid="sidebar-tag-filter"
                  onClick={() => applyFilter({ type: "tag", id: tag.id })}
                >
                  <span data-testid="sidebar-tag-name">{tag.name}</span>
                </button>
                {onRenameTag ? (
                  <button
                    type="button"
                    data-testid="sidebar-tag-rename"
                    onClick={() => {
                      setTagDraft(tag.name);
                      setTagDialog({
                        mode: "rename",
                        id: tag.id,
                        name: tag.name,
                      });
                    }}
                  >
                    Rename
                  </button>
                ) : null}
                {onDeleteTag ? (
                  <button
                    type="button"
                    data-testid="sidebar-tag-delete"
                    onClick={() => setPendingTagDelete(tag)}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div
        className="g-list-scroll"
        ref={listRef}
        onKeyDown={onListKeyDown}
        aria-busy={listLoading || (searching && searchPending) || undefined}
      >
        <div className="g-list-body">
          {listLoading ? (
            <ListSkeleton phone={phone} />
          ) : listFailed ? (
            <div className="g-empty g-list-fail" role="alert">
              <CloudOff aria-hidden className="size-6" />
              <p className="g-empty-title">Couldn&apos;t Load Your Chats</p>
              <p>Check your connection, then try again.</p>
              <ButtonGlass
                type="button"
                variant="primary"
                onClick={() => onRetryList?.()}
              >
                Try Again
              </ButtonGlass>
            </div>
          ) : searching ? (
            visible.length === 0 ? (
              <div className="g-empty">
                <Search aria-hidden className="size-6" />
                <h2>No Matches</h2>
                <p>Try a different term or loosen the filters.</p>
              </div>
            ) : (
              <>
                {phone ? (
                  <div className="g-gh">
                    {visible.length} {visible.length === 1 ? "Chat" : "Chats"}
                  </div>
                ) : null}
                <div role="list" aria-label="Search results">
                  {renderRows(visible)}
                </div>
              </>
            )
          ) : (
            <>
              {showNewChatDraft ? (
                <DraftRow
                  active={newChatDraftActive}
                  onOpen={() => (onOpenNewChatDraft ?? onNewChat)()}
                  onDelete={onDeleteNewChatDraft}
                />
              ) : null}
              {visible.length === 0 ? (
                <EmptyChats
                  filter={filter.type}
                  considerDraft={showNewChatDraft}
                />
              ) : (
                GROUP_ORDER.map((key) => {
                  const items = groups?.get(key);
                  if (!items || items.length === 0) return null;
                  return (
                    <div key={key}>
                      <Heading className="g-gh">{RECENCY_LABELS[key]}</Heading>
                      <div role="list" aria-label={RECENCY_LABELS[key]}>
                        {renderRows(items)}
                      </div>
                    </div>
                  );
                })
              )}
              {filter.type === "all" && archived.length > 0 && !searching ? (
                <div data-testid="sidebar-archived">
                  <button
                    type="button"
                    data-testid="sidebar-archived-toggle"
                    aria-expanded={archivedOpen}
                    onClick={() => setArchivedOpen((value) => !value)}
                  >
                    Archived {archived.length}
                  </button>
                  {archivedOpen ? (
                    <div role="list" aria-label="Archived conversations">
                      {renderRows(archived)}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {phone ? (
        <div className="g-phone-dock">
          <label className="g-lsearch g-phone-search">
            <Search aria-hidden className="size-5" />
            <span className="sr-only">Search chats</span>
            <input
              ref={searchRef}
              type="search"
              value={search}
              aria-label="Search conversations"
              placeholder="Search"
              autoComplete="off"
              onChange={(event) => onSearchChange(event.target.value)}
            />
            {search.length > 0 ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange("")}
              >
                <X aria-hidden className="size-4" />
              </button>
            ) : null}
          </label>
          <IconButtonGlass
            label="New chat"
            data-testid="sidebar-new-chat"
            onClick={onNewChat}
          >
            <SquarePen aria-hidden className="size-5" />
          </IconButtonGlass>
        </div>
      ) : (
        <div className="g-list-foot">
          {selecting ? (
            <div className="g-selw" data-testid="sidebar-bulk-bar">
              <span className="sr-only" data-testid="sidebar-bulk-count">
                {selectedIds.size} selected
              </span>
              {onBulkArchive ? (
                <button
                  type="button"
                  aria-label="Archive selected"
                  data-testid={
                    filter.type === "arch"
                      ? "sidebar-bulk-unarchive"
                      : "sidebar-bulk-archive"
                  }
                  disabled={selectedList.length === 0}
                  onClick={() =>
                    onBulkArchive(selectedList, filter.type !== "arch")
                  }
                >
                  <Archive aria-hidden className="size-5" />
                  {filter.type === "arch" ? "Unarchive" : "Archive"}
                </button>
              ) : null}
              {onBulkAddTag && tags[0] ? (
                <MenuGlass>
                  <MenuGlassTrigger
                    data-testid="sidebar-bulk-tag"
                    disabled={selectedList.length === 0}
                  >
                    <TagIcon aria-hidden className="size-5" />
                    Tag
                  </MenuGlassTrigger>
                  <MenuGlassContent>
                    {tags.map((tag) => (
                      <MenuGlassItem
                        key={tag.id}
                        data-testid="sidebar-bulk-add-tag"
                        onClick={() => onBulkAddTag(selectedList, tag.id)}
                      >
                        {tag.name}
                      </MenuGlassItem>
                    ))}
                    {onBulkRemoveTag
                      ? tags.map((tag) => (
                          <MenuGlassItem
                            key={`rm-${tag.id}`}
                            data-testid="sidebar-bulk-remove-tag"
                            onClick={() =>
                              onBulkRemoveTag(selectedList, tag.id)
                            }
                          >
                            Remove {tag.name}
                          </MenuGlassItem>
                        ))
                      : null}
                  </MenuGlassContent>
                </MenuGlass>
              ) : null}
              {onBulkDelete ? (
                <button
                  type="button"
                  className="red"
                  aria-label="Delete selected"
                  data-testid="sidebar-bulk-delete"
                  disabled={selectedList.length === 0}
                  onClick={() => setPendingBulkDelete(selectedList)}
                >
                  <Trash2 aria-hidden className="size-5" />
                  Delete
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <InstallAppRow label="Install App" />
              <MenuGlass>
                <MenuGlassTrigger
                  className="g-acct"
                  data-sidebar-account=""
                  aria-label={`${account.name}, ${account.planLabel}, Account menu`}
                >
                  <span className="g-ava">{initials(account.name)}</span>
                  <span className="m">
                    <span className="g-clip">{account.name}</span>
                    <span className="g-clip" style={{ color: "var(--label2)" }}>
                      {account.planLabel}
                    </span>
                  </span>
                </MenuGlassTrigger>
                <MenuGlassContent>
                  {anonymous ? (
                    <MenuGlassItem
                      icon={<LogIn className="size-4" />}
                      onClick={onSignIn}
                    >
                      Sign in
                    </MenuGlassItem>
                  ) : null}
                  <MenuGlassItem
                    icon={<Settings className="size-4" />}
                    onClick={onOpenSettings}
                  >
                    Settings
                  </MenuGlassItem>
                  {!anonymous ? (
                    <>
                      <MenuGlassSeparator />
                      <MenuGlassItem
                        icon={<LogOut className="size-4" />}
                        onClick={onSignOut}
                      >
                        Sign out
                      </MenuGlassItem>
                    </>
                  ) : null}
                </MenuGlassContent>
              </MenuGlass>
              {anonymous ? (
                <IconButtonGlass label="Settings" onClick={onOpenSettings}>
                  <Settings aria-hidden className="size-5" />
                </IconButtonGlass>
              ) : null}
            </>
          )}
        </div>
      )}

      {phone && selecting ? (
        <div className="g-selw" data-testid="sidebar-bulk-bar">
          <span className="sr-only" data-testid="sidebar-bulk-count">
            {selectedIds.size} selected
          </span>
          {onBulkArchive ? (
            <button
              type="button"
              data-testid="sidebar-bulk-archive"
              disabled={selectedList.length === 0}
              onClick={() => onBulkArchive(selectedList, true)}
            >
              Archive
            </button>
          ) : null}
          {onBulkDelete ? (
            <button
              type="button"
              className="red"
              data-testid="sidebar-bulk-delete"
              disabled={selectedList.length === 0}
              onClick={() => setPendingBulkDelete(selectedList)}
            >
              Delete
            </button>
          ) : null}
        </div>
      ) : null}

      <DialogGlass
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <DialogGlassContent>
          <DialogGlassTitle>Delete conversation?</DialogGlassTitle>
          <DialogGlassDescription>
            {pendingDelete
              ? `This will delete "${pendingDelete.title}" permanently. This can't be undone.`
              : null}
          </DialogGlassDescription>
          <div className="g-dlg-actions">
            <ButtonGlass onClick={() => setPendingDelete(null)}>
              Cancel
            </ButtonGlass>
            <ButtonGlass
              variant="destructive"
              onClick={() => {
                if (pendingDelete) onDeleteConversation(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete
            </ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>

      <DialogGlass
        open={pendingBulkDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingBulkDelete(null);
        }}
      >
        <DialogGlassContent>
          <DialogGlassTitle>Delete conversations?</DialogGlassTitle>
          <div className="g-dlg-actions">
            <ButtonGlass
              data-testid="sidebar-bulk-delete-cancel"
              onClick={() => setPendingBulkDelete(null)}
            >
              Cancel
            </ButtonGlass>
            <ButtonGlass
              variant="destructive"
              data-testid="sidebar-bulk-delete-confirm"
              onClick={() => {
                if (pendingBulkDelete && onBulkDelete) {
                  void onBulkDelete(pendingBulkDelete);
                }
                setPendingBulkDelete(null);
                setSelecting(false);
                setSelectedIds(new Set());
              }}
            >
              Delete
            </ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>

      <DialogGlass
        open={projectDialog !== null}
        onOpenChange={(open) => {
          if (!open) setProjectDialog(null);
        }}
      >
        <DialogGlassContent>
          <DialogGlassTitle>
            {projectDialog?.mode === "rename" ? "Rename project" : "New project"}
          </DialogGlassTitle>
          <FieldGlass
            data-testid="sidebar-project-name-input"
            aria-label="Project name"
            value={projectDraft}
            onChange={(event) => setProjectDraft(event.target.value)}
          />
          <div className="g-dlg-actions">
            <ButtonGlass onClick={() => setProjectDialog(null)}>
              Cancel
            </ButtonGlass>
            <ButtonGlass
              data-testid="sidebar-project-save"
              onClick={() => {
                const name = projectDraft.trim();
                if (!name || !projectDialog) return;
                if (projectDialog.mode === "create") onCreateProject?.(name);
                else onRenameProject?.(projectDialog.id, name);
                setProjectDialog(null);
              }}
            >
              Save
            </ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>

      <DialogGlass
        open={pendingProjectDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingProjectDelete(null);
        }}
      >
        <DialogGlassContent>
          <DialogGlassTitle>Delete project?</DialogGlassTitle>
          <div className="g-dlg-actions">
            <ButtonGlass onClick={() => setPendingProjectDelete(null)}>
              Cancel
            </ButtonGlass>
            <ButtonGlass
              variant="destructive"
              data-testid="sidebar-project-delete-confirm"
              onClick={() => {
                if (pendingProjectDelete) {
                  onDeleteProject?.(pendingProjectDelete.id);
                }
                setPendingProjectDelete(null);
              }}
            >
              Delete
            </ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>

      <DialogGlass
        open={tagDialog !== null}
        onOpenChange={(open) => {
          if (!open) setTagDialog(null);
        }}
      >
        <DialogGlassContent>
          <DialogGlassTitle>
            {tagDialog?.mode === "rename" ? "Rename tag" : "New tag"}
          </DialogGlassTitle>
          <FieldGlass
            data-testid="sidebar-tag-name-input"
            aria-label="Tag name"
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
          />
          <div className="g-dlg-actions">
            <ButtonGlass onClick={() => setTagDialog(null)}>Cancel</ButtonGlass>
            <ButtonGlass
              data-testid="sidebar-tag-save"
              onClick={() => {
                const name = tagDraft.trim();
                if (!name || !tagDialog) return;
                if (tagDialog.mode === "create") onCreateTag?.(name);
                else onRenameTag?.(tagDialog.id, name);
                setTagDialog(null);
              }}
            >
              Save
            </ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>

      <DialogGlass
        open={pendingTagDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingTagDelete(null);
        }}
      >
        <DialogGlassContent>
          <DialogGlassTitle>Delete tag?</DialogGlassTitle>
          <div className="g-dlg-actions">
            <ButtonGlass onClick={() => setPendingTagDelete(null)}>
              Cancel
            </ButtonGlass>
            <ButtonGlass
              variant="destructive"
              data-testid="sidebar-tag-delete-confirm"
              onClick={() => {
                if (pendingTagDelete) onDeleteTag?.(pendingTagDelete.id);
                setPendingTagDelete(null);
              }}
            >
              Delete
            </ButtonGlass>
          </div>
        </DialogGlassContent>
      </DialogGlass>
    </nav>
  );
}
