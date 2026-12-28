"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useId,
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
import {
  glassLeaveAnchor,
  useSheetGlassPageHeader,
} from "@/components/ui/sheet-glass";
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

type AmountTarget = "monthly" | "chat" | "project";

type NamePageProps = {
  placeholder: string;
  initial: string;
  onSave: (value: string) => void;
};

type SettingsLive = {
  phone: boolean;
  anonymous: boolean;
  section: SectionId;
  setSection: (section: SectionId) => void;
  requestLeave: (go: () => void, anchor: HTMLElement | null) => boolean;
  askDiscard: (go: () => void, anchor: HTMLElement | null) => void;
  markUnsaved: (key: string, unsaved: boolean) => void;
  hasUnsaved: (key: string) => boolean;
  props: SettingsDialogProps;
  customDraft: string;
  setCustomDraft: (value: string) => void;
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
  const [customDraft, setCustomDraft] = useState(props.preferences.customInstructions);
  const [discardOpen, setDiscardOpen] = useState(false);
  // The control the question hangs from.
  const [discardAnchor, setDiscardAnchor] = useState<HTMLElement | null>(null);
  // Bumped when the wide section list changes, to start a fresh page stack.
  const [stackEpoch, setStackEpoch] = useState(0);
  const pendingLeave = useRef<(() => void) | null>(null);
  // Pages with input that leaving would lose.
  const unsavedRef = useRef(new Set<string>());
  const markUnsaved = useCallback((key: string, unsaved: boolean) => {
    if (unsaved) unsavedRef.current.add(key);
    else unsavedRef.current.delete(key);
  }, []);
  const hasUnsaved = useCallback((key: string) => unsavedRef.current.has(key), []);
  const onMemoryDirty = useCallback(
    (dirty: boolean) => markUnsaved("memory", dirty),
    [markUnsaved],
  );
  const onTemplatesDirty = useCallback(
    (dirty: boolean) => markUnsaved("templates", dirty),
    [markUnsaved],
  );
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

  // Safe to call again while the question is open: the latest `go` wins.
  const askDiscard = useCallback(
    (go: () => void, anchor: HTMLElement | null) => {
      pendingLeave.current = go;
      setDiscardAnchor(anchor);
      setDiscardOpen(true);
    },
    [],
  );

  // For leaving Settings or switching sections, which drops every page. False
  // means it is asking first.
  const requestLeave = (go: () => void, anchor: HTMLElement | null) => {
    if (
      unsavedRef.current.size === 0 &&
      customDraft === props.preferences.customInstructions
    ) {
      go();
      return true;
    }
    askDiscard(() => {
      setCustomDraft(props.preferences.customInstructions);
      unsavedRef.current.clear();
      go();
    }, anchor);
    return false;
  };

  const confirmDiscard = () => {
    const go = pendingLeave.current;
    pendingLeave.current = null;
    setDiscardOpen(false);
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
    setSection,
    requestLeave,
    askDiscard,
    markUnsaved,
    hasUnsaved,
    props,
    customDraft,
    setCustomDraft,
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
    onMemoryDirty,
    onTemplatesDirty,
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
        onOpenChange={(next, details) => {
          if (!next) {
            const left = requestLeave(
              () => props.onOpenChange(false),
              glassLeaveAnchor(details.event),
            );
            // Refusing stops the window playing its close animation while the
            // question is open.
            if (!left) details.cancel();
            return;
          }
          props.onOpenChange(next);
        }}
      >
        <DialogGlassContent
          className="g-set"
          size="l"
          sheet={phone}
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
                          onClick={(event) => {
                            const row = event.currentTarget;
                            if (item.id === "account" && anonymous) {
                              requestLeave(props.onRequestSignIn, row);
                              return;
                            }
                            requestLeave(() => {
                              setStackEpoch((epoch) => epoch + 1);
                              setSection(item.id);
                            }, row);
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
                <SheetGlassPages key={stackEpoch}>
                  <SheetGlassPage
                    title={phone ? "Settings" : sectionTitle(section)}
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
          anchor={discardAnchor}
          title="Discard Changes?"
          body="What you typed here hasn't been saved."
          action="Discard Changes"
          actionTestId="discard-settings-changes"
          cancel="Keep Editing"
          onConfirm={confirmDiscard}
        />
      </ConfirmGlass>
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

function sectionTitle(section: SectionId): string {
  const found = SECTIONS.flatMap((group) => group.items).find(
    (item) => item.id === section,
  );
  return found?.label ?? "Settings";
}

// The id of the header's Back button on every pushed page.
const BACK_TEST_ID = "settings-back-button";

function sectionPage(
  section: SectionId,
  live: Pick<SettingsLive, "askDiscard" | "hasUnsaved" | "markUnsaved">,
) {
  // Memory and Prompt Templates only report unsaved input, so ask for them
  // here. A page that sets its own onLeaveRequest replaces this one.
  const reported = section === "memory" || section === "templates";
  return (
    <SheetGlassPage
      title={sectionTitle(section)}
      backTestId={BACK_TEST_ID}
      onLeaveRequest={
        reported
          ? (leave, anchor) => {
              if (!live.hasUnsaved(section)) {
                leave();
                return;
              }
              live.askDiscard(() => {
                live.markUnsaved(section, false);
                leave();
              }, anchor);
            }
          : undefined
      }
    >
      <SectionBody section={section} />
    </SheetGlassPage>
  );
}

function amountPage(target: AmountTarget, projectId?: string) {
  return (
    <SheetGlassPage title="Custom Amount" backTestId={BACK_TEST_ID}>
      <AmountPage target={target} projectId={projectId} />
    </SheetGlassPage>
  );
}

function namePage(title: string, page: NamePageProps) {
  return (
    <SheetGlassPage title={title} backTestId={BACK_TEST_ID}>
      <NamePage {...page} />
    </SheetGlassPage>
  );
}

// Marks this page's input as lost on close, and asks before Back leaves it.
function useUnsavedGuard(
  unsaved: boolean,
): ((leave: () => void, anchor: HTMLElement | null) => void) | undefined {
  const { markUnsaved, askDiscard } = useSettingsLive();
  const key = useId();
  useLayoutEffect(() => {
    markUnsaved(key, unsaved);
    return () => markUnsaved(key, false);
  }, [key, markUnsaved, unsaved]);
  return unsaved ? askDiscard : undefined;
}

function SettingsPages() {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const { phone, anonymous, section, setSection, requestLeave, props } = args;
  const openedRef = useRef(false);

  useEffect(() => {
    if (!phone || openedRef.current) return;
    openedRef.current = true;
    if (section === "general" && !props.initialFocus && (props.initialTab ?? "general") === "general") {
      return;
    }
    pages.push(sectionPage(section, args));
    // Open a deep-linked section once when the phone sheet appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!phone) return <SectionBody section={section} />;

  return (
    <PhoneRoot
      anonymous={anonymous}
      props={props}
      installMode={args.installMode}
      openSection={(next) => {
        requestLeave(() => {
          setSection(next);
          pages.push(sectionPage(next, args));
        }, null);
      }}
    />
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

function SectionBody({ section }: { section: SectionId }) {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const { props } = args;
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
          onOpenProvider={(providerId) =>
            pages.push(
              <SheetGlassPage title="API Key" backTestId={BACK_TEST_ID}>
                <KeyPage providerId={providerId} />
              </SheetGlassPage>,
            )
          }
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
      return exhaustive;
    }
  }
}

function KeyPage({ providerId }: { providerId: string }) {
  const { props, markUnsaved, askDiscard } = useSettingsLive();
  const pages = useSheetGlassPages();
  const key = useId();
  const onDirtyChange = useCallback(
    (dirty: boolean) => markUnsaved(key, dirty),
    [key, markUnsaved],
  );
  return (
    <ByokFormGlass
      account={props.account}
      preferences={props.preferences}
      onAccountChange={props.onAccountChange}
      providerId={providerId}
      onDirtyChange={onDirtyChange}
      onAskDiscard={askDiscard}
      onSaved={pages.pop}
    />
  );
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

function UsagePage(args: SettingsLive) {
  const { props } = args;
  const pages = useSheetGlassPages();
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
          onCustom={() => pages.push(amountPage("monthly"))}
        />
        <BudgetMenu
          label="Limit per Chat"
          value={props.preferences.perConversationBudgetUsd}
          amounts={CHAT_AMOUNTS}
          empty="No Limit"
          onPick={(value) =>
            args.patchPreferences({ perConversationBudgetUsd: value })
          }
          onCustom={() => pages.push(amountPage("chat"))}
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
  target,
  projectId,
}: {
  target: AmountTarget;
  projectId?: string;
}) {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const { props } = args;
  const current =
    target === "monthly"
      ? props.preferences.monthlyBudgetUsd
      : target === "chat"
        ? props.preferences.perConversationBudgetUsd
        : args.projects.find((project) => project.id === projectId)
            ?.perConversationBudgetUsd;
  const [saved, setSaved] = useState(() =>
    current != null ? String(current) : "",
  );
  const [draft, setDraft] = useState(saved);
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
  useSheetGlassPageHeader({
    done: "Save",
    doneTestId: saveId,
    doneDisabled: !valid,
    onDone: () => {
      if (!valid) return;
      const value = draft.trim() === "" ? null : parsed;
      if (target === "monthly") props.onSaveBudget(value);
      if (target === "chat") {
        args.patchPreferences({ perConversationBudgetUsd: value });
      }
      if (target === "project" && projectId) {
        args.saveProject(projectId, { perConversationBudgetUsd: value });
      }
      setSaved(draft);
      pages.pop();
    },
    onLeaveRequest: useUnsavedGuard(draft !== saved),
  });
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
  const saved = args.props.preferences.customInstructions;
  const dirty = args.customDraft !== saved;
  useSheetGlassPageHeader({
    done: "Save",
    doneTestId: "custom-instructions-save",
    doneDisabled: !dirty,
    onDone: () => {
      args.props.onPreferencesChange({
        ...args.props.preferences,
        customInstructions: args.customDraft,
      });
    },
    // The draft lives above the page, so discarding has to reset it.
    onLeaveRequest: dirty
      ? (leave, anchor) =>
          args.askDiscard(() => {
            args.setCustomDraft(saved);
            leave();
          }, anchor)
      : undefined,
  });
  return (
    <InstructionsEditor
      value={args.customDraft}
      label="Custom instructions"
      testId="custom-instructions-input"
      helper="Added to every chat. A project can add its own after these. Up to 4,000 characters."
      onChange={args.setCustomDraft}
    />
  );
}

function ProjectInstructionsPage({ id }: { id: string }) {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const [saved, setSaved] = useState(
    () =>
      args.projects.find((project) => project.id === id)?.customInstructions ??
      "",
  );
  const [draft, setDraft] = useState(saved);
  const dirty = draft !== saved;
  useSheetGlassPageHeader({
    done: "Save",
    doneTestId: "project-instructions-save",
    doneDisabled: !dirty,
    onDone: () => {
      args.saveProject(id, {
        customInstructions: draft.trim().length > 0 ? draft : null,
      });
      setSaved(draft);
      pages.pop();
    },
    onLeaveRequest: useUnsavedGuard(dirty),
  });
  return (
    <InstructionsEditor
      value={draft}
      label="Project instructions"
      testId="project-instructions-input"
      helper="Added after your custom instructions in this project's chats. Up to 4,000 characters."
      onChange={setDraft}
    />
  );
}

function InstructionsEditor({
  value,
  label,
  testId,
  helper,
  onChange,
}: {
  value: string;
  label: string;
  testId: string;
  helper: string;
  onChange: (value: string) => void;
}) {
  return (
    <section className="g-grp">
      <CardGlass>
        <CardRowGlass>
          <FieldAreaGlass
            value={value}
            maxLength={CUSTOM_INSTRUCTIONS_LIMIT}
            rows={9}
            aria-label={label}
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
    </section>
  );
}

function CollectionsPage(args: SettingsLive) {
  const pages = useSheetGlassPages();
  return (
    <div data-testid="settings-projects-section">
      <section className="g-grp">
        <h3>Projects</h3>
        <CardGlass>
          {args.projects.map((project) => (
            <GoRow
              key={project.id}
              label={project.name}
              onClick={() =>
                pages.push(
                  <SheetGlassPage title="Project" backTestId={BACK_TEST_ID}>
                    <ProjectPage id={project.id} />
                  </SheetGlassPage>,
                )
              }
            />
          ))}
          <GoRow
            label="New Project"
            onClick={() =>
              pages.push(
                namePage("New Project", {
                  placeholder: "Project name",
                  initial: "",
                  onSave: (name) => {
                    void createProject({ name }).then((project) => {
                      args.setProjects((current) => [...current, project]);
                    });
                  },
                }),
              )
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
              onClick={() =>
                pages.push(
                  <SheetGlassPage title="Tag" backTestId={BACK_TEST_ID}>
                    <TagPage id={tag.id} />
                  </SheetGlassPage>,
                )
              }
            />
          ))}
          <GoRow
            label="New Tag"
            onClick={() =>
              pages.push(
                namePage("New Tag", {
                  placeholder: "Tag name",
                  initial: "",
                  onSave: (name) => {
                    void createTag({ name }).then((tag) => {
                      args.setTags((current) => [...current, tag]);
                    });
                  },
                }),
              )
            }
          />
        </CardGlass>
      </section>
    </div>
  );
}

function ProjectPage({ id }: { id: string }) {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const project = args.projects.find((item) => item.id === id);
  if (!project) return <p className="g-ft">This project is gone.</p>;
  const onSave = args.saveProject;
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
            onCustom={() => pages.push(amountPage("project", project.id))}
          />
        </CardGlass>
      </section>
      <section className="g-grp">
        <CardGlass>
          <GoRow
            label="Project Instructions"
            value={project.customInstructions ? "On" : "Off"}
            onClick={() =>
              pages.push(
                <SheetGlassPage
                  title="Project Instructions"
                  backTestId={BACK_TEST_ID}
                >
                  <ProjectInstructionsPage id={project.id} />
                </SheetGlassPage>,
              )
            }
          />
        </CardGlass>
        <p className="g-ft">Added after your custom instructions.</p>
      </section>
      <section className="g-grp">
        <CardGlass>
          <GoRow
            label="Rename Project"
            onClick={() =>
              pages.push(
                namePage("Rename Project", {
                  placeholder: "Project name",
                  initial: project.name,
                  onSave: (name) => args.saveProject(project.id, { name }),
                }),
              )
            }
          />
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
              onConfirm={() => {
                void deleteProject(project.id).then(() => {
                  args.setProjects((current) =>
                    current.filter((item) => item.id !== project.id),
                  );
                  pages.pop();
                });
              }}
            />
          </ConfirmGlass>
        </CardGlass>
      </section>
      <span hidden data-testid="project-settings-select" />
    </div>
  );
}

function TagPage({ id }: { id: string }) {
  const args = useSettingsLive();
  const pages = useSheetGlassPages();
  const tag = args.tags.find((item) => item.id === id);
  if (!tag) return <p className="g-ft">This tag is gone.</p>;
  return (
    <section className="g-grp">
      <CardGlass>
        <GoRow
          label="Rename"
          onClick={() =>
            pages.push(
              namePage("Rename Tag", {
                placeholder: "Tag name",
                initial: tag.name,
                onSave: (name) => {
                  void updateTag(tag.id, { name }).then((next) => {
                    args.setTags((current) =>
                      current.map((item) => (item.id === tag.id ? next : item)),
                    );
                  });
                },
              }),
            )
          }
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
                pages.pop();
              });
            }}
          />
        </ConfirmGlass>
      </CardGlass>
    </section>
  );
}

function NamePage({ placeholder, initial, onSave }: NamePageProps) {
  const pages = useSheetGlassPages();
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  useSheetGlassPageHeader({
    done: "Save",
    doneDisabled: !value.trim(),
    onDone: () => {
      const next = value.trim();
      if (!next) return;
      onSave(next);
      setSaved(value);
      pages.pop();
    },
    onLeaveRequest: useUnsavedGuard(value !== saved),
  });
  return (
    <section className="g-grp">
      <CardGlass>
        <CardRowGlass>
          <FieldGlass
            value={value}
            maxLength={80}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(event) => setValue(event.currentTarget.value)}
          />
        </CardRowGlass>
      </CardGlass>
    </section>
  );
}

function PrivacyPage(args: SettingsLive) {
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
