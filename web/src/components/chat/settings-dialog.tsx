"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import {
  Activity,
  Brain,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  Gauge,
  Key,
  Keyboard,
  LogOut,
  Database as ModelsIcon,
  Receipt,
  SlidersHorizontal,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ByokForm } from "@/components/chat/byok-form";
import { TierPicker } from "@/components/chat/tier-picker";
import { ThemeToggle } from "@/components/chat/theme-toggle";
import {
  getUsagePresentation,
  UsageMeter,
} from "@/components/chat/usage-meter";
import { SpendAnalyticsPanel } from "@/components/chat/spend-analytics-panel";
import { MemoryBody } from "@/components/chat/memory-dialog";
import { TemplateLibraryBody } from "@/components/chat/template-library-dialog";
import { ActivityBody } from "@/components/chat/activity-dialog";
import { ModelDirectoryBody } from "@/components/chat/model-directory-dialog";
import {
  ShortcutsBody,
  type ShortcutsBodyProps,
} from "@/components/chat/shortcuts-dialog";
import { PRODUCT_NAME } from "@/lib/brand";
import { MODEL_TIERS } from "@/lib/model-tiers";
import { formatUsdCurrencyOrNa } from "@/lib/money";
import {
  createBillingCheckout,
  createBillingPortal,
  type BillingCheckoutKind,
} from "@/lib/apiClient";
import {
  isAnonymousAccount,
  type AccountInfo,
  type ConversationSummary,
  type ModelTierId,
  type Project,
  type Tag,
  type UserPreferences,
  type EffortId,
  type ModelOption,
  type UsageBudget,
} from "@/lib/types";
import type { ProjectUpdateInput } from "@/lib/apiClient";
import { haptic } from "@/lib/use-haptic";
import { cn } from "@/lib/utils";

/**
 * SSR-safe breakpoint hook for the md (768px) boundary. Returns `true` at
 * desktop widths (>= 768px), `false` on mobile. Mirrors the matchMedia pattern
 * used in chat-thread.tsx and dialog.tsx.
 */
function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return isDesktop;
}

export interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preferences: UserPreferences;
  onPreferencesChange: (next: UserPreferences) => void;
  // Glass Settings only: defaults are a model and an effort there.
  models?: ModelOption[];
  onPickDefaultModel: (modelId: string) => void;
  onPickDefaultEffort: (effort: EffortId) => void;
  // A guest picked V4 Pro: for new chats, or for the project named.
  onSignInForDefault: (projectId: string) => void;
  account: AccountInfo;
  onAccountChange: (next: AccountInfo) => void;
  usage: UsageBudget;
  // Persist a new monthly spend cap (or `null` to clear it). Wired through the
  // existing preferences flow in the parent.
  onSaveBudget: (value: number | null) => void;
  onSignOut: () => void;
  // Open the auth dialog (closing settings first). Anonymous-only affordances —
  // upgrade/credits/BYOK — route here instead of dead-ending on disabled chrome.
  onRequestSignIn: () => void;
  onExportData: () => void;
  onDeleteAccount: () => void;
  // Glass Settings only. It asks for the confirmation on its own page, so it
  // takes these instead of calling onDeleteAccount.
  deleteAccountPage: {
    expected: string;
    text: string;
    matches: boolean;
    onTextChange: (value: string) => void;
    onConfirm: () => void;
  };
  // Glass Settings only: opens a chat from Top Chats, and counts the chats in
  // each project and tag.
  conversations: ConversationSummary[];
  onOpenConversation: (id: string) => void;
  // Projects/Spaces. The caller's projects + an updater that PATCHes a
  // project's settings (default tier, retention, budget sub-cap, shared
  // instructions). Optional so embeddings that predate projects still type-check.
  projects?: Project[];
  // Resolves false when the server refused, after the caller has said why.
  onUpdateProject?: (
    id: string,
    patch: ProjectUpdateInput,
  ) => void | Promise<boolean>;
  // Creating, deleting and tags are offered by the flag-on design only.
  onCreateProject?: (name: string) => Promise<boolean>;
  onDeleteProject?: (id: string) => Promise<boolean>;
  tags?: Tag[];
  onCreateTag?: (name: string) => Promise<boolean>;
  onRenameTag?: (id: string, name: string) => Promise<boolean>;
  onDeleteTag?: (id: string) => Promise<boolean>;

  // --- Folded-in hub surfaces ---------------------------------------------
  // Memory/Templates/Models/Shortcuts/Activity used to be sibling dialogs the
  // user was bounced into by closing Settings. They are now tabs inside this
  // one hub ("one deep place"). The controls that used to open the sibling
  // dialogs now switch tabs in place; these props feed the hosted bodies.

  // Deep-link the hub to a specific tab on open (e.g. the "Memory used here"
  // chip opens straight to Memory). Defaults to the General tab.
  initialTab?: SettingsTab;
  // Deep-link PAST the tab, to one surface inside it. "spend" lands on the
  // General tab and scrolls the spend breakdown into view; it also skips the
  // mobile grouped list, which a plain `initialTab="general"` would show. The
  // per-message "View spend" control (UI-TRUST-3) is the caller.
  initialFocus?: "spend" | "keys";
  // Memory tab: the opt-in state + a persister wired through the parent's
  // existing preferences flow (so the toggle round-trips to the BE).
  memoryEnabled: boolean;
  onMemoryEnabledChange: (next: boolean) => void;
  // Activity tab: open the model picker so the user can switch their route.
  // Wired by the parent to the composer picker; when absent the affordance hides.
  onActivitySwitchRoute?: () => void;
  // Shortcuts tab: the editable rebind surface's data + handlers.
  shortcuts: ShortcutsBodyProps["shortcuts"];
  shortcutsEditable?: ShortcutsBodyProps["editable"];
  effectiveBindings?: ShortcutsBodyProps["effectiveBindings"];
  shortcutLabelFor?: ShortcutsBodyProps["labelFor"];
  onRebindShortcut?: ShortcutsBodyProps["onRebind"];
  onResetShortcut?: ShortcutsBodyProps["onResetAction"];
  onResetAllShortcuts?: ShortcutsBodyProps["onResetAll"];
  UsageMeterComponent?: typeof UsageMeter;
  SpendAnalyticsPanelComponent?: typeof SpendAnalyticsPanel;
  ByokFormComponent?: typeof ByokForm;
  ThemeToggleComponent?: typeof ThemeToggle;
  MemoryBodyComponent?: typeof MemoryBody;
  TemplateLibraryBodyComponent?: typeof TemplateLibraryBody;
  ModelDirectoryBodyComponent?: typeof ModelDirectoryBody;
  ShortcutsBodyComponent?: typeof ShortcutsBody;
  ActivityBodyComponent?: typeof ActivityBody;
  TierPickerComponent?: typeof TierPicker;
}

// The hub's sections. "general" is the existing scrollable settings panel; the
// rest are the surfaces folded in from former sibling dialogs.
export type SettingsTab =
  | "general"
  | "memory"
  | "templates"
  | "models"
  | "shortcuts"
  | "activity";

type SettingsTabDef = {
  id: SettingsTab;
  label: string;
  icon: typeof Brain;
  // Preserve the exact testids the e2e specs click to switch into each surface.
  testId?: string;
};

// One row of tabs. An earlier strip grouped these under Workspace / Knowledge /
// Reference eyebrows, including a group whose only child was Shortcuts. The
// tab labels already name the sections, so the extra taxonomy is gone.
const SETTINGS_TABS: SettingsTabDef[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  {
    id: "activity",
    label: "Activity",
    icon: Activity,
    testId: "open-activity-button",
  },
  {
    id: "memory",
    label: "Memory",
    icon: Brain,
    testId: "open-memory-button",
  },
  {
    id: "templates",
    label: "Templates",
    icon: FileText,
    testId: "open-templates-button",
  },
  {
    id: "models",
    label: "Models",
    icon: ModelsIcon,
    testId: "open-model-directory-button",
  },
  {
    id: "shortcuts",
    label: "Shortcuts",
    icon: Keyboard,
    testId: "open-shortcuts-button",
  },
];

function tabPanelLabelProps(
  tabId: SettingsTab,
  tablistId: string,
  isDesktop: boolean,
): { "aria-labelledby"?: string; "aria-label"?: string } {
  if (isDesktop) {
    return { "aria-labelledby": `${tablistId}-${tabId}` };
  }
  const label = SETTINGS_TABS.find((tab) => tab.id === tabId)?.label;
  return label ? { "aria-label": label } : {};
}

// Derive avatar initials from a display name (first + last token), capped at
// two letters. Falls back gracefully for single-word or empty names.
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

// A labeled settings row: left label + helper text, right-aligned control.
// `htmlFor` ties the optional <label> to a control's id (used for switches so
// they are reachable and named); when absent the label renders as plain text
// (used for rows whose control carries its own accessible name, e.g. menus).
function SettingRow({
  label,
  helper,
  htmlFor,
  control,
}: {
  label: string;
  helper?: ReactNode;
  htmlFor?: string;
  control: ReactNode;
}): JSX.Element {
  return (
    // The control groups lay out at max-content, so a `shrink-0` control on a
    // single row pushes the row wider than a 320px sheet. Stack below `sm` and
    // give the control a real width to wrap inside.
    <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {htmlFor ? (
          <Label htmlFor={htmlFor}>{label}</Label>
        ) : (
          <p className="ui-list-row font-medium">{label}</p>
        )}
        {helper ? (
          <p className="mt-0.5 ui-caption text-muted-foreground">{helper}</p>
        ) : null}
      </div>
      <div className="w-full min-w-0 sm:w-auto sm:shrink-0">{control}</div>
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }): JSX.Element {
  return (
    <h3 className="ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h3>
  );
}

// A group heading sits one level ABOVE SectionHeading: it clusters the General
// panel's many sections into a few labeled domains so the panel reads as a short
// hierarchy instead of a flat seven-section scroll. Rendered in foreground weight
// (vs. SectionHeading's muted uppercase) so the two levels are visually distinct.
function GroupHeading({
  children,
  helper,
}: {
  children: ReactNode;
  helper?: ReactNode;
}): JSX.Element {
  return (
    <div className="space-y-0.5">
      <h2 className="ui-list-row font-semibold text-foreground">{children}</h2>
      {helper ? (
        <p className="ui-caption text-muted-foreground">{helper}</p>
      ) : null}
    </div>
  );
}

type RetentionDays = UserPreferences["retentionDays"];

const RETENTION_OPTIONS: Array<{
  value: RetentionDays;
  label: string;
  description: string;
}> = [
  { value: 30, label: "30 days", description: "Delete saved chats after 30 days." },
  { value: 90, label: "90 days", description: "Delete saved chats after 90 days." },
  { value: null, label: "Forever", description: "Keep saved chats until you delete them." },
];

const CUSTOM_INSTRUCTIONS_LIMIT = 4000;

function RetentionPicker({
  value,
  onChange,
}: {
  value: RetentionDays;
  onChange: (value: RetentionDays) => void;
}): JSX.Element {
  return (
    <div
      className="grid grid-cols-3 overflow-hidden rounded-full border border-border/70 bg-secondary/40 p-0.5 [@media(hover:none)]:gap-2"
      role="group"
      aria-label="Chat retention"
    >
      {RETENTION_OPTIONS.map((option) => {
        const selected = value === option.value;
        return (
          <button
            key={option.label}
            type="button"
            aria-pressed={selected}
            title={option.description}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-w-0 rounded-full px-3 py-1.5 ui-list-row font-medium outline-none transition-colors [@media(hover:none)]:min-h-11 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none",
              selected
                ? "bg-background text-foreground shadow-glass-ambient"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// Monthly spend-cap editor (Feature 3). A small number input bound to the
// user's saved cap with an explicit Save. When the platform enforces a TIGHTER
// cap, `effectiveQuotaUsd` differs from the user cap and we surface the enforced
// figure so the user understands which limit actually binds.
function BudgetEditor({
  usage,
  onSaveBudget,
  onDirtyChange,
}: {
  usage: UsageBudget;
  onSaveBudget: (value: number | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
}): JSX.Element {
  const inputId = useId();
  // Bind to the saved user cap; empty string ⇒ no cap.
  const [draft, setDraft] = useState<string>(
    usage.userBudgetUsd != null ? String(usage.userBudgetUsd) : "",
  );

  // The enforced cap line only matters when the platform cap is tighter than
  // (and so overrides) the user's chosen cap.
  const userCap = usage.userBudgetUsd ?? null;
  const effectiveCap = usage.effectiveQuotaUsd ?? null;
  const showEnforced =
    effectiveCap != null && (userCap == null || effectiveCap < userCap);

  function save(): void {
    const trimmed = draft.trim();
    if (trimmed === "") {
      onSaveBudget(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onSaveBudget(parsed);
  }

  // No top rule: this editor opens the budget group, whose wrapper in the
  // credits card already draws the divider above it.
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="ui-caption font-medium">
        Monthly budget cap
      </label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center ui-caption text-muted-foreground"
          >
            $
          </span>
          <Input
            id={inputId}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={draft}
            placeholder="No cap"
            onChange={(event) => {
              const next = event.currentTarget.value;
              setDraft(next);
              const saved =
                usage.userBudgetUsd != null ? String(usage.userBudgetUsd) : "";
              onDirtyChange?.(next !== saved);
            }}
            data-testid="budget-cap-input"
            className="pl-6 pr-3 tabular-nums focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            save();
            onDirtyChange?.(false);
          }}
          data-testid="budget-cap-save"
        >
          Save
        </Button>
      </div>
      <p className="ui-caption leading-snug text-muted-foreground">
        {showEnforced ? (
          <>
            Enforced cap:{" "}
            <span className="font-mono tabular-nums text-foreground">
              {formatUsdCurrencyOrNa(effectiveCap)}
            </span>{" "}
            — the platform cap is tighter than your setting.
          </>
        ) : (
          "Pause platform-key usage once this month's spend reaches the cap. Leave empty for no cap."
        )}
      </p>
    </div>
  );
}

// Per-conversation spend-cap editor. Mirrors `BudgetEditor`
// but writes the `perConversationBudgetUsd` preference: the BE refuses the next
// platform-key turn once a single conversation's accumulated cost reaches it.
function PerConversationBudgetEditor({
  value,
  onSave,
  onDirtyChange,
}: {
  value: number | null;
  onSave: (value: number | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
}): JSX.Element {
  const inputId = useId();
  const [draft, setDraft] = useState<string>(
    value != null ? String(value) : "",
  );

  function save(): void {
    const trimmed = draft.trim();
    if (trimmed === "") {
      onSave(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onSave(parsed);
  }

  return (
    <div className="space-y-1.5 border-t border-border/50 pt-2">
      <label htmlFor={inputId} className="ui-caption font-medium">
        Per-conversation cap
      </label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center ui-caption text-muted-foreground"
          >
            $
          </span>
          <Input
            id={inputId}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={draft}
            placeholder="No cap"
            onChange={(event) => {
              const next = event.currentTarget.value;
              setDraft(next);
              const saved = value != null ? String(value) : "";
              onDirtyChange?.(next !== saved);
            }}
            data-testid="conversation-cap-input"
            className="pl-6 pr-3 tabular-nums focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            save();
            onDirtyChange?.(false);
          }}
          data-testid="conversation-cap-save"
        >
          Save
        </Button>
      </div>
      <p className="ui-caption leading-snug text-muted-foreground">
        Pause platform-key turns in any single chat once its spend reaches this
        cap. Leave empty for no per-conversation cap.
      </p>
    </div>
  );
}

// Tier options for a Project's create-time default, including the
// "Inherit" choice (`null` = use the user's global default tier). The concrete
// tiers mirror the global tier picker's `MODEL_TIERS`.
const PROJECT_TIER_OPTIONS: Array<{ value: ModelTierId | null; label: string }> = [
  { value: null, label: "Inherit" },
  ...MODEL_TIERS.map((tier) => ({ value: tier.id, label: tier.label })),
];

// Retention options for a Project. `null` = inherit the user-global
// retention. Mirrors the per-conversation retention choices.
const PROJECT_RETENTION_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: "Inherit" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
];

// The per-project settings panel. A project selector plus the four wedge
// controls — shared instructions, default tier, retention, and a
// per-conversation budget sub-cap — each writing to the project PATCH endpoint
// via `onUpdate`. Mirrors the global controls; every setting is OPTIONAL and
// `null` means "inherit the user-global value". Keyed editors reset their local
// draft when the selected project changes.
function ProjectSettingsPanel({
  projects,
  onUpdate,
  onDirtyChange,
}: {
  projects: Project[];
  onUpdate: (id: string, patch: ProjectUpdateInput) => void;
  onDirtyChange?: (dirty: boolean) => void;
}): JSX.Element {
  const selectId = useId();
  const instructionsId = useId();
  const [selectedId, setSelectedId] = useState<string>(projects[0]?.id ?? "");
  // Keep a valid selection as the project list changes (create/delete).
  const selected =
    projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;
  const instructionsDirtyRef = useRef(false);
  const capDirtyRef = useRef(false);
  const reportProjectDirty = (): void => {
    onDirtyChange?.(instructionsDirtyRef.current || capDirtyRef.current);
  };

  if (projects.length === 0) {
    return (
      <p className="ui-caption leading-snug text-muted-foreground">
        No projects yet. Create one from the sidebar to scope a default model,
        retention, budget, and shared instructions for a group of chats.
      </p>
    );
  }

  if (!selected) return <></>;

  return (
    <div className="space-y-4" data-testid="project-settings-panel">
      <SettingRow
        label="Project"
        helper="Settings below apply to this project's chats."
        htmlFor={selectId}
        control={
          <NativeSelect
            id={selectId}
            icon={false}
            value={selected.id}
            onChange={(event) => setSelectedId(event.currentTarget.value)}
            data-testid="project-settings-select"
            className="inline-grid w-auto max-w-[12rem]"
            selectClassName="w-auto max-w-[12rem] truncate h-9 [@media(hover:none)]:h-11 px-3 border border-border/70 bg-background/70 focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </NativeSelect>
        }
      />

      <SettingRow
        label="Default model"
        helper="Tier new chats in this project start with."
        control={
          <div
            className="flex flex-wrap gap-1 rounded-full border border-border/70 bg-secondary/40 p-0.5 [@media(hover:none)]:gap-2"
            role="group"
            aria-label="Project default model"
          >
            {PROJECT_TIER_OPTIONS.map((option) => {
              const active = (selected.defaultTierId ?? null) === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdate(selected.id, { defaultTierId: option.value })
                  }
                  className={cn(
                    "rounded-full px-3 py-1.5 ui-list-row font-medium transition-colors [@media(hover:none)]:min-h-11",
                    active
                      ? "bg-background text-foreground shadow-glass-ambient"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        }
      />

      <SettingRow
        label="Retention"
        helper="Overrides your global retention for this project's chats."
        control={
          <div
            className="grid grid-cols-3 overflow-hidden rounded-full border border-border/70 bg-secondary/40 p-0.5 [@media(hover:none)]:gap-2"
            role="group"
            aria-label="Project retention"
          >
            {PROJECT_RETENTION_OPTIONS.map((option) => {
              const active = (selected.retentionDays ?? null) === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdate(selected.id, { retentionDays: option.value })
                  }
                  className={cn(
                    "min-w-0 rounded-full px-3 py-1.5 ui-list-row font-medium outline-none transition-colors [@media(hover:none)]:min-h-11 focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none",
                    active
                      ? "bg-background text-foreground shadow-glass-ambient"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        }
      />

      <ProjectBudgetEditor
        key={`budget-${selected.id}`}
        value={selected.perConversationBudgetUsd ?? null}
        onSave={(value) =>
          onUpdate(selected.id, { perConversationBudgetUsd: value })
        }
        onDirtyChange={(dirty) => {
          capDirtyRef.current = dirty;
          reportProjectDirty();
        }}
      />

      <div className="space-y-2">
        <Label htmlFor={instructionsId}>Shared instructions</Label>
        <ProjectInstructionsEditor
          key={`instructions-${selected.id}`}
          id={instructionsId}
          value={selected.customInstructions ?? ""}
          onCommit={(value) =>
            onUpdate(selected.id, {
              customInstructions: value.trim().length > 0 ? value : null,
            })
          }
          onDirtyChange={(dirty) => {
            instructionsDirtyRef.current = dirty;
            reportProjectDirty();
          }}
        />
        <p className="ui-caption leading-snug text-muted-foreground">
          Appended to your global custom instructions for every chat in this
          project.
        </p>
      </div>
    </div>
  );
}

// A keyed textarea for a Project's shared instructions. Save is explicit so
// leaving with unsaved text can ask before discarding.
function ProjectInstructionsEditor({
  id,
  value,
  onCommit,
  onDirtyChange,
}: {
  id: string;
  value: string;
  onCommit: (value: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}): JSX.Element {
  const [draft, setDraft] = useState(value);
  const dirty = draft !== value;
  return (
    <>
      <Textarea
        id={id}
        value={draft}
        maxLength={CUSTOM_INSTRUCTIONS_LIMIT}
        rows={4}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setDraft(next);
          onDirtyChange?.(next !== value);
        }}
        data-testid="project-instructions-input"
        className="min-h-24 [@media(hover:none)]:min-h-24 focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
        placeholder="Context, tone, or constraints shared across this project"
      />
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!dirty}
          data-testid="project-instructions-save"
          onClick={() => {
            onCommit(draft);
            onDirtyChange?.(false);
          }}
        >
          Save
        </Button>
        <div className="text-right font-mono ui-caption tabular-nums text-muted-foreground">
          {draft.length}/{CUSTOM_INSTRUCTIONS_LIMIT}
        </div>
      </div>
    </>
  );
}

// A keyed per-conversation budget sub-cap editor for a Project. Mirrors
// `PerConversationBudgetEditor` but its empty value means "inherit the user
// preference" rather than "no cap".
function ProjectBudgetEditor({
  value,
  onSave,
  onDirtyChange,
}: {
  value: number | null;
  onSave: (value: number | null) => void;
  onDirtyChange?: (dirty: boolean) => void;
}): JSX.Element {
  const inputId = useId();
  const [draft, setDraft] = useState<string>(
    value != null ? String(value) : "",
  );

  function save(): void {
    const trimmed = draft.trim();
    if (trimmed === "") {
      onSave(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onSave(parsed);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="ui-caption font-medium">
        Per-conversation cap
      </label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center ui-caption text-muted-foreground"
          >
            $
          </span>
          <Input
            id={inputId}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={draft}
            placeholder="Inherit"
            onChange={(event) => {
              const next = event.currentTarget.value;
              setDraft(next);
              const saved = value != null ? String(value) : "";
              onDirtyChange?.(next !== saved);
            }}
            data-testid="project-cap-input"
            className="pl-6 pr-3 tabular-nums focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            save();
            onDirtyChange?.(false);
          }}
          data-testid="project-cap-save"
        >
          Save
        </Button>
      </div>
      <p className="ui-caption leading-snug text-muted-foreground">
        Overrides your per-conversation cap for this project&apos;s chats. Empty
        inherits your preference.
      </p>
    </div>
  );
}

function UsageDetails({
  usage,
  anonymous,
  onSaveBudget,
  perConversationBudgetUsd,
  onSavePerConversationBudget,
  onBudgetDirtyChange,
  UsageMeterComponent = UsageMeter,
  SpendAnalyticsPanelComponent = SpendAnalyticsPanel,
}: {
  usage: UsageBudget;
  anonymous: boolean;
  onSaveBudget: (value: number | null) => void;
  perConversationBudgetUsd: number | null;
  onSavePerConversationBudget: (value: number | null) => void;
  onBudgetDirtyChange?: (dirty: boolean) => void;
  UsageMeterComponent?: typeof UsageMeter;
  SpendAnalyticsPanelComponent?: typeof SpendAnalyticsPanel;
}): JSX.Element {
  const UsageMeterView = UsageMeterComponent;
  const SpendView = SpendAnalyticsPanelComponent;
  const monthlyDirtyRef = useRef(false);
  const conversationDirtyRef = useRef(false);
  const reportBudgetDirty = (): void => {
    onBudgetDirtyChange?.(
      monthlyDirtyRef.current || conversationDirtyRef.current,
    );
  };
  if (usage.isByok) {
    return (
      <div className="glass-clear space-y-4 rounded-2xl px-3.5 py-3">
        <div className="flex items-start gap-3">
          <Key
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-byok-indicator-foreground"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="ui-list-row font-medium">Bring your own key</p>
              <UsageMeterView usage={usage} />
            </div>
            <p className="ui-caption leading-snug text-muted-foreground">
              Model token charges bill to your provider key. Platform credits
              remain available if you remove the key.
            </p>
            {usage.creditBalanceUsd != null ? (
              <p className="ui-caption text-muted-foreground">
                Credit balance:{" "}
                <span className="font-mono tabular-nums text-foreground">
                  {formatUsdCurrencyOrNa(usage.creditBalanceUsd)}
                </span>
              </p>
            ) : null}
          </div>
        </div>
        <div className="border-t border-border/50 pt-3">
          <SpendView />
        </div>
      </div>
    );
  }

  const budget = getUsagePresentation(usage);
  const isExhausted = budget.tone === "exhausted";
  const isNearLimit = budget.tone === "warning" || budget.tone === "critical";
  const helper = isExhausted
    ? anonymous
      ? "Usage limit reached. Sign in and add a key below to keep using supported providers, or wait for the next period."
      : "Usage limit reached. Add a key below to keep using supported providers, or wait for the next period."
    : isNearLimit
      ? anonymous
        ? "You're close to the cap. Sign in to bring your own key and keep model charges off platform credits."
        : "You're close to the cap. Bring your own key below to keep model charges off platform credits."
      : "Platform-key requests count toward this monthly cap.";

  return (
    <div
      className={cn(
        "glass-clear space-y-4 rounded-2xl px-3.5 py-3",
        isExhausted && "border-destructive/30",
        isNearLimit && !isExhausted && "border-warning-foreground/25",
      )}
    >
      <div className="flex items-start gap-3">
        <Gauge
          aria-hidden
          className={cn(
            "mt-0.5 size-4 shrink-0",
            isExhausted
              ? "text-destructive"
              : isNearLimit
                ? "text-warning-text"
                : "text-muted-foreground",
          )}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="ui-list-row font-medium">Platform credits</p>
            <UsageMeterView usage={usage} />
          </div>
          <p className="ui-caption leading-snug text-muted-foreground">
            {helper}
          </p>
        </div>
      </div>
      <div className="space-y-3 border-t border-border/50 pt-3">
        <BudgetEditor
          usage={usage}
          onSaveBudget={onSaveBudget}
          onDirtyChange={(dirty) => {
            monthlyDirtyRef.current = dirty;
            reportBudgetDirty();
          }}
        />
        <PerConversationBudgetEditor
          value={perConversationBudgetUsd}
          onSave={onSavePerConversationBudget}
          onDirtyChange={(dirty) => {
            conversationDirtyRef.current = dirty;
            reportBudgetDirty();
          }}
        />
      </div>
      <div className="border-t border-border/50 pt-3">
        <SpendView />
      </div>
    </div>
  );
}

// Settings panel. Privacy-first copy + defaults:
// training opt-in is framed as off-by-default and never assumed.
export function SettingsDialog({
  open,
  onOpenChange,
  preferences,
  onPreferencesChange,
  account,
  onAccountChange,
  usage,
  onSaveBudget,
  onSignOut,
  onRequestSignIn,
  onExportData,
  onDeleteAccount,
  projects = [],
  onUpdateProject,
  initialTab = "general",
  initialFocus,
  memoryEnabled,
  onMemoryEnabledChange,
  onActivitySwitchRoute,
  shortcuts,
  shortcutsEditable,
  effectiveBindings,
  shortcutLabelFor,
  onRebindShortcut,
  onResetShortcut,
  onResetAllShortcuts,
  UsageMeterComponent = UsageMeter,
  SpendAnalyticsPanelComponent = SpendAnalyticsPanel,
  ByokFormComponent = ByokForm,
  ThemeToggleComponent = ThemeToggle,
  MemoryBodyComponent = MemoryBody,
  TemplateLibraryBodyComponent = TemplateLibraryBody,
  ModelDirectoryBodyComponent = ModelDirectoryBody,
  ShortcutsBodyComponent = ShortcutsBody,
  ActivityBodyComponent = ActivityBody,
  TierPickerComponent = TierPicker,
}: SettingsDialogProps): JSX.Element {
  const TierView = TierPickerComponent;
  const ByokView = ByokFormComponent;
  const ThemeView = ThemeToggleComponent;
  const MemoryView = MemoryBodyComponent;
  const TemplateView = TemplateLibraryBodyComponent;
  const ModelView = ModelDirectoryBodyComponent;
  const ShortcutsView = ShortcutsBodyComponent;
  const ActivityView = ActivityBodyComponent;
  const sendOnEnterId = useId();
  const autoExpandId = useId();
  const customInstructionsId = useId();
  const temporaryId = useId();
  const trainingId = useId();
  const telemetryId = useId();
  const anonymous = isAnonymousAccount(account);
  const billing = account.billing ?? {
    planId: account.planLabel === "Pro" ? "pro" : "free",
    planLabel: account.planLabel,
    proEnabled: account.planLabel === "Pro",
    billingProvider: null,
    checkoutAvailable: false,
    proCheckoutAvailable: false,
    creditCheckoutAvailable: false,
    portalAvailable: false,
    creditBalanceUsd: usage.creditBalanceUsd ?? 0,
  };
  const proCheckoutAvailable =
    billing.proCheckoutAvailable ?? billing.checkoutAvailable;
  const creditCheckoutAvailable =
    billing.creditCheckoutAvailable ?? billing.checkoutAvailable;
  const [billingBusy, setBillingBusy] = useState<
    "pro" | "credits" | "portal" | null
  >(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [customInstructionsDraft, setCustomInstructionsDraft] = useState(
    preferences.customInstructions,
  );
  const dirtyFormsRef = useRef({
    custom: false,
    project: false,
    memory: false,
    templates: false,
    byok: false,
    budget: false,
  });
  const [discardOpen, setDiscardOpen] = useState(false);
  const pendingLeaveRef = useRef<(() => void) | null>(null);
  const [formEpoch, setFormEpoch] = useState(0);

  const settingsDirty = (): boolean =>
    customInstructionsDraft !== preferences.customInstructions ||
    dirtyFormsRef.current.project ||
    dirtyFormsRef.current.memory ||
    dirtyFormsRef.current.templates ||
    dirtyFormsRef.current.byok ||
    dirtyFormsRef.current.budget;

  const requestLeave = (go: () => void): void => {
    if (!settingsDirty()) {
      go();
      return;
    }
    pendingLeaveRef.current = go;
    setDiscardOpen(true);
  };

  const confirmDiscard = (): void => {
    const go = pendingLeaveRef.current;
    pendingLeaveRef.current = null;
    setDiscardOpen(false);
    setCustomInstructionsDraft(preferences.customInstructions);
    dirtyFormsRef.current = {
      custom: false,
      project: false,
      memory: false,
      templates: false,
      byok: false,
      budget: false,
    };
    setFormEpoch((epoch) => epoch + 1);
    go?.();
  };

  const isDesktop = useIsDesktop();

  // Active hub section. On each open transition we snap to `initialTab` so a
  // deep-link (e.g. the "Memory used here" chip) lands on the right tab and a
  // re-open from the menu always starts on General. Implemented with the
  // render-phase "adjust state on prop change" pattern (a tracked previous-open
  // flag) rather than an effect, to satisfy react-hooks/set-state-in-effect.
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  // On mobile, whether we're showing the grouped list (true) or a tab's content
  // (false). Deep links (initialTab !== "general") skip straight to content.
  const [mobileShowList, setMobileShowList] = useState(
    initialTab === "general" && !initialFocus,
  );
  // Mobile opens on the section list. Keep the General panel unmounted until
  // that tab is chosen, then keep it mounted so Back does not drop local drafts.
  const [generalMounted, setGeneralMounted] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setActiveTab(initialTab);
      setMobileShowList(initialTab === "general" && !initialFocus);
      setCustomInstructionsDraft(preferences.customInstructions);
      setFormEpoch((epoch) => epoch + 1);
    }
  }

  // Deep-link to a surface inside the General tab. The panel is a scroll
  // container and the spend breakdown sits below the account block, so landing
  // on the tab is not the same as landing on the thing the user asked for.
  // Runs after paint so the panel has laid out; honours reduced motion.
  useEffect(() => {
    if (!open || initialFocus !== "spend") return;
    const frame = requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(
        '[data-testid="spend-analytics-panel"]',
      );
      if (!target) return;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      target.scrollIntoView({
        block: "start",
        behavior: reduced ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, initialFocus]);

  function selectTab(tab: SettingsTab): void {
    requestLeave(() => {
      haptic("selection");
      setActiveTab(tab);
      if (!isDesktop) setMobileShowList(false);
    });
  }

  const tablistId = useId();
  const desktopViewport =
    isDesktop ||
    (typeof window !== "undefined" &&
      window.matchMedia("(min-width: 768px)").matches);
  const generalNeeded = generalMounted || desktopViewport || !mobileShowList;
  if (generalNeeded && !generalMounted) {
    setGeneralMounted(true);
  }

  function mergePreferenceDraft(
    patch: Partial<UserPreferences> = {},
  ): UserPreferences {
    return {
      ...preferences,
      ...patch,
    };
  }

  function commitCustomInstructions(): void {
    if (customInstructionsDraft === preferences.customInstructions) return;
    onPreferencesChange({
      ...preferences,
      customInstructions: customInstructionsDraft,
    });
  }

  async function openCheckout(kind: BillingCheckoutKind): Promise<void> {
    const busy = kind === "pro_subscription" ? "pro" : "credits";
    setBillingBusy(busy);
    setBillingError(null);
    try {
      const session = await createBillingCheckout({ kind });
      window.location.assign(session.url);
    } catch {
      setBillingError("Billing could not be started.");
      setBillingBusy(null);
    }
  }

  async function openPortal(): Promise<void> {
    setBillingBusy("portal");
    setBillingError(null);
    try {
      const session = await createBillingPortal();
      window.location.assign(session.url);
    } catch {
      setBillingError("Billing management is not available yet.");
      setBillingBusy(null);
    }
  }

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          requestLeave(() => onOpenChange(false));
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      {/* The base DialogContent now provides the mobile bottom-sheet shell
          (full-width, bottom-pinned, rounded top, grabber, home-indicator-safe
          bottom padding, swipe-to-dismiss) and reverts to the centered modal at
          sm:. We keep the 80dvh cap here so the glass surface breathes a touch
          more than the default 90dvh on the settings panel. */}
      <DialogContent className="flex [--dialog-max-h:80dvh] max-h-[80dvh] min-h-0 flex-col overflow-hidden sm:max-h-[85dvh] sm:max-w-3xl">
        <DialogHeader className="shrink-0 space-y-0.5 pb-0 md:space-y-1.5 md:pb-2">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Account, appearance, and preferences.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(value) => selectTab(value as SettingsTab)}
          className="min-h-0 flex-1 flex-col gap-4"
        >
        {/* Mobile drill-down list. One list, shown only below md when no tab
            content is active (mobileShowList). */}
        {!isDesktop && mobileShowList ? (
          <nav
            aria-label="Settings sections"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8"
          >
            <div className="overflow-hidden rounded-xl border border-border/60 bg-secondary/30">
              {SETTINGS_TABS.map((tab, tabIndex) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={tab.testId}
                    onClick={() => selectTab(tab.id)}
                    className={cn(
                      "flex w-full items-center gap-3 px-4 py-2.5 text-left ui-list-row font-medium text-foreground transition-[transform,background-color,color] ease-ios-spring active:bg-secondary/60 active:scale-[0.98] active:duration-[70ms] motion-reduce:active:scale-100 md:py-3",
                      tabIndex > 0 && "border-t border-border/40",
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="flex-1">{tab.label}</span>
                    <ChevronRight aria-hidden className="rtl-flip size-4 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </nav>
        ) : null}

        {/* Mobile back button — shown when drilled into a tab's content. */}
        {!isDesktop && !mobileShowList ? (
          <button
            type="button"
            data-testid="settings-back-button"
            aria-label="Back to Settings"
            onClick={() => requestLeave(() => setMobileShowList(true))}
            className="-my-2 -ml-1 inline-flex min-h-11 shrink-0 items-center gap-1 ui-list-row font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft aria-hidden className="rtl-flip size-4" />
            <span>Settings</span>
          </button>
        ) : null}

        {/* Desktop tab strip — one row. Hidden below md. */}
        {isDesktop ? (
        <TabsList
          activateOnFocus
          aria-label="Settings sections"
          id={tablistId}
          className="-mx-1 flex h-auto w-[calc(100%+0.5rem)] shrink-0 items-center justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-0 px-1 pb-1 [scrollbar-gutter:stable]"
        >
          {SETTINGS_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                id={`${tablistId}-${tab.id}`}
                data-testid={tab.testId}
                className={cn(
                  "inline-flex h-11 flex-none items-center gap-1.5 rounded-full border-0 px-3.5 ui-list-row font-medium whitespace-nowrap transition-[transform,background-color,color] ease-ios-spring active:scale-[0.96] active:duration-[70ms] motion-reduce:active:scale-100 focus-visible:border-transparent focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none data-active:bg-secondary data-active:text-foreground dark:data-active:bg-secondary",
                  selected
                    ? "bg-secondary text-foreground shadow-glass-ambient ring-1 ring-ring/30"
                    : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span>{tab.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
        ) : null}

        {/* General tab — the existing scrollable settings panel.
            On the mobile section list this panel stays unmounted until the
            user opens General, so the first Settings paint does not also
            build the hidden account form. */}
        {generalNeeded ? (
        <TabsContent
          value="general"
          keepMounted
          tabIndex={undefined}
          {...tabPanelLabelProps("general", tablistId, isDesktop)}
          hidden={activeTab !== "general" || (!isDesktop && mobileShowList)}
          className={cn(
            activeTab === "general" && (isDesktop || !mobileShowList)
              ? "-mr-2 min-h-0 flex-1 space-y-8 overflow-y-auto overscroll-contain pr-2 pb-8"
              : undefined,
          )}
        >
          {/* ── Account & plan ─────────────────────────────────────────── */}
          <div className="space-y-5">
            <GroupHeading>Account &amp; plan</GroupHeading>

          {/* Account */}
          <section className="space-y-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground"
              >
                {initials(account.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate ui-list-row font-medium">{account.name}</p>
                  <Badge variant="plan" className="shrink-0">
                    {billing.planLabel}
                  </Badge>
                </div>
                <p className="truncate ui-caption text-muted-foreground">
                  {account.email}
                </p>
              </div>
            </div>

            <UsageDetails
              key={formEpoch}
              usage={usage}
              anonymous={anonymous}
              onSaveBudget={onSaveBudget}
              perConversationBudgetUsd={preferences.perConversationBudgetUsd}
              onSavePerConversationBudget={(value) =>
                onPreferencesChange(
                  mergePreferenceDraft({ perConversationBudgetUsd: value }),
                )
              }
              onBudgetDirtyChange={(dirty) => {
                dirtyFormsRef.current.budget = dirty;
              }}
              UsageMeterComponent={UsageMeterComponent}
              SpendAnalyticsPanelComponent={SpendAnalyticsPanelComponent}
            />

            <div className="flex flex-wrap gap-2">
              {anonymous ? (
                // Guests can't check out; rather than a dead, disabled control
                // route them straight to the auth dialog (closes settings).
                <Button
                  type="button"
                  size="sm"
                  onClick={() => requestLeave(onRequestSignIn)}
                >
                  <CreditCard aria-hidden className="size-3.5" />
                  <span>Sign in to upgrade</span>
                </Button>
              ) : (
                <>
                  {!billing.proEnabled ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={!proCheckoutAvailable || billingBusy !== null}
                      onClick={() => void openCheckout("pro_subscription")}
                    >
                      <CreditCard aria-hidden className="size-3.5" />
                      <span>
                        {billingBusy === "pro" ? "Opening..." : "Upgrade to Pro"}
                      </span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!creditCheckoutAvailable || billingBusy !== null}
                    onClick={() => void openCheckout("credit_purchase")}
                  >
                    <Receipt aria-hidden className="size-3.5" />
                    <span>
                      {billingBusy === "credits" ? "Opening..." : "Buy credits"}
                    </span>
                  </Button>
                  {billing.portalAvailable ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={billingBusy !== null}
                      onClick={() => void openPortal()}
                    >
                      <CreditCard aria-hidden className="size-3.5" />
                      <span>
                        {billingBusy === "portal"
                          ? "Opening..."
                          : "Manage billing"}
                      </span>
                    </Button>
                  ) : null}
                </>
              )}
            </div>
            {billingError ? (
              <p className="ui-body text-destructive-text">{billingError}</p>
            ) : null}

            {!anonymous ? (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onSignOut}
                  className="-ml-2 rounded-full text-muted-foreground hover:text-foreground"
                >
                  <LogOut aria-hidden className="rtl-flip size-3.5" />
                  <span>Sign out</span>
                </Button>
              </div>
            ) : null}
          </section>

          <Separator />

          {/* BYOK is power-user territory — collapsed by default so the General
              tab reads as account + workspace, not a key-management console. */}
          <Collapsible className="space-y-3">
            <CollapsibleTrigger
              data-testid="byok-section-toggle"
              className="flex w-full items-center gap-2 text-left ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground [@media(hover:none)]:min-h-11"
            >
              <span className="rtl-flip inline-flex shrink-0">
              <ChevronRight
                aria-hidden
                className="size-3.5 shrink-0 transition-transform ease-ios-spring motion-reduce:transition-none [[data-panel-open]_&]:rotate-90"
              />
              </span>
              Bring your own key
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-3">
              <ByokView
                key={formEpoch}
                account={account}
                preferences={preferences}
                onAccountChange={onAccountChange}
                onRequestSignIn={() => requestLeave(onRequestSignIn)}
                onDirtyChange={(dirty) => {
                  dirtyFormsRef.current.byok = dirty;
                }}
              />
            </CollapsibleContent>
          </Collapsible>
          </div>

          {/* ── Workspace ──────────────────────────────────────────────── */}
          <div className="space-y-5">
            <GroupHeading>Workspace</GroupHeading>

          {/* Appearance */}
          <section className="space-y-3">
            <SectionHeading>Appearance</SectionHeading>
            <SettingRow
              label="Theme"
              helper="Match your system, or pick light or dark."
              control={<ThemeView />}
            />
          </section>

          <Separator />

          {/* Chat */}
          <section className="space-y-4">
            <SectionHeading>Chat</SectionHeading>
            <SettingRow
              label="Default model"
              helper="The tier new chats start with."
              control={
                <TierView
                  tiers={MODEL_TIERS}
                  selectedId={preferences.defaultTierId}
                  onSelect={(id) =>
                    onPreferencesChange(mergePreferenceDraft({ defaultTierId: id }))
                  }
                />
              }
            />
            <SettingRow
              label="Send on Enter"
              helper="When off, press ⌘/Ctrl+Enter to send."
              htmlFor={sendOnEnterId}
              control={
                <Switch
                  id={sendOnEnterId}
                  checked={preferences.sendOnEnter}
                  onCheckedChange={(checked) =>
                    onPreferencesChange(mergePreferenceDraft({ sendOnEnter: checked }))
                  }
                />
              }
            />
            <SettingRow
              label="Auto-expand reasoning"
              helper="Show the model's thinking by default."
              htmlFor={autoExpandId}
              control={
                <Switch
                  id={autoExpandId}
                  checked={preferences.autoExpandReasoning}
                  onCheckedChange={(checked) =>
                    onPreferencesChange(
                      mergePreferenceDraft({ autoExpandReasoning: checked }),
                    )
                  }
                />
              }
            />
            <Collapsible className="space-y-2">
              <CollapsibleTrigger
                data-testid="custom-instructions-toggle"
                className="flex w-full items-center gap-2 text-left ui-list-row font-medium transition-colors hover:text-foreground [@media(hover:none)]:min-h-11"
              >
                <span className="rtl-flip inline-flex shrink-0">
                <ChevronRight
                  aria-hidden
                  className="size-3.5 shrink-0 text-muted-foreground transition-transform ease-ios-spring motion-reduce:transition-none [[data-panel-open]_&]:rotate-90"
                />
                </span>
                Custom instructions
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-2">
                <Textarea
                  id={customInstructionsId}
                  aria-label="Custom instructions"
                  value={customInstructionsDraft}
                  maxLength={CUSTOM_INSTRUCTIONS_LIMIT}
                  rows={5}
                  onChange={(event) =>
                    setCustomInstructionsDraft(event.currentTarget.value)
                  }
                  className="min-h-28 [@media(hover:none)]:min-h-28 focus-visible:shadow-none focus:border-ring focus:ring-2 focus:ring-ring/25"
                  placeholder="Preferred tone, formatting, and context for future chats"
                />
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={
                      customInstructionsDraft === preferences.customInstructions
                    }
                    data-testid="custom-instructions-save"
                    onClick={commitCustomInstructions}
                  >
                    Save
                  </Button>
                  <div className="text-right font-mono ui-caption tabular-nums text-muted-foreground">
                    {customInstructionsDraft.length}/{CUSTOM_INSTRUCTIONS_LIMIT}
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </section>

          {/* Projects/Spaces. Per-project scoping of the wedge controls.
              Only rendered when an updater is wired (the parent owns the PATCH);
              the panel itself handles the empty-project case with a hint.
              Collapsed by default so the General tab reads as account +
              workspace, not a per-project console. */}
          {onUpdateProject ? (
            <>
              <Separator />
              <section className="space-y-4" data-testid="settings-projects-section">
                <Collapsible className="space-y-3">
                  <CollapsibleTrigger
                    data-testid="project-defaults-toggle"
                    className="flex w-full items-center gap-2 text-left ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground [@media(hover:none)]:min-h-11"
                  >
                    <span className="rtl-flip inline-flex shrink-0">
                    <ChevronRight
                      aria-hidden
                      className="size-3.5 shrink-0 transition-transform ease-ios-spring motion-reduce:transition-none [[data-panel-open]_&]:rotate-90"
                    />
                    </span>
                    Project defaults
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-4">
                    <ProjectSettingsPanel
                      key={formEpoch}
                      projects={projects}
                      onUpdate={onUpdateProject}
                      onDirtyChange={(dirty) => {
                        dirtyFormsRef.current.project = dirty;
                      }}
                    />
                  </CollapsibleContent>
                </Collapsible>
              </section>
            </>
          ) : null}
          </div>

          {/* ── Privacy & data ─────────────────────────────────────────── */}
          <div className="space-y-5">
            <GroupHeading>Privacy &amp; data</GroupHeading>

          <section className="space-y-4">
            <SettingRow
              label="Temporary chats by default"
              helper="New chats won't be saved to history."
              htmlFor={temporaryId}
              control={
                <Switch
                  id={temporaryId}
                  checked={preferences.temporaryByDefault}
                  onCheckedChange={(checked) =>
                    onPreferencesChange(
                      mergePreferenceDraft({ temporaryByDefault: checked }),
                    )
                  }
                />
              }
            />
            <SettingRow
              label="Saved chat retention"
              helper="Temporary chats are still never saved."
              control={
                <RetentionPicker
                  value={preferences.retentionDays}
                  onChange={(retentionDays) =>
                    onPreferencesChange(mergePreferenceDraft({ retentionDays }))
                  }
                />
              }
            />
            <Collapsible className="space-y-4">
              <CollapsibleTrigger
                data-testid="advanced-privacy-toggle"
                className="flex w-full items-center gap-2 text-left ui-eyebrow font-semibold tracking-wide text-muted-foreground uppercase transition-colors hover:text-foreground [@media(hover:none)]:min-h-11"
              >
                <span className="rtl-flip inline-flex shrink-0">
                <ChevronRight
                  aria-hidden
                  className="size-3.5 shrink-0 transition-transform ease-ios-spring motion-reduce:transition-none [[data-panel-open]_&]:rotate-90"
                />
                </span>
                Advanced privacy
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-4">
                <SettingRow
                  label={`Help improve ${PRODUCT_NAME}`}
                  helper="Your conversations are never used to train models unless this is on."
                  htmlFor={trainingId}
                  control={
                    <Switch
                      id={trainingId}
                      checked={preferences.trainingOptIn}
                      onCheckedChange={(checked) =>
                        onPreferencesChange(
                          mergePreferenceDraft({ trainingOptIn: checked }),
                        )
                      }
                    />
                  }
                />
                <SettingRow
                  label="Product telemetry"
                  helper="Share content-free usage events that help improve launch reliability."
                  htmlFor={telemetryId}
                  control={
                    <Switch
                      id={telemetryId}
                      checked={preferences.telemetryEnabled}
                      onCheckedChange={(checked) =>
                        onPreferencesChange(
                          mergePreferenceDraft({ telemetryEnabled: checked }),
                        )
                      }
                    />
                  }
                />
              </CollapsibleContent>
            </Collapsible>
          </section>

          <Separator />

          {/* Your data — portability + erasure. Both endpoints accept anonymous
              callers (guests accrue data too), so these rows are ungated. The
              parent owns the download / confirm-dialog / reset side effects. */}
          <section className="space-y-4">
            <SectionHeading>Your data</SectionHeading>
            <SettingRow
              label="Export your data"
              helper="Download your account, preferences, and conversations as JSON."
              control={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="export-data-button"
                  onClick={onExportData}
                >
                  Export
                </Button>
              }
            />
            <SettingRow
              label="Delete account"
              helper="Permanently delete your account and all conversations. This can't be undone."
              control={
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  data-testid="delete-account-button"
                  onClick={onDeleteAccount}
                >
                  Delete account
                </Button>
              }
            />
          </section>
          </div>
        </TabsContent>
        ) : null}

        {/* Folded-in surfaces. Each panel is mounted only while its tab is
            active so the body's fetch-on-open lifecycle fires exactly as it did
            when these were standalone dialogs, and so transient edit state is
            discarded on tab switch (the former dialogs reset on close).
            On mobile, hidden when showing the drill-down list. */}
        {activeTab === "memory" && (isDesktop || !mobileShowList) ? (
          <TabsContent
            value="memory"
            tabIndex={undefined}
            {...tabPanelLabelProps("memory", tablistId, isDesktop)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <MemoryView
              active
              memoryEnabled={memoryEnabled}
              onMemoryEnabledChange={onMemoryEnabledChange}
              onDirtyChange={(dirty) => {
                dirtyFormsRef.current.memory = dirty;
              }}
            />
          </TabsContent>
        ) : null}

        {activeTab === "templates" && (isDesktop || !mobileShowList) ? (
          <TabsContent
            value="templates"
            tabIndex={undefined}
            {...tabPanelLabelProps("templates", tablistId, isDesktop)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <TemplateView
              active
              onDirtyChange={(dirty) => {
                dirtyFormsRef.current.templates = dirty;
              }}
            />
          </TabsContent>
        ) : null}

        {activeTab === "models" && (isDesktop || !mobileShowList) ? (
          <TabsContent
            value="models"
            tabIndex={undefined}
            {...tabPanelLabelProps("models", tablistId, isDesktop)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ModelView active />
          </TabsContent>
        ) : null}

        {activeTab === "shortcuts" && (isDesktop || !mobileShowList) ? (
          <TabsContent
            value="shortcuts"
            tabIndex={undefined}
            {...tabPanelLabelProps("shortcuts", tablistId, isDesktop)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ShortcutsView
              shortcuts={shortcuts}
              editable={shortcutsEditable}
              effectiveBindings={effectiveBindings}
              labelFor={shortcutLabelFor}
              onRebind={onRebindShortcut}
              onResetAction={onResetShortcut}
              onResetAll={onResetAllShortcuts}
            />
          </TabsContent>
        ) : null}

        {activeTab === "activity" && (isDesktop || !mobileShowList) ? (
          <TabsContent
            value="activity"
            tabIndex={undefined}
            {...tabPanelLabelProps("activity", tablistId, isDesktop)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <ActivityView active onSwitchRoute={onActivitySwitchRoute} />
          </TabsContent>
        ) : null}
        </Tabs>
      </DialogContent>
    </Dialog>
    <Dialog
      open={discardOpen}
      onOpenChange={(next) => {
        if (!next) {
          pendingLeaveRef.current = null;
          setDiscardOpen(false);
        }
      }}
    >
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Discard Changes?</DialogTitle>
          <DialogDescription>
            What you typed here hasn’t been saved.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="rounded-full"
            autoFocus
            onClick={() => {
              pendingLeaveRef.current = null;
              setDiscardOpen(false);
            }}
          >
            Keep Editing
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="rounded-full"
            data-testid="discard-settings-changes"
            onClick={confirmDiscard}
          >
            Discard Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
