"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
} from "react";
import {
  Activity,
  Brain,
  ChevronRight,
  Database,
  FileText,
  Folder,
  KeyRound,
  Keyboard,
  MessageSquareText,
  PenLine,
  Server,
  Settings,
  Shield,
  User,
  Wallet,
} from "lucide-react";

import { ActivityBodyGlass } from "@/components/chat/activity-dialog-glass";
import { ByokFormGlass } from "@/components/chat/byok-form-glass";
import { MemoryBodyGlass } from "@/components/chat/memory-dialog-glass";
import { ModelDirectoryBodyGlass } from "@/components/chat/model-directory-dialog-glass";
import type { SettingsDialog, SettingsDialogProps } from "@/components/chat/settings-dialog";
import { ShortcutsBodyGlass } from "@/components/chat/shortcuts-dialog-glass";
import { SpendAnalyticsPanelGlass } from "@/components/chat/spend-analytics-panel-glass";
import { TemplateLibraryBodyGlass } from "@/components/chat/template-library-dialog-glass";
import { ThemeToggleGlass } from "@/components/chat/theme-toggle-glass";
import { TierPickerGlass } from "@/components/chat/tier-picker-glass";
import { UsageMeterGlass } from "@/components/chat/usage-meter-glass";
import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import {
  DialogGlass,
  DialogGlassContent,
} from "@/components/ui/dialog-glass";
import { FieldAreaGlass, FieldGlass } from "@/components/ui/field-glass";
import {
  MenuGlass,
  MenuGlassContent,
  MenuGlassItem,
  MenuGlassTrigger,
} from "@/components/ui/menu-glass";
import {
  SheetGlassPage,
  SheetGlassPages,
  useSheetGlassPages,
} from "@/components/ui/sheet-pages-glass";
import { SwitchGlass } from "@/components/ui/switch-glass";
import {
  createBillingCheckout,
  createBillingPortal,
  createProject,
  createTag,
  deleteProject,
  deleteTag,
  fetchBootstrap,
  fetchPlatformStatus,
  fetchProjects,
  fetchTags,
  updateProject,
  updateTag,
  type BillingCheckoutKind,
  type BootstrapResponse,
  type ProjectUpdateInput,
} from "@/lib/apiClient";
import { PRODUCT_NAME } from "@/lib/brand";
import { MODEL_TIERS } from "@/lib/model-tiers";
import { formatUsdCurrency, formatUsdCurrencyOrNa } from "@/lib/money";
import {
  isAnonymousAccount,
  type ModelTier,
  type PlatformStatus,
  type Project,
  type Tag,
  type UserPreferences,
} from "@/lib/types";
import { useLayout } from "@/lib/use-layout";
import { promptPwaInstall, usePwaInstallMode } from "@/lib/use-pwa-install";
import { useSpeechSynthesis } from "@/lib/use-speech-synthesis";
import { composerSearchSeed } from "@/lib/web-search-seed";

import "@/components/chat/settings-glass.css";

let settingsBootstrapCache: BootstrapResponse | null = null;

const CUSTOM_INSTRUCTIONS_LIMIT = 4000;
const MONTHLY_AMOUNTS = [5, 10, 20, 50];
const CHAT_AMOUNTS = [1, 2, 5];
const SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

type SectionId =
  | "account"
  | "general"
  | "usage"
  | "defaults"
  | "instr"
  | "memory"
  | "templates"
  | "collections"
  | "shortcuts"
  | "models"
  | "keys"
  | "activity"
  | "privacy"
  | "status";

type NestedPage =
  | { kind: "amount"; target: "monthly" | "chat" | "project"; projectId?: string }
  | { kind: "project"; id: string }
  | { kind: "pinstr"; id: string }
  | { kind: "tag"; id: string }
  | { kind: "name"; title: string; placeholder: string; value: string; onSave: (value: string) => void }
  | { kind: "key"; providerId: string };

type SettingsLive = {
  phone: boolean;
  anonymous: boolean;
  section: SectionId;
  nested: NestedPage | null;
  setSection: (section: SectionId) => void;
  setNested: (page: NestedPage | null) => void;
  requestLeave: (go: () => void) => void;
  props: SettingsDialogProps;
  customDraft: string;
  setCustomDraft: (value: string) => void;
  projectDraft: string;
  setProjectDraft: (value: string) => void;
  amountDraft: string;
  setAmountDraft: (value: string) => void;
  nameDraft: string;
  setNameDraft: (value: string) => void;
  setHeaderSave: (save: (() => void) | null) => void;
  runHeaderSave: () => void;
  projects: Project[];
  setProjects: (projects: Project[] | ((current: Project[]) => Project[])) => void;
  tags: Tag[];
  setTags: (tags: Tag[] | ((current: Tag[]) => Tag[])) => void;
  tiers: ModelTier[];
  agenticEnabled: boolean;
  searchOn: boolean;
  anyProviderCanSearch: boolean;
  billing: {
    planLabel: string;
    proEnabled: boolean;
    proCheckoutAvailable?: boolean;
    creditCheckoutAvailable?: boolean;
    checkoutAvailable: boolean;
    portalAvailable: boolean;
    creditBalanceUsd: number;
  };
  billingBusy: "pro" | "credits" | "portal" | null;
  billingError: string | null;
  openCheckout: (kind: BillingCheckoutKind) => Promise<void>;
  openPortal: () => Promise<void>;
  patchPreferences: (patch: Partial<UserPreferences>) => void;
  saveProject: (id: string, patch: ProjectUpdateInput) => void;
  speech: ReturnType<typeof useSpeechSynthesis>;
  installMode: ReturnType<typeof usePwaInstallMode>;
  status: PlatformStatus | null;
  statusError: boolean;
  statusLoading: boolean;
  onByokDirty: (dirty: boolean) => void;
  onMemoryDirty: (dirty: boolean) => void;
  onTemplatesDirty: (dirty: boolean) => void;
};

const SettingsLiveContext = createContext<SettingsLive | null>(null);

function useSettingsLive(): SettingsLive {
  const value = useContext(SettingsLiveContext);
  if (!value) {
    throw new Error("Settings pages need live state");
  }
  return value;
}

const SECTIONS: Array<{
  group: string;
  items: Array<{ id: SectionId; label: string; icon: typeof User; testId?: string }>;
}> = [
  {
    group: "",
    items: [
      { id: "account", label: "Account", icon: User },
      { id: "general", label: "General", icon: Settings },
      { id: "usage", label: "Usage and Spend", icon: Wallet },
    ],
  },
  {
    group: "Personalize",
    items: [
      { id: "defaults", label: "Chat Defaults", icon: MessageSquareText },
      { id: "instr", label: "Custom Instructions", icon: PenLine, testId: "custom-instructions-toggle" },
      { id: "memory", label: "Memory", icon: Brain, testId: "open-memory-button" },
      { id: "templates", label: "Prompt Templates", icon: FileText, testId: "open-templates-button" },
      { id: "collections", label: "Projects and Tags", icon: Folder, testId: "project-defaults-toggle" },
      { id: "shortcuts", label: "Keyboard Shortcuts", icon: Keyboard, testId: "open-shortcuts-button" },
    ],
  },
  {
    group: "Transparency and Control",
    items: [
      { id: "models", label: "Models and Data", icon: Database, testId: "open-model-directory-button" },
      { id: "keys", label: "Your API Keys", icon: KeyRound, testId: "byok-section-toggle" },
      { id: "activity", label: "Activity", icon: Activity, testId: "open-activity-button" },
      { id: "privacy", label: "Privacy and Data", icon: Shield, testId: "advanced-privacy-toggle" },
      { id: "status", label: "Platform Status", icon: Server },
    ],
  },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

function moneyLabel(value: number | null, empty: string): string {
  return value == null ? empty : formatUsdCurrency(value);
}

function retentionLabel(value: number | null, inherit = false): string {
  if (value == null) return inherit ? "Inherit" : "Forever";
  if (value === 30) return "30 Days";
  if (value === 90) return "90 Days";
  return `${value} Days`;
}

function GoRow({
  label,
  value,
  subtitle,
  testId,
  icon: Icon,
  onClick,
  destructive = false,
}: {
  label: string;
  value?: string;
  subtitle?: string;
  testId?: string;
  icon?: typeof User;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <CardRowGlass
      as="button"
      data-testid={testId}
      className={destructive ? "g-row-red" : undefined}
      onClick={onClick}
    >
      {Icon ? (
        <span className="g-lead" aria-hidden="true">
          <Icon size={20} />
        </span>
      ) : null}
      <span className="g-m">
        <span className="t-bd" style={{ display: "block" }}>
          {label}
        </span>
        {subtitle ? (
          <span className="t-fn g-sec" style={{ display: "block", marginTop: 1 }}>
            {subtitle}
          </span>
        ) : null}
      </span>
      {value ? <span className="g-v">{value}</span> : null}
      <ChevronRight aria-hidden className="g-chev" size={18} />
    </CardRowGlass>
  );
}

function ToggleRow({
  label,
  subtitle,
  checked,
  disabled,
  testId,
  onCheckedChange,
}: {
  label: string;
  subtitle?: string;
  checked: boolean;
  disabled?: boolean;
  testId?: string;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <CardRowGlass>
      <span className="g-m">
        <span className="t-bd" style={{ display: "block" }}>
          {label}
        </span>
        {subtitle ? (
          <span className="t-fn g-sec" style={{ display: "block", marginTop: 1 }}>
            {subtitle}
          </span>
        ) : null}
      </span>
      <SwitchGlass
        aria-label={label}
        data-testid={testId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
    </CardRowGlass>
  );
}

function PickMenu({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onPick: (value: string) => void;
}) {
  return (
    <MenuGlass>
      <MenuGlassTrigger
        render={
          <button type="button" className="g-row" aria-haspopup="menu">
            <span className="g-m">{label}</span>
            <span className="g-v">{value}</span>
            <span className="g-pick" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path
                  d="m8 9 4-4 4 4M8 15l4 4 4-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                />
              </svg>
            </span>
          </button>
        }
      />
      <MenuGlassContent width={220} aria-label={label}>
        {options.map((option) => (
          <MenuGlassItem key={option.value} onClick={() => onPick(option.value)}>
            {option.label}
          </MenuGlassItem>
        ))}
      </MenuGlassContent>
    </MenuGlass>
  );
}

export function SettingsDialogGlass({
  current: Current,
  ...props
}: ComponentProps<typeof SettingsDialog> & {
  current: ComponentType<ComponentProps<typeof SettingsDialog>>;
}) {
  void Current;
  if (!props.open) return null;
  return <SettingsGlassBody {...props} />;
}

function SettingsGlassBody(props: SettingsDialogProps) {
  const layout = useLayout();
  const phone = layout.mode === "phone";
  const anonymous = isAnonymousAccount(props.account);
  const [section, setSection] = useState<SectionId>(() =>
    startSection(props, anonymous, phone),
  );
  const [nested, setNested] = useState<NestedPage | null>(null);
  const [customDraft, setCustomDraft] = useState(props.preferences.customInstructions);
  const [projectDraft, setProjectDraft] = useState("");
  const [amountDraft, setAmountDraft] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const pendingLeave = useRef<(() => void) | null>(null);
  const headerSaveRef = useRef<(() => void) | null>(null);
  const [projects, setProjects] = useState<Project[]>(props.projects ?? []);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tiers, setTiers] = useState<ModelTier[]>(
    () => settingsBootstrapCache?.modelTiers ?? MODEL_TIERS,
  );
  const [agenticEnabled, setAgenticEnabled] = useState(
    () => settingsBootstrapCache?.agenticEnabled === true,
  );
  const [billingBusy, setBillingBusy] = useState<"pro" | "credits" | "portal" | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [status, setStatus] = useState<PlatformStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const speech = useSpeechSynthesis();
  const installMode = usePwaInstallMode();
  const [byokDirty, setByokDirty] = useState(false);
  const [memoryDirty, setMemoryDirty] = useState(false);
  const [templatesDirty, setTemplatesDirty] = useState(false);

  const dirty =
    customDraft !== props.preferences.customInstructions ||
    byokDirty ||
    memoryDirty ||
    templatesDirty ||
    (nested?.kind === "pinstr" &&
      projectDraft !==
        (projects.find((project) => project.id === nested.id)?.customInstructions ?? "")) ||
    (nested?.kind === "amount" && amountDraft.trim() !== "") ||
    (nested?.kind === "name" && nameDraft !== nested.value);

  const requestLeave = (go: () => void) => {
    if (!dirty) {
      go();
      return;
    }
    pendingLeave.current = go;
    setDiscardOpen(true);
  };

  const confirmDiscard = () => {
    const go = pendingLeave.current;
    pendingLeave.current = null;
    setDiscardOpen(false);
    setCustomDraft(props.preferences.customInstructions);
    setProjectDraft("");
    setAmountDraft("");
    setNameDraft("");
    setByokDirty(false);
    setMemoryDirty(false);
    setTemplatesDirty(false);
    go?.();
  };

  useEffect(() => {
    let cancelled = false;
    void fetchBootstrap()
      .then((bootstrap) => {
        settingsBootstrapCache = bootstrap;
        if (cancelled) return;
        if (bootstrap.modelTiers.length > 0) setTiers(bootstrap.modelTiers);
        setAgenticEnabled(bootstrap.agenticEnabled === true);
      })
      .catch(() => undefined);
    void fetchProjects()
      .then((next) => {
        if (!cancelled) setProjects(next);
      })
      .catch(() => undefined);
    void fetchTags()
      .then((next) => {
        if (!cancelled) setTags(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (section !== "status") return;
    const controller = new AbortController();
    void fetchPlatformStatus(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setStatus(next);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setStatusError(true);
      });
    return () => controller.abort();
  }, [section]);

  const patchPreferences = (patch: Partial<UserPreferences>) => {
    props.onPreferencesChange({ ...props.preferences, ...patch });
  };

  const searchOn = composerSearchSeed({
    guest: false,
    glass: true,
    preferences: props.preferences,
  });
  const anyProviderCanSearch = tiers.some((tier) => tier.supportsWebSearch);
  const billing = props.account.billing ?? {
    planId: props.account.planLabel === "Pro" ? "pro" : "free",
    planLabel: props.account.planLabel,
    proEnabled: props.account.planLabel === "Pro",
    billingProvider: null,
    checkoutAvailable: false,
    proCheckoutAvailable: false,
    creditCheckoutAvailable: false,
    portalAvailable: false,
    creditBalanceUsd: props.usage.creditBalanceUsd ?? 0,
  };

  const openCheckout = async (kind: BillingCheckoutKind) => {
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
  };

  const openPortal = async () => {
    setBillingBusy("portal");
    setBillingError(null);
    try {
      const session = await createBillingPortal();
      window.location.assign(session.url);
    } catch {
      setBillingError("Billing management is not available yet.");
      setBillingBusy(null);
    }
  };

  const saveProject = (id: string, patch: ProjectUpdateInput) => {
    props.onUpdateProject?.(id, patch);
    void updateProject(id, patch)
      .then((next) => {
        setProjects((current) =>
          current.map((project) => (project.id === id ? next : project)),
        );
      })
      .catch(() => undefined);
  };

  const liveValue: SettingsLive = {
    phone,
    anonymous,
    section,
    nested,
    setSection,
    setNested,
    requestLeave,
    props,
    customDraft,
    setCustomDraft,
    projectDraft,
    setProjectDraft,
    amountDraft,
    setAmountDraft,
    nameDraft,
    setNameDraft,
    setHeaderSave: (save) => {
      headerSaveRef.current = save;
    },
    runHeaderSave: () => {
      headerSaveRef.current?.();
    },
    projects,
    setProjects,
    tags,
    setTags,
    tiers,
    agenticEnabled,
    searchOn,
    anyProviderCanSearch,
    billing,
    billingBusy,
    billingError,
    openCheckout,
    openPortal,
    patchPreferences,
    saveProject,
    speech,
    installMode,
    status,
    statusError,
    statusLoading: section === "status" && status === null && !statusError,
    onByokDirty: setByokDirty,
    onMemoryDirty: setMemoryDirty,
    onTemplatesDirty: setTemplatesDirty,
  };

  return (
    <>
      <span hidden data-glass-mount="settings-dialog-glass" />
      <div className="g-keep-mounts" aria-hidden="true">
        <span data-glass-mount="usage-meter-glass" />
        <span data-glass-mount="spend-analytics-panel-glass" />
        <span data-glass-mount="theme-toggle-glass" />
        <span data-glass-mount="tier-picker-glass" />
        <span data-glass-mount="byok-form-glass" />
      </div>
      <DialogGlass
        open={props.open}
        onOpenChange={(next) => {
          if (!next) {
            requestLeave(() => props.onOpenChange(false));
            return;
          }
          props.onOpenChange(next);
        }}
      >
        <DialogGlassContent
          className="g-set"
          size="l"
          sheet={phone}
          back={!phone && nested ? `Back to ${sectionTitle(section, null)}` : undefined}
          onBack={
            !phone && nested
              ? () => requestLeave(() => setNested(null))
              : undefined
          }
        >
          <div className="g-set-layout">
            {!phone ? (
              <nav className="g-snav" aria-label="Settings">
                <h2>Settings</h2>
                {SECTIONS.map((group) => (
                  <div key={group.group || "root"}>
                    {group.group ? <h3>{group.group}</h3> : null}
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const label =
                        item.id === "account" && anonymous ? "Sign In" : item.label;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="g-ni"
                          data-sec={item.id}
                          data-testid={item.testId}
                          aria-current={section === item.id ? "page" : undefined}
                          onClick={() => {
                            if (item.id === "account" && anonymous) {
                              requestLeave(props.onRequestSignIn);
                              return;
                            }
                            requestLeave(() => {
                              setNested(null);
                              setSection(item.id);
                            });
                          }}
                        >
                          <Icon aria-hidden size={20} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
            ) : null}
            <div className="g-smain">
              <SettingsLiveContext.Provider value={liveValue}>
                <SheetGlassPages>
                  <SheetGlassPage
                    title={
                      phone ? "Settings" : sectionTitle(section, nested)
                    }
                  >
                    <SettingsPages />
                  </SheetGlassPage>
                </SheetGlassPages>
              </SettingsLiveContext.Provider>
            </div>
          </div>
        </DialogGlassContent>
      </DialogGlass>
      <ConfirmGlass
        open={discardOpen}
        onOpenChange={(next) => {
          if (!next) {
            setDiscardOpen(false);
          }
        }}
      >
        <ConfirmGlassTrigger className="sr-only">Discard</ConfirmGlassTrigger>
        <ConfirmGlassContent
          title="Discard Changes?"
          body="What you typed here hasn't been saved."
          action="Discard Changes"
          cancel="Keep Editing"
          onConfirm={confirmDiscard}
        />
      </ConfirmGlass>
      {discardOpen ? (
        <button
          type="button"
          className="sr-only"
          data-testid="discard-settings-changes"
          onClick={confirmDiscard}
        >
          Discard Changes
        </button>
      ) : null}
    </>
  );
}

function startSection(
  props: SettingsDialogProps,
  anonymous: boolean,
  phone: boolean,
): SectionId {
  if (props.initialFocus === "spend") return "usage";
  switch (props.initialTab) {
    case "memory":
      return "memory";
    case "templates":
      return "templates";
    case "models":
      return "models";
    case "shortcuts":
      return "shortcuts";
    case "activity":
      return "activity";
    case "general":
    case undefined:
      if (phone) return "general";
      return anonymous ? "general" : "account";
    default: {
      const exhaustive: never = props.initialTab;
      return exhaustive;
    }
  }
}

function sectionTitle(section: SectionId, nested: NestedPage | null): string {
  if (nested) {
    switch (nested.kind) {
      case "amount":
        return "Custom Amount";
      case "project":
        return "Project";
      case "pinstr":
        return "Project Instructions";
      case "tag":
        return "Tag";
      case "name":
        return nested.title;
      case "key":
        return "API Key";
      default: {
        const exhaustive: never = nested;
        return exhaustive;
      }
    }
  }
  const found = SECTIONS.flatMap((group) => group.items).find(
    (item) => item.id === section,
  );
  return found?.label ?? "Settings";
}

function nestedPageChrome(
  page: NestedPage,
  onDone: () => void,
): {
  done?: string;
  onDone?: () => void;
} {
  if (page.kind === "amount" || page.kind === "pinstr" || page.kind === "name") {
    return { done: "Save", onDone };
  }
  return {};
}

function sectionPageChrome(
  section: SectionId,
  onDone: () => void,
): {
  done?: string;
  onDone?: () => void;
} {
  if (section === "instr") {
    return { done: "Save", onDone };
  }
  return {};
}

function useHeaderSave(save: () => void) {
  const { setHeaderSave } = useSettingsLive();
  useLayoutEffect(() => {
    setHeaderSave(save);
  });
  useLayoutEffect(() => {
    return () => setHeaderSave(null);
  }, [setHeaderSave]);
}

function LiveSectionBody({ section }: { section: SectionId }) {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const pushNested = (page: NestedPage) => {
    if (page.kind === "name") args.setNameDraft(page.value);
    args.setNested(page);
    if (!args.phone) return;
    pages.push(
      <SheetGlassPage
        title={sectionTitle(section, page)}
        {...nestedPageChrome(page, args.runHeaderSave)}
      >
        <LiveNestedBody nested={page} />
      </SheetGlassPage>,
    );
  };
  return (
    <SectionBody {...args} section={section} nested={null} pushNested={pushNested} />
  );
}

function LiveNestedBody({ nested }: { nested: NestedPage }) {
  const args = useSettingsLive();
  return <NestedBody {...args} nested={nested} />;
}

function SettingsPages() {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const {
    phone,
    anonymous,
    section,
    nested,
    setSection,
    setNested,
    requestLeave,
    props,
  } = args;

  const pushNested = (page: NestedPage) => {
    if (page.kind === "name") args.setNameDraft(page.value);
    setNested(page);
    if (!phone) return;
    pages.push(
      <SheetGlassPage
        title={sectionTitle(section, page)}
        {...nestedPageChrome(page, args.runHeaderSave)}
      >
        <LiveNestedBody nested={page} />
      </SheetGlassPage>,
    );
  };

  useEffect(() => {
    if (!phone) return;
    if (section === "general" && !props.initialFocus && (props.initialTab ?? "general") === "general") {
      return;
    }
    pages.push(
      <SheetGlassPage
        title={sectionTitle(section, null)}
        {...sectionPageChrome(section, args.runHeaderSave)}
      >
        <LiveSectionBody section={section} />
      </SheetGlassPage>,
    );
    // Open a deep-linked section once when the phone sheet appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openSection = (next: SectionId) => {
    requestLeave(() => {
      setSection(next);
      if (phone) {
        pages.push(
          <SheetGlassPage
            title={sectionTitle(next, null)}
            {...sectionPageChrome(next, args.runHeaderSave)}
          >
            <LiveSectionBody section={next} />
          </SheetGlassPage>,
        );
      }
    });
  };

  if (nested && !phone) {
    return <LiveNestedBody nested={nested} />;
  }

  if (phone) {
    return (
      <>
        {pages.depth > 1 ? (
          <button
            type="button"
            className="sr-only"
            data-testid="settings-back-button"
            onClick={() => pages.pop()}
          >
            Back to Settings
          </button>
        ) : null}
        <PhoneRoot
          anonymous={anonymous}
          props={props}
          installMode={args.installMode}
          openSection={openSection}
        />
      </>
    );
  }

  return (
    <SectionBody {...args} section={section} nested={null} pushNested={pushNested} />
  );
}

function PhoneRoot({
  anonymous,
  props,
  installMode,
  openSection,
}: {
  anonymous: boolean;
  props: SettingsDialogProps;
  installMode: ReturnType<typeof usePwaInstallMode>;
  openSection: (section: SectionId) => void;
}) {
  return (
    <>
      <section className="g-grp">
        <CardGlass>
          {anonymous ? (
            <GoRow
              label="Sign In or Create Account"
              subtitle="Keep your chats and use your own API keys."
              onClick={props.onRequestSignIn}
            />
          ) : (
            <CardRowGlass as="button" onClick={() => openSection("account")}>
              <span className="g-account-ava" aria-hidden="true">
                {initials(props.account.name)}
              </span>
              <span className="g-m">
                <span className="t-bd" style={{ display: "block" }}>
                  {props.account.name}
                </span>
                <span className="t-fn g-sec">
                  {props.account.email} · {props.account.planLabel}
                </span>
              </span>
              <ChevronRight aria-hidden className="g-chev" size={18} />
            </CardRowGlass>
          )}
          <GoRow
            label={anonymous ? "Usage" : "Usage and Spend"}
            value={anonymous ? "Guest · Free" : undefined}
            onClick={() => openSection("usage")}
          />
        </CardGlass>
      </section>
      <section className="g-grp">
        <h3>Personalize</h3>
        <CardGlass>
          <ThemeToggleGlass asRow />
          <GoRow
            label="Chat Defaults"
            icon={MessageSquareText}
            onClick={() => openSection("defaults")}
          />
          <GoRow
            label="Custom Instructions"
            icon={PenLine}
            testId="custom-instructions-toggle"
            value={props.preferences.customInstructions ? "On" : "Off"}
            onClick={() => openSection("instr")}
          />
          <GoRow
            label="Memory"
            icon={Brain}
            testId="open-memory-button"
            value={props.memoryEnabled ? "On" : "Off"}
            onClick={() => openSection("memory")}
          />
          <GoRow
            label="Prompt Templates"
            icon={FileText}
            testId="open-templates-button"
            onClick={() => openSection("templates")}
          />
          <GoRow
            label="Projects and Tags"
            icon={Folder}
            testId="project-defaults-toggle"
            onClick={() => openSection("collections")}
          />
          <GoRow
            label="Keyboard Shortcuts"
            icon={Keyboard}
            testId="open-shortcuts-button"
            onClick={() => openSection("shortcuts")}
          />
        </CardGlass>
      </section>
      <section className="g-grp">
        <h3>Transparency and Control</h3>
        <CardGlass>
          <GoRow
            label="Models and Data Policies"
            icon={Database}
            testId="open-model-directory-button"
            onClick={() => openSection("models")}
          />
          <GoRow
            label="Your API Keys"
            icon={KeyRound}
            testId="byok-section-toggle"
            value={anonymous ? "Sign in first" : undefined}
            onClick={() => openSection("keys")}
          />
          <GoRow
            label="Activity"
            icon={Activity}
            testId="open-activity-button"
            onClick={() => openSection("activity")}
          />
          <GoRow
            label="Privacy and Data"
            icon={Shield}
            testId="advanced-privacy-toggle"
            onClick={() => openSection("privacy")}
          />
          <GoRow
            label="Platform Status"
            icon={Server}
            onClick={() => openSection("status")}
          />
        </CardGlass>
      </section>
      {installMode ? (
        <section className="g-grp">
          <CardGlass>
            <GoRow
              label="Add to Home Screen"
              subtitle="Opens full screen, like an app."
              onClick={() => {
                if (installMode === "prompt") void promptPwaInstall();
              }}
            />
          </CardGlass>
        </section>
      ) : null}
    </>
  );
}

function SectionBody(
  args: SettingsLive & {
    pushNested: (page: NestedPage) => void;
  },
) {
  const { section, props, anonymous, phone } = args;
  switch (section) {
    case "account":
      return <AccountPage {...args} />;
    case "general":
      return <GeneralPage {...args} />;
    case "usage":
      return <UsagePage {...args} />;
    case "defaults":
      return <DefaultsPage {...args} />;
    case "instr":
      return <InstructionsPage {...args} />;
    case "memory":
      return (
        <div className="g-hosted">
          <MemoryBodyGlass
            active
            memoryEnabled={props.memoryEnabled}
            onMemoryEnabledChange={props.onMemoryEnabledChange}
            onDirtyChange={args.onMemoryDirty}
          />
        </div>
      );
    case "templates":
      return (
        <div className="g-hosted">
          <TemplateLibraryBodyGlass active onDirtyChange={args.onTemplatesDirty} />
        </div>
      );
    case "collections":
      return <CollectionsPage {...args} />;
    case "shortcuts":
      return (
        <div className="g-hosted">
          <ShortcutsBodyGlass
            shortcuts={props.shortcuts}
            editable={props.shortcutsEditable}
            effectiveBindings={props.effectiveBindings}
            labelFor={props.shortcutLabelFor}
            onRebind={props.onRebindShortcut}
            onResetAction={props.onResetShortcut}
            onResetAll={props.onResetAllShortcuts}
          />
        </div>
      );
    case "models":
      return (
        <div className="g-hosted">
          <ModelDirectoryBodyGlass active />
        </div>
      );
    case "keys":
      return (
        <ByokFormGlass
          account={props.account}
          preferences={props.preferences}
          onAccountChange={props.onAccountChange}
          onRequestSignIn={props.onRequestSignIn}
          onDirtyChange={args.onByokDirty}
          onOpenProvider={(providerId) => args.pushNested({ kind: "key", providerId })}
        />
      );
    case "activity":
      return (
        <div className="g-hosted">
          <ActivityBodyGlass active onSwitchRoute={props.onActivitySwitchRoute} />
        </div>
      );
    case "privacy":
      return <PrivacyPage {...args} />;
    case "status":
      return <StatusPage {...args} />;
    default: {
      const exhaustive: never = section;
      void anonymous;
      void phone;
      return exhaustive;
    }
  }
}

function NestedBody(
  args: SettingsLive & { nested: NestedPage },
) {
  const pages = useSheetGlassPages();
  const { nested, props } = args;
  switch (nested.kind) {
    case "amount":
      return (
        <AmountPage
          draft={args.amountDraft}
          setDraft={args.setAmountDraft}
          target={nested.target}
          phone={args.phone}
          onSave={(value) => {
            if (nested.target === "monthly") props.onSaveBudget(value);
            if (nested.target === "chat") {
              args.patchPreferences({ perConversationBudgetUsd: value });
            }
            if (nested.target === "project" && nested.projectId) {
              args.saveProject(nested.projectId, {
                perConversationBudgetUsd: value,
              });
            }
            args.setAmountDraft("");
            if (args.phone) pages.pop();
            else args.setNested(null);
          }}
        />
      );
    case "project": {
      const project = args.projects.find((item) => item.id === nested.id);
      if (!project) return <p className="g-ft">This project is gone.</p>;
      return (
        <ProjectPage
          project={project}
          onSave={args.saveProject}
          onOpenInstructions={() => {
            args.setProjectDraft(project.customInstructions ?? "");
            if (args.phone) {
              args.setNested({ kind: "pinstr", id: project.id });
              pages.push(
                <SheetGlassPage
                  title="Project Instructions"
                  done="Save"
                  onDone={args.runHeaderSave}
                >
                  <LiveNestedBody nested={{ kind: "pinstr", id: project.id }} />
                </SheetGlassPage>,
              );
            } else {
              args.setNested({ kind: "pinstr", id: project.id });
            }
          }}
          onRename={() => {
            const page: NestedPage = {
              kind: "name",
              title: "Rename Project",
              placeholder: "Project name",
              value: project.name,
              onSave: (name) => args.saveProject(project.id, { name }),
            };
            args.setNameDraft(project.name);
            if (args.phone) {
              args.setNested(page);
              pages.push(
                <SheetGlassPage
                  title="Rename Project"
                  done="Save"
                  onDone={args.runHeaderSave}
                >
                  <LiveNestedBody nested={page} />
                </SheetGlassPage>,
              );
            } else args.setNested(page);
          }}
          onDelete={() => {
            void deleteProject(project.id).then(() => {
              args.setProjects((current) =>
                current.filter((item) => item.id !== project.id),
              );
              if (args.phone) pages.pop();
              else args.setNested(null);
            });
          }}
          onCustomAmount={() => {
            args.setAmountDraft(
              project.perConversationBudgetUsd != null
                ? String(project.perConversationBudgetUsd)
                : "",
            );
            const page: NestedPage = {
              kind: "amount",
              target: "project",
              projectId: project.id,
            };
            if (args.phone) {
              args.setNested(page);
              pages.push(
                <SheetGlassPage
                  title="Custom Amount"
                  done="Save"
                  onDone={args.runHeaderSave}
                >
                  <LiveNestedBody nested={page} />
                </SheetGlassPage>,
              );
            } else args.setNested(page);
          }}
        />
      );
    }
    case "pinstr":
      return (
        <InstructionsEditor
          value={args.projectDraft}
          saved={
            args.projects.find((project) => project.id === nested.id)
              ?.customInstructions ?? ""
          }
          testId="project-instructions-input"
          saveId="project-instructions-save"
          phone={args.phone}
          helper="Added after your custom instructions in this project's chats. Up to 4,000 characters."
          onChange={args.setProjectDraft}
          onSave={() => {
            args.saveProject(nested.id, {
              customInstructions:
                args.projectDraft.trim().length > 0 ? args.projectDraft : null,
            });
            if (args.phone) pages.pop();
            else args.setNested({ kind: "project", id: nested.id });
          }}
          onCancel={() => {
            if (args.phone) pages.pop();
            else args.setNested({ kind: "project", id: nested.id });
          }}
        />
      );
    case "tag": {
      const tag = args.tags.find((item) => item.id === nested.id);
      if (!tag) return <p className="g-ft">This tag is gone.</p>;
      return (
        <section className="g-grp">
          <CardGlass>
            <GoRow
              label="Rename"
              onClick={() => {
                const page: NestedPage = {
                  kind: "name",
                  title: "Rename Tag",
                  placeholder: "Tag name",
                  value: tag.name,
                  onSave: (name) => {
                    void updateTag(tag.id, { name }).then((next) => {
                      args.setTags((current) =>
                        current.map((item) => (item.id === tag.id ? next : item)),
                      );
                    });
                  },
                };
                args.setNameDraft(tag.name);
                if (args.phone) {
                  args.setNested(page);
                  pages.push(
                    <SheetGlassPage
                      title="Rename Tag"
                      done="Save"
                      onDone={args.runHeaderSave}
                    >
                      <LiveNestedBody nested={page} />
                    </SheetGlassPage>,
                  );
                } else args.setNested(page);
              }}
            />
            <ConfirmGlass>
              <ConfirmGlassTrigger
                render={
                  <button type="button" className="g-row g-row-red">
                    Delete Tag
                  </button>
                }
              />
              <ConfirmGlassContent
                title={`Delete the tag "${tag.name}"?`}
                body="Chats with this tag are kept."
                action="Delete Tag"
                onConfirm={() => {
                  void deleteTag(tag.id).then(() => {
                    args.setTags((current) =>
                      current.filter((item) => item.id !== tag.id),
                    );
                    if (args.phone) pages.pop();
                    else args.setNested(null);
                  });
                }}
              />
            </ConfirmGlass>
          </CardGlass>
        </section>
      );
    }
    case "name":
      return (
        <NamePage
          placeholder={nested.placeholder}
          value={args.nameDraft}
          onChange={args.setNameDraft}
          phone={args.phone}
          onSave={() => {
            const next = args.nameDraft.trim();
            if (!next) return;
            nested.onSave(next);
            args.setNameDraft("");
            if (args.phone) pages.pop();
            else args.setNested(null);
          }}
        />
      );
    case "key":
      return (
        <ByokFormGlass
          account={props.account}
          preferences={props.preferences}
          onAccountChange={props.onAccountChange}
          onDirtyChange={args.onByokDirty}
          providerId={nested.providerId}
        />
      );
    default: {
      const exhaustive: never = nested;
      return exhaustive;
    }
  }
}

function AccountPage(args: SettingsLive) {
  const { props, billing, billingBusy, billingError } = args;
  const proCheckout =
    billing.proCheckoutAvailable ?? billing.checkoutAvailable;
  const creditCheckout =
    billing.creditCheckoutAvailable ?? billing.checkoutAvailable;
  return (
    <>
      <section className="g-grp">
        <CardGlass>
          <CardRowGlass>
            <span className="g-m">Email</span>
            <span className="g-v">{props.account.email}</span>
          </CardRowGlass>
          <CardRowGlass>
            <span className="g-m">Plan</span>
            <span className="g-v">{billing.planLabel}</span>
          </CardRowGlass>
          <CardRowGlass>
            <span className="g-m">Credits Left</span>
            <span className="g-v g-num">
              {formatUsdCurrencyOrNa(billing.creditBalanceUsd)}
            </span>
          </CardRowGlass>
        </CardGlass>
      </section>
      <section className="g-grp">
        <CardGlass>
          {!billing.proEnabled ? (
            <CardRowGlass
              as="button"
              className="g-act"
              aria-disabled={!proCheckout || billingBusy !== null}
              onClick={() => {
                if (!proCheckout || billingBusy !== null) return;
                void args.openCheckout("pro_subscription");
              }}
            >
              {billingBusy === "pro" ? "Opening..." : "Upgrade to Pro"}
            </CardRowGlass>
          ) : null}
          <CardRowGlass
            as="button"
            className="g-act"
            aria-disabled={!creditCheckout || billingBusy !== null}
            onClick={() => {
              if (!creditCheckout || billingBusy !== null) return;
              void args.openCheckout("credit_purchase");
            }}
          >
            {billingBusy === "credits" ? "Opening..." : "Buy Credits"}
          </CardRowGlass>
          {billing.portalAvailable ? (
            <CardRowGlass
              as="button"
              className="g-act"
              aria-disabled={billingBusy !== null}
              onClick={() => {
                if (billingBusy !== null) return;
                void args.openPortal();
              }}
            >
              {billingBusy === "portal" ? "Opening..." : "Manage Billing"}
            </CardRowGlass>
          ) : null}
        </CardGlass>
        <p className="g-ft">Opens the secure billing page.</p>
        {billingError ? <p className="g-ft">{billingError}</p> : null}
      </section>
      <section className="g-grp">
        <CardGlass>
          <ConfirmGlass>
            <ConfirmGlassTrigger
              render={
                <button type="button" className="g-row g-row-red">
                  Sign Out
                </button>
              }
            />
            <ConfirmGlassContent
              title="Sign out?"
              body="Drafts on this device will be removed."
              action="Sign Out"
              onConfirm={props.onSignOut}
            />
          </ConfirmGlass>
        </CardGlass>
        <p className="g-ft">
          Chats stay in your account. Drafts on this device are removed.
        </p>
      </section>
    </>
  );
}

function GeneralPage(args: SettingsLive) {
  return (
    <>
      <section className="g-grp">
        <CardGlass>
          <ThemeToggleGlass asRow />
        </CardGlass>
      </section>
      {args.anonymous ? (
        <section className="g-grp">
          <CardGlass>
            <GoRow
              label="Sign In or Create Account"
              subtitle="Keep your chats and use your own API keys."
              onClick={args.props.onRequestSignIn}
            />
          </CardGlass>
        </section>
      ) : null}
      {args.installMode ? (
        <section className="g-grp">
          <CardGlass>
            <GoRow
              label="Install App"
              subtitle="Opens in its own window, without browser bars."
              onClick={() => {
                if (args.installMode === "prompt") void promptPwaInstall();
              }}
            />
          </CardGlass>
        </section>
      ) : null}
    </>
  );
}

function UsagePage(
  args: SettingsLive & {
    pushNested: (page: NestedPage) => void;
  },
) {
  const { props } = args;
  const userCap = props.usage.userBudgetUsd ?? null;
  const effectiveCap = props.usage.effectiveQuotaUsd ?? null;
  const showEnforced =
    effectiveCap != null && (userCap == null || effectiveCap < userCap);
  const budget = props.usage.isByok ? (
    <section className="g-grp">
      <CardGlass>
        <CardRowGlass>
          <span className="g-m">Used This Month</span>
          <UsageMeterGlass usage={props.usage} />
        </CardRowGlass>
      </CardGlass>
      <p className="g-ft">
        Model token charges bill to your provider key. Platform credits
        remain available if you remove the key.
      </p>
    </section>
  ) : (
    <section className="g-grp">
      <h3>Budget</h3>
      <CardGlass>
        <CardRowGlass>
          <span className="g-m">Used This Month</span>
          <UsageMeterGlass usage={props.usage} />
        </CardRowGlass>
        <BudgetMenu
          label="Monthly Budget"
          value={props.preferences.monthlyBudgetUsd}
          amounts={MONTHLY_AMOUNTS}
          empty="No Limit"
          onPick={(value) => props.onSaveBudget(value)}
          onCustom={() => {
            args.setAmountDraft(
              props.preferences.monthlyBudgetUsd != null
                ? String(props.preferences.monthlyBudgetUsd)
                : "",
            );
            args.pushNested({ kind: "amount", target: "monthly" });
          }}
        />
        <BudgetMenu
          label="Limit per Chat"
          value={props.preferences.perConversationBudgetUsd}
          amounts={CHAT_AMOUNTS}
          empty="No Limit"
          onPick={(value) =>
            args.patchPreferences({ perConversationBudgetUsd: value })
          }
          onCustom={() => {
            args.setAmountDraft(
              props.preferences.perConversationBudgetUsd != null
                ? String(props.preferences.perConversationBudgetUsd)
                : "",
            );
            args.pushNested({ kind: "amount", target: "chat" });
          }}
        />
      </CardGlass>
      <p className="g-ft">
        {showEnforced
          ? `Enforced cap: ${formatUsdCurrencyOrNa(effectiveCap)}. The platform cap is tighter than your setting.`
          : "Glassbell warns you at 80% and stops platform-paid messages at the limit."}
      </p>
    </section>
  );
  return <SpendAnalyticsPanelGlass active afterBreakdown={budget} />;
}

function BudgetMenu({
  label,
  value,
  amounts,
  empty,
  onPick,
  onCustom,
}: {
  label: string;
  value: number | null;
  amounts: number[];
  empty: string;
  onPick: (value: number | null) => void;
  onCustom: () => void;
}) {
  return (
    <MenuGlass>
      <MenuGlassTrigger
        render={
          <button type="button" className="g-row" aria-haspopup="menu">
            <span className="g-m">{label}</span>
            <span className="g-v">{moneyLabel(value, empty)}</span>
          </button>
        }
      />
      <MenuGlassContent width={210} aria-label={label}>
        <MenuGlassItem onClick={() => onPick(null)}>{empty}</MenuGlassItem>
        {amounts.map((amount) => (
          <MenuGlassItem key={amount} onClick={() => onPick(amount)}>
            {formatUsdCurrency(amount)}
          </MenuGlassItem>
        ))}
        {value != null && !amounts.includes(value) ? (
          <MenuGlassItem onClick={() => onPick(value)}>
            {formatUsdCurrency(value)}
          </MenuGlassItem>
        ) : null}
        <MenuGlassItem onClick={onCustom}>Custom Amount…</MenuGlassItem>
      </MenuGlassContent>
    </MenuGlass>
  );
}

function AmountPage({
  draft,
  setDraft,
  target,
  phone,
  onSave,
}: {
  draft: string;
  setDraft: (value: string) => void;
  target: "monthly" | "chat" | "project";
  phone: boolean;
  onSave: (value: number | null) => void;
}) {
  const inputId =
    target === "monthly"
      ? "budget-cap-input"
      : target === "chat"
        ? "conversation-cap-input"
        : "project-cap-input";
  const saveId =
    target === "monthly"
      ? "budget-cap-save"
      : target === "chat"
        ? "conversation-cap-save"
        : "project-cap-save";
  const parsed = Number(draft.trim());
  const valid =
    draft.trim() === "" || (Number.isFinite(parsed) && parsed >= 0);
  const save = () => {
    if (draft.trim() === "") {
      onSave(null);
      return;
    }
    if (!valid) return;
    onSave(parsed);
  };
  useHeaderSave(save);
  return (
    <section className="g-grp">
      <CardGlass>
        <CardRowGlass>
          <FieldGlass
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            placeholder="Amount in US dollars"
            aria-label="Amount in US dollars"
            inputMode="decimal"
            data-testid={inputId}
          />
        </CardRowGlass>
      </CardGlass>
      <p className="g-ft">
        For example 7.50. An amount of 0 stops all platform-paid messages.
      </p>
      {phone ? (
        <button
          type="button"
          className="sr-only"
          data-testid={saveId}
          disabled={!valid}
          onClick={save}
        >
          Save
        </button>
      ) : (
        <div className="g-form-actions">
          <ButtonGlass
            type="button"
            variant="primary"
            data-testid={saveId}
            disabled={!valid}
            onClick={save}
          >
            Save
          </ButtonGlass>
        </div>
      )}
    </section>
  );
}

function DefaultsPage(args: SettingsLive) {
  const { props, anonymous, searchOn, anyProviderCanSearch, speech } = args;
  const selected = args.tiers.find((tier) => tier.id === props.preferences.defaultTierId);
  return (
    <>
      <section className="g-grp">
        <CardGlass>
          <CardRowGlass>
            <span className="g-m">Default Model</span>
            <TierPickerGlass
              tiers={args.tiers}
              selectedId={props.preferences.defaultTierId}
              onSelect={(id) => args.patchPreferences({ defaultTierId: id })}
            />
          </CardRowGlass>
        </CardGlass>
        {selected ? <p className="g-ft">{selected.description}</p> : null}
      </section>
      {anonymous ? (
        <section className="g-grp">
          <CardGlass>
            <GoRow
              label="Web Search and Deep Research"
              subtitle="Sign in to use them."
              value="Sign In"
              testId="defaults-tools-sign-in"
              onClick={props.onRequestSignIn}
            />
          </CardGlass>
        </section>
      ) : (
        <section className="g-grp">
          <CardGlass>
            <ToggleRow
              label="Web Search"
              subtitle={
                anyProviderCanSearch
                  ? "Used when a question needs it."
                  : "Not available right now"
              }
              checked={searchOn && anyProviderCanSearch}
              disabled={!anyProviderCanSearch}
              testId="web-search-default"
              onCheckedChange={(next) =>
                args.patchPreferences({
                  webSearchDefault: next,
                  webSearchChoice: next ? "on" : "off",
                })
              }
            />
          </CardGlass>
          <p className="g-ft">
            {searchOn
              ? "On in every chat. To turn it off in one chat, press the globe in the message box."
              : "Off in every chat. To use it in one chat, press the globe in the message box."}
          </p>
        </section>
      )}
      <section className="g-grp">
        <CardGlass>
          <ToggleRow
            label="Return Key Sends"
            subtitle="When off, Return starts a new line."
            checked={props.preferences.sendOnEnter}
            onCheckedChange={(next) => args.patchPreferences({ sendOnEnter: next })}
          />
          <ToggleRow
            label="Show Reasoning Automatically"
            subtitle="Opens the steps under each answer."
            checked={props.preferences.autoExpandReasoning}
            onCheckedChange={(next) =>
              args.patchPreferences({ autoExpandReasoning: next })
            }
          />
        </CardGlass>
      </section>
      <section className="g-grp">
        <h3>Read Aloud</h3>
        <CardGlass>
          <PickMenu
            label="Speed"
            value={`${speech.rate}×`}
            options={SPEED_STEPS.map((step) => ({
              value: String(step),
              label: `${step}×`,
            }))}
            onPick={(value) => speech.setRate(Number(value))}
          />
          <MenuGlass>
            <MenuGlassTrigger
              render={
                <button
                  type="button"
                  className="g-row"
                  aria-haspopup="menu"
                  data-testid="read-aloud-voice"
                >
                  <span className="g-m">Voice</span>
                  <span className="g-v">
                    {speech.voices.find((voice) => voice.voiceURI === speech.voiceURI)
                      ?.name ?? "System Voice"}
                  </span>
                </button>
              }
            />
            <MenuGlassContent width={240} aria-label="Voice">
              <MenuGlassItem onClick={() => speech.setVoiceURI(null)}>
                System Voice
              </MenuGlassItem>
              {speech.voices.map((voice) => (
                <MenuGlassItem
                  key={voice.voiceURI}
                  onClick={() => speech.setVoiceURI(voice.voiceURI)}
                >
                  {voice.name}
                </MenuGlassItem>
              ))}
            </MenuGlassContent>
          </MenuGlass>
        </CardGlass>
        <p className="g-ft">Spoken on this device.</p>
      </section>
      <section className="g-grp">
        <h3>Already On in a New Chat</h3>
        <CardGlass>
          {!anonymous && args.agenticEnabled ? (
            <ToggleRow
              label="Deep Research"
              checked={props.preferences.deepResearchDefault}
              onCheckedChange={(next) =>
                args.patchPreferences({ deepResearchDefault: next })
              }
            />
          ) : null}
          <ToggleRow
            label="JSON Output"
            checked={props.preferences.jsonModeDefault}
            onCheckedChange={(next) =>
              args.patchPreferences({ jsonModeDefault: next })
            }
          />
        </CardGlass>
        <p className="g-ft">
          For the first message only. Each tool turns off after you send.
        </p>
      </section>
    </>
  );
}

function InstructionsPage(args: SettingsLive) {
  return (
    <InstructionsEditor
      value={args.customDraft}
      saved={args.props.preferences.customInstructions}
      testId="custom-instructions-input"
      saveId="custom-instructions-save"
      phone={args.phone}
      helper="Added to every chat. A project can add its own after these. Up to 4,000 characters."
      onChange={args.setCustomDraft}
      onSave={() => {
        args.props.onPreferencesChange({
          ...args.props.preferences,
          customInstructions: args.customDraft,
        });
      }}
      onCancel={() =>
        args.setCustomDraft(args.props.preferences.customInstructions)
      }
    />
  );
}

function InstructionsEditor({
  value,
  saved,
  testId,
  saveId,
  phone,
  helper,
  onChange,
  onSave,
  onCancel,
}: {
  value: string;
  saved: string;
  testId: string;
  saveId: string;
  phone: boolean;
  helper: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const dirty = value !== saved;
  useHeaderSave(onSave);
  return (
    <section className="g-grp">
      <CardGlass>
        <CardRowGlass>
          <FieldAreaGlass
            value={value}
            maxLength={CUSTOM_INSTRUCTIONS_LIMIT}
            rows={9}
            aria-label={
              saveId === "project-instructions-save"
                ? "Project instructions"
                : "Custom instructions"
            }
            data-testid={testId}
            placeholder="For example: keep answers short, use metric units, skip introductions."
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </CardRowGlass>
      </CardGlass>
      <p className="g-ft">{helper}</p>
      <p className="g-ft g-num">
        {value.length}/{CUSTOM_INSTRUCTIONS_LIMIT}
      </p>
      {!phone ? (
        <div className="g-form-actions">
          <ButtonGlass type="button" disabled={!dirty} onClick={onCancel}>
            Cancel
          </ButtonGlass>
          <ButtonGlass
            type="button"
            variant="primary"
            disabled={!dirty}
            data-testid={saveId}
            onClick={onSave}
          >
            Save
          </ButtonGlass>
        </div>
      ) : (
        <button
          type="button"
          className="sr-only"
          data-testid={saveId}
          disabled={!dirty}
          onClick={onSave}
        >
          Save
        </button>
      )}
    </section>
  );
}

function CollectionsPage(
  args: SettingsLive & {
    pushNested: (page: NestedPage) => void;
  },
) {
  return (
    <div data-testid="settings-projects-section">
      <section className="g-grp">
        <h3>Projects</h3>
        <CardGlass>
          {args.projects.map((project) => (
            <GoRow
              key={project.id}
              label={project.name}
              onClick={() => args.pushNested({ kind: "project", id: project.id })}
            />
          ))}
          <GoRow
            label="New Project"
            onClick={() =>
              args.pushNested({
                kind: "name",
                title: "New Project",
                placeholder: "Project name",
                value: "",
                onSave: (name) => {
                  void createProject({ name }).then((project) => {
                    args.setProjects((current) => [...current, project]);
                  });
                },
              })
            }
          />
        </CardGlass>
        {args.projects.length === 0 ? (
          <p className="g-ft">
            No projects yet. Create one to scope a default model, retention,
            budget, and shared instructions for a group of chats.
          </p>
        ) : null}
      </section>
      <section className="g-grp">
        <h3>Tags</h3>
        <CardGlass>
          {args.tags.map((tag) => (
            <GoRow
              key={tag.id}
              label={tag.name}
              onClick={() => args.pushNested({ kind: "tag", id: tag.id })}
            />
          ))}
          <GoRow
            label="New Tag"
            onClick={() =>
              args.pushNested({
                kind: "name",
                title: "New Tag",
                placeholder: "Tag name",
                value: "",
                onSave: (name) => {
                  void createTag({ name }).then((tag) => {
                    args.setTags((current) => [...current, tag]);
                  });
                },
              })
            }
          />
        </CardGlass>
      </section>
    </div>
  );
}

function ProjectPage({
  project,
  onSave,
  onOpenInstructions,
  onRename,
  onDelete,
  onCustomAmount,
}: {
  project: Project;
  onSave: (id: string, patch: ProjectUpdateInput) => void;
  onOpenInstructions: () => void;
  onRename: () => void;
  onDelete: () => void;
  onCustomAmount: () => void;
}) {
  const tierLabel =
    MODEL_TIERS.find((tier) => tier.id === project.defaultTierId)?.label ??
    "Inherit";
  return (
    <div data-testid="project-settings-panel">
      <section className="g-grp">
        <h3>Defaults for New Chats</h3>
        <CardGlass>
          <PickMenu
            label="Default Model"
            value={tierLabel}
            options={[
              { value: "inherit", label: "Inherit" },
              ...MODEL_TIERS.map((tier) => ({ value: tier.id, label: tier.label })),
            ]}
            onPick={(value) =>
              onSave(project.id, {
                defaultTierId: value === "inherit" ? null : (value as Project["defaultTierId"]),
              })
            }
          />
          <PickMenu
            label="Keep Chats"
            value={retentionLabel(project.retentionDays ?? null, true)}
            options={[
              { value: "inherit", label: "Inherit" },
              { value: "30", label: "30 Days" },
              { value: "90", label: "90 Days" },
            ]}
            onPick={(value) =>
              onSave(project.id, {
                retentionDays: value === "inherit" ? null : Number(value),
              })
            }
          />
          <BudgetMenu
            label="Limit per Chat"
            value={project.perConversationBudgetUsd ?? null}
            amounts={CHAT_AMOUNTS}
            empty="Inherit"
            onPick={(value) =>
              onSave(project.id, { perConversationBudgetUsd: value })
            }
            onCustom={onCustomAmount}
          />
        </CardGlass>
      </section>
      <section className="g-grp">
        <CardGlass>
          <GoRow
            label="Project Instructions"
            value={project.customInstructions ? "On" : "Off"}
            onClick={onOpenInstructions}
          />
        </CardGlass>
        <p className="g-ft">Added after your custom instructions.</p>
      </section>
      <section className="g-grp">
        <CardGlass>
          <GoRow label="Rename Project" onClick={onRename} />
          <ConfirmGlass>
            <ConfirmGlassTrigger
              render={
                <button type="button" className="g-row g-row-red">
                  Delete Project
                </button>
              }
            />
            <ConfirmGlassContent
              title={`Delete "${project.name}"?`}
              body="Its chats are kept and moved out of the project."
              action="Delete Project"
              onConfirm={onDelete}
            />
          </ConfirmGlass>
        </CardGlass>
      </section>
      <span hidden data-testid="project-settings-select" />
    </div>
  );
}

function NamePage({
  placeholder,
  value,
  onChange,
  phone,
  onSave,
}: {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  phone: boolean;
  onSave: () => void;
}) {
  useHeaderSave(onSave);
  return (
    <section className="g-grp">
      <CardGlass>
        <CardRowGlass>
          <FieldGlass
            value={value}
            maxLength={80}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </CardRowGlass>
      </CardGlass>
      {!phone ? (
        <div className="g-form-actions">
          <ButtonGlass
            type="button"
            variant="primary"
            disabled={!value.trim()}
            onClick={onSave}
          >
            Save
          </ButtonGlass>
        </div>
      ) : null}
    </section>
  );
}

function PrivacyPage(
  args: SettingsLive & {
    pushNested: (page: NestedPage) => void;
  },
) {
  const { props } = args;
  return (
    <>
      <section className="g-grp">
        <CardGlass>
          <ToggleRow
            label="Start in Temporary Chat"
            subtitle="New chats aren't saved unless you turn this off in the chat."
            checked={props.preferences.temporaryByDefault}
            onCheckedChange={(next) =>
              args.patchPreferences({ temporaryByDefault: next })
            }
          />
          <PickMenu
            label="Keep Chats"
            value={retentionLabel(props.preferences.retentionDays)}
            options={[
              { value: "forever", label: "Forever" },
              { value: "90", label: "90 Days" },
              { value: "30", label: "30 Days" },
            ]}
            onPick={(value) =>
              args.patchPreferences({
                retentionDays:
                  value === "forever" ? null : (Number(value) as 30 | 90),
              })
            }
          />
        </CardGlass>
        <p className="g-ft">
          Older chats are deleted automatically. You can set a different period
          for a project or a single chat.
        </p>
      </section>
      <section className="g-grp">
        <CardGlass>
          <ToggleRow
            label={`Help Improve ${PRODUCT_NAME}`}
            subtitle="Your conversations are never used to train models unless this is on."
            checked={props.preferences.trainingOptIn}
            onCheckedChange={(next) =>
              args.patchPreferences({ trainingOptIn: next })
            }
          />
          <ToggleRow
            label="Product Analytics"
            subtitle="Share how features are used. Never includes messages."
            checked={props.preferences.telemetryEnabled}
            onCheckedChange={(next) =>
              args.patchPreferences({ telemetryEnabled: next })
            }
          />
        </CardGlass>
      </section>
      <section className="g-grp">
        <CardGlass>
          <CardRowGlass
            as="button"
            className="g-act"
            data-testid="export-data-button"
            onClick={props.onExportData}
          >
            Export Your Data
          </CardRowGlass>
        </CardGlass>
        <p className="g-ft">
          A JSON file with your chats, memory and settings.
        </p>
      </section>
      <section className="g-grp">
        <CardGlass>
          <GoRow
            label="Delete Account"
            testId="delete-account-button"
            destructive
            onClick={() => props.onDeleteAccount()}
          />
        </CardGlass>
        {args.anonymous ? (
          <p className="g-ft">Deletes this guest account and its chats.</p>
        ) : null}
      </section>
    </>
  );
}

function StatusPage(args: SettingsLive) {
  if (args.statusLoading) {
    return (
      <p className="g-ft" role="status">
        Loading platform status
      </p>
    );
  }
  if (args.statusError || !args.status) {
    return (
      <div className="g-empty" role="alert">
        <h3 className="t-t3">Couldn&apos;t load platform status</h3>
        <p className="t-sh g-sec">
          Something went wrong reaching the server. Check your connection and
          try again.
        </p>
      </div>
    );
  }
  const degraded = args.status.status === "degraded";
  const windowMinutes = Math.round(args.status.windowSeconds / 60);
  return (
    <div data-testid="platform-status">
      <div className="g-status-hero" data-status={args.status.status}>
        <h2 className="t-t3">
          {degraded ? "Some requests are failing" : "All systems operational"}
        </h2>
        <p className="t-sh g-sec">
          {degraded
            ? "We're seeing an elevated error rate on recent requests. You may hit failures or retries. We're on it."
            : "Recent requests are completing normally. There are no known platform issues right now."}
        </p>
      </div>
      <section className="g-grp">
        <CardGlass>
          <CardRowGlass>
            <span className="g-m">Time window</span>
            <span className="g-v">last {windowMinutes} min</span>
          </CardRowGlass>
          <CardRowGlass>
            <span className="g-m">Recent requests</span>
            <span className="g-v g-num">
              {args.status.sampleSize.toLocaleString()}
            </span>
          </CardRowGlass>
          <CardRowGlass>
            <span className="g-m">Errors</span>
            <span className="g-v g-num">
              {args.status.errorCount.toLocaleString()}
            </span>
          </CardRowGlass>
        </CardGlass>
      </section>
    </div>
  );
}
