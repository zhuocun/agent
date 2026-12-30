"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import { ChevronRight, Key, X } from "lucide-react";

import { ButtonGlass } from "@/components/ui/button-glass";
import { CardGlass, CardRowGlass } from "@/components/ui/card-glass";
import {
  ConfirmGlass,
  ConfirmGlassContent,
  ConfirmGlassTrigger,
} from "@/components/ui/confirm-glass";
import { FieldGlass } from "@/components/ui/field-glass";
import { useSheetGlassPageHeader } from "@/components/ui/sheet-glass";
import { showToast } from "@/components/ui/toast";
import { ApiError, ApiNetworkError, deleteByok, putByok } from "@/lib/apiClient";
import { PRODUCT_NAME } from "@/lib/brand";
import { reportTelemetry } from "@/lib/telemetry";
import {
  isAnonymousAccount,
  type AccountInfo,
  type ByokKeyStatus,
  type UserPreferences,
} from "@/lib/types";

import "@/components/chat/settings-glass.css";

type ProviderChoice = { id: string; label: string };

const PROVIDERS: ReadonlyArray<ProviderChoice> = [
  { id: "deepseek", label: "DeepSeek" },
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
];

function providerChoicesForAccount(account: AccountInfo): ProviderChoice[] {
  const choices = new Map<string, ProviderChoice>();
  for (const provider of PROVIDERS) choices.set(provider.id, provider);
  for (const key of account.byokKeys ?? []) {
    if (!choices.has(key.providerId)) {
      choices.set(key.providerId, {
        id: key.providerId,
        label: key.providerLabel,
      });
    }
  }
  return Array.from(choices.values());
}

function keyStatusForProvider(
  account: AccountInfo,
  providerId: string,
  providerLabel: string,
): ByokKeyStatus | undefined {
  if (account.byokKeys) {
    return account.byokKeys.find((key) => key.providerId === providerId);
  }
  if (!account.byokEnabled) return undefined;
  return {
    providerId,
    providerLabel,
    maskedKey: account.byokMaskedKey ?? "",
    usable: true,
  };
}

// The key page's header: Save while the field shows, and a question before
// Back drops a typed key.
function KeyPageHeader({
  save,
  saving,
  dirty,
  onAskDiscard,
}: {
  save: (() => void) | null;
  saving: boolean;
  dirty: boolean;
  onAskDiscard?: (leave: () => void, anchor: HTMLElement | null) => void;
}) {
  useSheetGlassPageHeader({
    done: save ? "Save" : undefined,
    doneTestId: "byok-key-save",
    doneDisabled: saving || !dirty,
    onDone: save ?? undefined,
    onLeaveRequest: dirty ? onAskDiscard : undefined,
  });
  return null;
}

// Without `providerId` this is the provider list. With it, the page for one
// key, which has to be a sheet page: Save is in the sheet's header.
export interface ByokFormGlassProps {
  account: AccountInfo;
  preferences: Pick<UserPreferences, "telemetryEnabled">;
  onAccountChange: (next: AccountInfo) => void | Promise<void>;
  onRequestSignIn?: () => void;
  providerId?: string;
  onOpenProvider?: (providerId: string, providerLabel: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onAskDiscard?: (leave: () => void, anchor: HTMLElement | null) => void;
  onSaved?: () => void;
  onRemoved?: () => void;
}

export function ByokFormGlass({
  account,
  preferences,
  onAccountChange,
  onRequestSignIn,
  providerId: focusedProviderId,
  onOpenProvider,
  onDirtyChange,
  onAskDiscard,
  onSaved,
  onRemoved,
}: ByokFormGlassProps): JSX.Element {
  const keyFieldId = useId();
  const [provider] = useState<string>(
    focusedProviderId ?? PROVIDERS[0]!.id,
  );
  const [apiKey, setApiKey] = useState("");
  const dirty = apiKey.trim().length > 0;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const reportedOpenKeysRef = useRef<Set<string>>(new Set());

  const anonymous = isAnonymousAccount(account);
  const providerChoices = useMemo(
    () => providerChoicesForAccount(account),
    [account],
  );
  const currentProvider =
    providerChoices.find((choice) => choice.id === provider) ??
    providerChoices[0] ??
    PROVIDERS[0]!;
  const currentKey = keyStatusForProvider(
    account,
    currentProvider.id,
    currentProvider.label,
  );
  const hasKeyForProvider = currentKey !== undefined;
  const keyUsable = currentKey?.usable !== false;
  const showKeyRow = !hasKeyForProvider || editing;
  const listMode = !focusedProviderId;

  const reset = () => {
    setApiKey("");
    setEditing(false);
  };

  const reportByokFormOpened = useCallback(
    (action: "add" | "replace"): void => {
      const key = `${currentProvider.id}:${action}`;
      if (reportedOpenKeysRef.current.has(key)) return;
      reportedOpenKeysRef.current.add(key);
      reportTelemetry(preferences, "byok.form_opened", {
        providerId: currentProvider.id,
        action,
      });
    },
    [currentProvider.id, preferences],
  );

  useEffect(() => {
    if (listMode || !showKeyRow) return;
    const action = hasKeyForProvider ? "replace" : "add";
    reportByokFormOpened(action);
  }, [hasKeyForProvider, listMode, reportByokFormOpened, showKeyRow]);

  const handleReportError = (cause: unknown, fallbackTitle: string) => {
    const title = cause instanceof ApiError ? cause.title : fallbackTitle;
    const body =
      cause instanceof ApiError
        ? cause.body
        : cause instanceof ApiNetworkError
          ? cause.message
          : undefined;
    showToast({ severity: "error", title, body });
  };

  const handleSave = async () => {
    const trimmed = apiKey.trim();
    if (trimmed.length === 0) return;
    setSaving(true);
    try {
      const next = await putByok({ provider, apiKey: trimmed });
      await onAccountChange(next);
      reportTelemetry(preferences, "byok.saved", {
        providerId: provider,
        result: "success",
      });
      reset();
      onSaved?.();
      showToast({
        severity: "success",
        title: "Key saved",
        body: `${currentProvider.label} requests can bill to your key when that provider is selected.`,
      });
    } catch (cause) {
      reportTelemetry(preferences, "byok.saved", {
        providerId: provider,
        result: "error",
      });
      handleReportError(cause, "Couldn't save key");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setRemoving(true);
    try {
      const next = await deleteByok(provider);
      await onAccountChange(next);
      reportTelemetry(preferences, "byok.deleted", {
        providerId: provider,
        result: "success",
      });
      reset();
      onRemoved?.();
      showToast({
        severity: "success",
        title: "Key removed",
        body: `${currentProvider.label} requests revert to platform credits.`,
      });
    } catch (cause) {
      reportTelemetry(preferences, "byok.deleted", {
        providerId: provider,
        result: "error",
      });
      handleReportError(cause, "Couldn't remove key");
    } finally {
      setRemoving(false);
    }
  };

  if (anonymous) {
    return (
      <div className="g-empty" data-glass-mount="byok-form-glass">
        <Key aria-hidden size={24} />
        <h3 className="t-t3">Sign In to Add Keys</h3>
        <p className="t-sh g-sec">
          Keys are saved to your account, so guests can’t add them.
        </p>
        {onRequestSignIn ? (
          <ButtonGlass
            type="button"
            variant="primary"
            onClick={onRequestSignIn}
          >
            Sign In or Create Account
          </ButtonGlass>
        ) : null}
      </div>
    );
  }

  if (listMode) {
    return (
      <section className="g-grp" data-glass-mount="byok-form-glass">
        <CardGlass>
          {providerChoices.map((choice) => {
            const status = keyStatusForProvider(
              account,
              choice.id,
              choice.label,
            );
            return (
              <CardRowGlass
                key={choice.id}
                as="button"
                data-testid={`byok-provider-${choice.id}`}
                onClick={() => onOpenProvider?.(choice.id, choice.label)}
              >
                <span className="g-m">
                  <span className="t-bd" style={{ display: "block" }}>
                    {choice.label}
                  </span>
                  <span className="t-fn g-sec" style={{ display: "block" }}>
                    {status?.maskedKey ? status.maskedKey : "Not set"}
                  </span>
                </span>
                {status ? (
                  <span className="g-v">
                    {status.usable === false ? "Not currently usable" : "In use"}
                  </span>
                ) : null}
                <ChevronRight aria-hidden className="g-chev" size={18} />
              </CardRowGlass>
            );
          })}
        </CardGlass>
        <p className="g-ft">
          Encrypted on {PRODUCT_NAME}&apos;s servers and never sent to other
          providers. Messages on your key are billed by that provider. If a model
          fails, another may answer, on your key or on your monthly limit. The
          answer says so.
        </p>
      </section>
    );
  }

  return (
    <div className="g-byok-detail" data-glass-mount="byok-form-glass">
      <KeyPageHeader
        save={showKeyRow ? () => void handleSave() : null}
        saving={saving}
        dirty={apiKey.trim().length > 0}
        onAskDiscard={onAskDiscard}
      />
      {hasKeyForProvider && !editing ? (
        <section className="g-grp">
          <CardGlass>
            <CardRowGlass>
              <span className="g-m">Current Key</span>
              <span className="g-v g-num">{currentKey?.maskedKey}</span>
            </CardRowGlass>
            <CardRowGlass
              as="button"
              className="g-act"
              onClick={() => {
                setEditing(true);
                reportByokFormOpened("replace");
              }}
            >
              Replace Key
            </CardRowGlass>
            <ConfirmGlass>
              <ConfirmGlassTrigger
                render={
                  <button type="button" className="g-row g-row-red">
                    Remove Key
                  </button>
                }
              />
              <ConfirmGlassContent
                title="Remove this key?"
                body="Future requests use platform credits instead."
                action="Remove Key"
                onConfirm={() => {
                  if (!removing) void handleDelete();
                }}
              />
            </ConfirmGlass>
          </CardGlass>
          <p className="g-ft">
            {keyUsable
              ? `Billed to your ${currentProvider.label} key`
              : `${currentProvider.label} key saved but not currently usable`}
          </p>
        </section>
      ) : null}

      {showKeyRow ? (
        <section className="g-grp">
          <CardGlass>
            <CardRowGlass>
              <FieldGlass
                id={keyFieldId}
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.currentTarget.value)}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={
                  hasKeyForProvider
                    ? "Paste a new key to replace it"
                    : "Paste your key"
                }
                aria-label="API key"
              />
              {apiKey.length > 0 ? (
                <button
                  type="button"
                  className="g-ibtn"
                  aria-label="Clear API key"
                  onClick={() => setApiKey("")}
                >
                  <X aria-hidden size={16} />
                </button>
              ) : null}
            </CardRowGlass>
          </CardGlass>
          <p className="g-ft">
            Encrypted on {PRODUCT_NAME}&apos;s servers. {PRODUCT_NAME} shows only
            the last four characters after you save.
          </p>
        </section>
      ) : null}
    </div>
  );
}
