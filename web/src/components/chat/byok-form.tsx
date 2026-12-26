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
import { Key, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { showToast } from "@/components/ui/toast";
import { deleteByok, putByok } from "@/lib/apiClient";
import { ApiError, ApiNetworkError } from "@/lib/apiClient";
import {
  isAnonymousAccount,
  type AccountInfo,
  type ByokKeyStatus,
  type UserPreferences,
} from "@/lib/types";
import { reportTelemetry } from "@/lib/telemetry";

// Surface providers as user-facing labels; the canonical id list
// is not yet exported from `lib/`, so the form hardcodes the MVP providers with
// the same ids the gateway accepts. Replace with a registry import once one
// lands.
type ProviderChoice = { id: string; label: string; placeholder: string };

const PROVIDERS: ReadonlyArray<ProviderChoice> = [
  { id: "deepseek", label: "DeepSeek", placeholder: "sk-deepseek-..." },
  { id: "anthropic", label: "Anthropic", placeholder: "sk-ant-..." },
  { id: "openai", label: "OpenAI", placeholder: "sk-..." },
];

function providerChoicesForAccount(account: AccountInfo): ProviderChoice[] {
  const choices = new Map<string, ProviderChoice>();
  for (const provider of PROVIDERS) choices.set(provider.id, provider);
  for (const key of account.byokKeys ?? []) {
    if (!choices.has(key.providerId)) {
      choices.set(key.providerId, {
        id: key.providerId,
        label: key.providerLabel,
        placeholder: "API key",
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

export interface ByokFormProps {
  account: AccountInfo;
  preferences: Pick<UserPreferences, "telemetryEnabled">;
  onAccountChange: (next: AccountInfo) => void | Promise<void>;
  // Anonymous sessions can't store keys; this opens the auth dialog so the
  // guest can sign in without leaving Settings to hunt for the account menu.
  onRequestSignIn?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function ByokForm({
  account,
  preferences,
  onAccountChange,
  onRequestSignIn,
  onDirtyChange,
}: ByokFormProps): JSX.Element {
  const providerId = useId();
  const keyId = useId();
  const [provider, setProvider] = useState<string>(PROVIDERS[0]!.id);
  const [apiKey, setApiKey] = useState("");
  useEffect(() => {
    onDirtyChange?.(apiKey.trim().length > 0);
  }, [apiKey, onDirtyChange]);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const reportedOpenKeysRef = useRef<Set<string>>(new Set());

  const anonymous = isAnonymousAccount(account);
  const providerChoices = useMemo(
    () => providerChoicesForAccount(account),
    [account],
  );
  const currentProvider =
    providerChoices.find((p) => p.id === provider) ??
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

  const reset = () => {
    setApiKey("");
    setEditing(false);
    setConfirmingDelete(false);
  };

  const reportByokFormOpened = useCallback((action: "add" | "replace"): void => {
    const key = `${currentProvider.id}:${action}`;
    if (reportedOpenKeysRef.current.has(key)) return;
    reportedOpenKeysRef.current.add(key);
    reportTelemetry(preferences, "byok.form_opened", {
      providerId: currentProvider.id,
      action,
    });
  }, [currentProvider.id, preferences]);

  useEffect(() => {
    if (!showKeyRow) return;
    const action = hasKeyForProvider ? "replace" : "add";
    reportByokFormOpened(action);
  }, [hasKeyForProvider, reportByokFormOpened, showKeyRow]);

  const handleReportError = (cause: unknown, fallbackTitle: string) => {
    const title =
      cause instanceof ApiError ? cause.title : fallbackTitle;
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
      <div className="space-y-3">
        <p className="ui-body text-muted-foreground">
          Sign in to bring your own API key. Guest sessions can&apos;t store
          provider credentials.
        </p>
        {onRequestSignIn ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onRequestSignIn}
            className="rounded-full"
          >
            <Key aria-hidden className="size-3.5" />
            <span>Sign in to add a key</span>
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* iOS inset-grouped card: Provider + API-key as two rows inside one
          `glass-clear` surface with a hairline `border-t` separator between
          them (none above the first row). `overflow-hidden rounded-2xl` clips
          the field corners to the card. Labels sit above each field within the
          row; the controls themselves are bare (no per-field surface) so the
          card is the only material — same grouping language as the welcome
          list. */}
      <div className="glass-clear overflow-hidden rounded-2xl">
        <div className="space-y-1.5 px-3.5 py-3">
          <Label htmlFor={providerId}>Provider</Label>
          <NativeSelect
            id={providerId}
            icon={false}
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value);
              reset();
            }}
            // h-11 = 44pt, the iOS minimum touch target (was h-9/36px). The
            // field is transparent (`bg-transparent`) because the card behind
            // it is the surface now. ps-2.5 drops the primitive ps-3, which
            // padding-inline does not.
            selectClassName="h-11 rounded-xl border-0 bg-transparent px-2.5 ps-2.5 focus-visible:shadow-[var(--focus-ring)]"
          >
            {providerChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </NativeSelect>
        </div>

        {showKeyRow ? (
          <div className="space-y-1.5 border-t border-border/60 px-3.5 py-3">
            <Label htmlFor={keyId}>API key</Label>
            <div className="relative">
              <Input
                id={keyId}
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={currentProvider.placeholder}
                // h-11 = 44pt (was h-9). Transparent against the card surface;
                // right padding leaves room for the clear button. The password
                // hardening (autoComplete/autoCorrect/spellCheck off) is kept.
                className="h-11 border-0 bg-transparent font-mono placeholder:font-sans pl-2.5 pr-12 md:pr-10"
              />
              {apiKey.length > 0 ? (
                <Button
                  variant="plain"
                  size="bare"
                  type="button"
                  onClick={() => setApiKey("")}
                  aria-label="Clear API key"
                  // Centered in the 44px row; size-11 on mobile meets the touch
                  // floor; size-9 on desktop keeps the icon compact.
                  className="absolute right-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground [@media(hover:none)]:size-11"
                >
                  <X aria-hidden className="size-3.5" />
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {hasKeyForProvider && !editing ? (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 ui-caption text-muted-foreground">
            <Key aria-hidden className="size-3.5 shrink-0" />
            <span>
              {keyUsable
                ? `Billed to your ${currentProvider.label} key`
                : `${currentProvider.label} key saved but not currently usable`}
              {currentKey?.maskedKey ? (
                <>
                  {" "}
                  <span className="font-mono text-foreground">
                    {currentKey.maskedKey}
                  </span>
                </>
              ) : null}
            </span>
          </p>
          {confirmingDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="ui-caption text-muted-foreground">
                Remove this key? Future requests revert to platform credits.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmingDelete(false)}
                disabled={removing}
                className="rounded-full"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleDelete}
                disabled={removing}
                className="rounded-full"
              >
                {removing ? "Removing..." : "Remove key"}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setEditing(true);
                  reportByokFormOpened("replace");
                }}
                className="rounded-full"
              >
                Replace key
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmingDelete(true)}
                className="rounded-full"
              >
                Remove key
              </Button>
            </div>
          )}
        </div>
      ) : null}

      {/* The key field itself now lives in the inset-grouped card above; what
          remains here is the help text and the Save/Cancel actions, gated on
          the same `showKeyRow` so they appear together with the field. */}
      {showKeyRow ? (
        <div className="space-y-2">
          <p className="ui-caption text-muted-foreground">
            Stored encrypted server-side; never sent to other providers.
          </p>
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={reset}
                disabled={saving}
                className="rounded-full"
              >
                Cancel
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={saving || apiKey.trim().length === 0}
              className="rounded-full"
            >
              {saving ? "Saving..." : hasKeyForProvider ? "Save new key" : "Add key"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
