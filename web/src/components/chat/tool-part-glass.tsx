"use client";

import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from "react";

import type { ToolPartView } from "@/components/chat/tool-part";
import { ButtonGlass } from "@/components/ui/button-glass";
import { FieldAreaGlass } from "@/components/ui/field-glass";
import { handOffFocus } from "@/components/chat/answer-focus-glass";
import { formatUsdMeter } from "@/lib/money";
import type { JsonValue, MessagePart, ToolRunStatus } from "@/lib/types";

import "@/styles/glass-area-d.css";

const PLAN_APPROVAL_TOOL_NAME = "agentic_plan_approval";
const PLAN_CLARIFY_TOOL_NAME = "agentic_plan_clarify";

interface PlanApprovalInput {
  plan: string[];
  estimatedCostUsd: number | null;
  capUsd: number | null;
}

function parsePlanApprovalInput(
  input: Record<string, JsonValue> | undefined,
): PlanApprovalInput | null {
  if (!input || !Array.isArray(input.plan)) return null;
  const plan = input.plan.filter((step): step is string => typeof step === "string");
  if (plan.length === 0) return null;
  return {
    plan,
    estimatedCostUsd:
      typeof input.estimatedCostUsd === "number" ? input.estimatedCostUsd : null,
    capUsd: typeof input.capUsd === "number" ? input.capUsd : null,
  };
}

interface PlanClarifyInput {
  questions: string[];
}

function isPlanTool(name: string): boolean {
  return name === PLAN_APPROVAL_TOOL_NAME || name === PLAN_CLARIFY_TOOL_NAME;
}

function isAnswered(approvalState: string | undefined): boolean {
  return approvalState === "approved" || approvalState === "rejected";
}

// Stands in for an answered plan or question card when its message holds
// nothing else. The next answer hides the whole row (glass-area-d.css), so the
// line shows only when nothing followed, such as after an early Stop.
export function PlanGateNote({
  parts,
  status,
  blocked,
}: {
  parts: readonly MessagePart[];
  status?: string | null;
  // Something outside the parts needs the row: an error or a notice.
  blocked?: boolean;
}) {
  if (status !== "awaiting_approval" || blocked) return null;
  let answered: Extract<MessagePart, { type: "tool_call" }> | null = null;
  for (const part of parts) {
    switch (part.type) {
      case "tool_call":
        if (!isPlanTool(part.name) || !isAnswered(part.approvalState)) {
          return null;
        }
        answered = part;
        break;
      case "tool_result":
        if (!isPlanTool(part.name)) return null;
        break;
      case "subagent":
        if (part.role !== "orchestrator" || part.outcome === "failed") {
          return null;
        }
        break;
      case "text":
        if (part.text.trim()) return null;
        break;
      case "reasoning":
      case "status":
        if (!part.subagentId) return null;
        break;
      case "agentic_run_summary":
        if (part.budgetHalted) return null;
        break;
      default:
        return null;
    }
  }
  if (!answered) return null;
  const approved = answered.approvalState === "approved";
  const line =
    answered.name === PLAN_CLARIFY_TOOL_NAME
      ? approved
        ? "Questions answered."
        : "Research skipped."
      : approved
        ? "Plan approved."
        : "Research declined.";
  return (
    <p className="g-d-lead" data-testid="plan-gate-note" tabIndex={-1}>
      {line}
    </p>
  );
}

function parsePlanClarifyInput(
  input: Record<string, JsonValue> | undefined,
): PlanClarifyInput | null {
  if (!input || !Array.isArray(input.questions)) return null;
  const questions = input.questions.filter(
    (q): q is string => typeof q === "string" && q.trim().length > 0,
  );
  if (questions.length === 0) return null;
  return { questions };
}

const RESERVED_TOOL_KEYS = new Set([
  "_agenticContinuation",
  "_approvalClaimId",
  "plannerCostUsd",
  "planner_cost_usd",
  "actualCostUsd",
  "actual_cost_usd",
  "pausedWorkerCostUsd",
  "paused_worker_cost_usd",
]);

function stripReservedToolKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripReservedToolKeys);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (RESERVED_TOOL_KEYS.has(key)) continue;
      out[key] = stripReservedToolKeys(child);
    }
    return out;
  }
  return value;
}

function previewJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const cleaned = stripReservedToolKeys(value);
  const rendered =
    typeof cleaned === "string" ? cleaned : JSON.stringify(cleaned, null, 0);
  if (!rendered) return null;
  return rendered.length > 180 ? `${rendered.slice(0, 177)}...` : rendered;
}

function humanizeName(name: string): string {
  return name
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function inputPairs(
  input: Record<string, JsonValue> | undefined,
): Array<[string, string]> {
  if (!input) return [];
  const cleaned = stripReservedToolKeys(input);
  if (!cleaned || typeof cleaned !== "object" || Array.isArray(cleaned)) return [];
  return Object.entries(cleaned as Record<string, unknown>).map(([key, value]) => [
    humanizeName(key),
    typeof value === "string" ? value : JSON.stringify(value),
  ]);
}

function statusLabel(status: ToolRunStatus): string {
  switch (status) {
    case "awaiting_approval":
      return "Needs approval";
    case "running":
      return "Running";
    case "succeeded":
      return "Complete";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    case "pending":
      return "Pending";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function ToolPartViewGlass({
  current: Current,
  part,
  onDecision,
  embedded = false,
}: ComponentProps<typeof ToolPartView> & {
  current?: ComponentType<ComponentProps<typeof ToolPartView>>;
}) {
  void Current;
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [approvalControlsShown, setApprovalControlsShown] = useState(false);
  const isResult = part.type === "tool_result";
  const status = part.status ?? (isResult ? "succeeded" : "pending");
  const approvalState = part.approvalState ?? "not_required";
  const label = part.label ?? humanizeName(part.name);
  const planApproval =
    part.type === "tool_call" && part.name === PLAN_APPROVAL_TOOL_NAME
      ? parsePlanApprovalInput(part.input)
      : null;
  const planClarify =
    part.type === "tool_call" && part.name === PLAN_CLARIFY_TOOL_NAME
      ? parsePlanClarifyInput(part.input)
      : null;
  const showApprovalControls =
    part.type === "tool_call" &&
    status === "awaiting_approval" &&
    approvalState === "pending" &&
    onDecision !== undefined;
  if (showApprovalControls !== approvalControlsShown) {
    setApprovalControlsShown(showApprovalControls);
    if (showApprovalControls) setDecisionBusy(false);
  }
  const toolCallId = part.type === "tool_call" ? part.id : undefined;
  const testId = isResult ? "tool-result-part" : "tool-call-part";

  // An answered plan or question leaves the conversation: what it led to
  // follows. A failed resume sets it back to pending, which shows it again.
  if (
    isPlanTool(part.name) &&
    (part.type === "tool_result" || isAnswered(part.approvalState))
  ) {
    return null;
  }

  if (planClarify) {
    return (
      <div
        data-testid={testId}
        className="g-d-block g-d-clar"
        role="group"
        aria-label="A few questions before the research"
      >
        <span hidden data-glass-mount="tool-part-glass" />
        {showApprovalControls && toolCallId && onDecision ? (
          <PlanClarifyForm
            questions={planClarify.questions}
            toolCallId={toolCallId}
            busy={decisionBusy}
            onBusy={setDecisionBusy}
            onDecision={onDecision}
          />
        ) : (
          <PlanClarifyDetail input={planClarify} />
        )}
      </div>
    );
  }

  if (planApproval) {
    return (
      <div
        data-testid={testId}
        className="g-d-block"
        role="group"
        aria-label="Review research plan"
      >
        <span hidden data-glass-mount="tool-part-glass" />
        <h2>Review the research plan</h2>
        <PlanApprovalDetail input={planApproval} />
        {showApprovalControls && toolCallId && onDecision ? (
          <div className="g-d-btns" onClickCapture={handOffFocus}>
            <ButtonGlass
              type="button"
              disabled={decisionBusy}
              data-testid="tool-deny"
              onClick={() => {
                setDecisionBusy(true);
                onDecision({ toolCallId, decision: "deny" });
              }}
            >
              Deny
            </ButtonGlass>
            <ButtonGlass
              type="button"
              variant="primary"
              disabled={decisionBusy}
              data-testid="tool-approve"
              onClick={() => {
                setDecisionBusy(true);
                onDecision({ toolCallId, decision: "approve" });
              }}
            >
              Approve
            </ButtonGlass>
          </div>
        ) : null}
      </div>
    );
  }

  if (showApprovalControls && toolCallId && onDecision) {
    const pairs = part.type === "tool_call" ? inputPairs(part.input) : [];
    return (
      <div
        data-testid={testId}
        className="g-d-block"
        role="group"
        aria-label={`${label} needs approval`}
      >
        <span hidden data-glass-mount="tool-part-glass" />
        <h2>{label}?</h2>
        <p className="g-d-lead">Nothing is created until you approve.</p>
        {pairs.length > 0 ? (
          <div className="g-d-kv">
            {pairs.map(([key, value]) => (
              <span key={key} style={{ display: "contents" }}>
                <span className="k">{key}</span>
                <span className="v">{value}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div className="g-d-btns" onClickCapture={handOffFocus}>
          <ButtonGlass
            type="button"
            disabled={decisionBusy}
            data-testid="tool-deny"
            onClick={() => {
              setDecisionBusy(true);
              onDecision({ toolCallId, decision: "deny" });
            }}
          >
            Deny
          </ButtonGlass>
          <ButtonGlass
            type="button"
            variant="primary"
            disabled={decisionBusy}
            data-testid="tool-approve"
            onClick={() => {
              setDecisionBusy(true);
              onDecision({
                toolCallId,
                decision: "approve",
              });
            }}
          >
            Approve
          </ButtonGlass>
        </div>
      </div>
    );
  }

  const detail =
    part.type === "tool_call"
      ? previewJson(part.input)
      : part.error ?? part.summary ?? previewJson(part.output);
  const outcome =
    approvalState === "approved"
      ? "Approved by you. Complete."
      : approvalState === "rejected"
        ? "Denied by you. Nothing was created."
        : statusLabel(status);

  return (
    <div data-testid={testId} className={embedded ? "g-d-line" : "g-d-line"}>
      <span hidden data-glass-mount="tool-part-glass" />
      <b>{label}</b>
      {detail ? <span>{detail}</span> : null}
      <span>{outcome}</span>
    </div>
  );
}

function PlanApprovalDetail({ input }: { input: PlanApprovalInput }) {
  const showEstimate = input.estimatedCostUsd !== null;
  const showCap = input.capUsd !== null;
  return (
    <div data-testid="plan-approval-detail">
      {showEstimate || showCap ? (
        <p className="g-d-lead" data-testid="plan-approval-cost">
          {showEstimate
            ? `Estimated ${formatUsdMeter(input.estimatedCostUsd!)}.`
            : null}
          {showCap
            ? `${showEstimate ? " " : ""}The run stops at ${formatUsdMeter(input.capUsd!)}.`
            : null}
        </p>
      ) : null}
      <ol className="g-d-plan">
        {input.plan.map((step, idx) => (
          <li key={idx}>{step}</li>
        ))}
      </ol>
    </div>
  );
}

function PlanClarifyDetail({ input }: { input: PlanClarifyInput }) {
  return (
    <div data-testid="plan-clarify-detail">
      <h2>A few questions first</h2>
      <p className="g-d-lead">
        Answer the ones that matter. You can leave any of them empty.
      </p>
      <ol className="g-d-plan">
        {input.questions.map((question, idx) => (
          <li key={idx}>{question}</li>
        ))}
      </ol>
    </div>
  );
}

function PlanClarifyForm({
  questions,
  toolCallId,
  busy,
  onBusy,
  onDecision,
}: {
  questions: string[];
  toolCallId: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onDecision: (d: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  }) => void;
}) {
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const maxAnswerChars = 2000;
  const rootRef = useRef<HTMLDivElement>(null);

  // Start in the first answer, unless the person is in the middle of typing.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      const typing =
        ((active instanceof HTMLTextAreaElement ||
          active instanceof HTMLInputElement) &&
          active.value !== "") ||
        (active instanceof HTMLElement && active.isContentEditable);
      if (!typing) rootRef.current?.querySelector("textarea")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div data-testid="plan-clarify-detail" ref={rootRef}>
      <h2>A few questions first</h2>
      <p className="g-d-lead">
        Answer the ones that matter. You can leave any of them empty.
      </p>
      {questions.map((question, idx) => (
        <label key={idx}>
          <span>{question}</span>
          <FieldAreaGlass
            id={`plan-clarify-answer-${idx}`}
            data-testid={`plan-clarify-answer-${idx}`}
            outline="always"
            value={answers[idx] ?? ""}
            onChange={(e) => {
              const next = [...answers];
              next[idx] = e.target.value.slice(0, maxAnswerChars);
              setAnswers(next);
              const field = e.target;
              field.style.height = "auto";
              field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
            }}
            rows={1}
            maxLength={maxAnswerChars}
            placeholder="Optional"
          />
        </label>
      ))}
      <div className="g-d-btns" onClickCapture={handOffFocus}>
        <ButtonGlass
          type="button"
          disabled={busy}
          data-testid="tool-deny"
          onClick={() => {
            onBusy(true);
            onDecision({ toolCallId, decision: "deny" });
          }}
        >
          Skip Research
        </ButtonGlass>
        <ButtonGlass
          type="button"
          variant="primary"
          disabled={busy}
          data-testid="tool-approve"
          onClick={() => {
            onBusy(true);
            onDecision({
              toolCallId,
              decision: "approve",
              editedInput: {
                answers: questions.map((question, idx) => ({
                  questionId: String(idx),
                  question,
                  answer: answers[idx] ?? "",
                })),
              },
            });
          }}
        >
          Continue
        </ButtonGlass>
      </div>
    </div>
  );
}
