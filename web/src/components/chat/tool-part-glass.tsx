"use client";

import { useEffect, useRef, useState } from "react";

import { ButtonGlass } from "@/components/ui/button-glass";
import { ensureAreaDCss } from "@/components/chat/sources-panel-glass";
import { formatUsdMeter } from "@/lib/money";
import type {
  JsonValue,
  MessagePart,
  ToolApprovalState,
  ToolRunStatus,
} from "@/lib/types";

type ToolPart = Extract<MessagePart, { type: "tool_call" | "tool_result" }>;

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

interface ToolPartViewProps {
  part: ToolPart;
  onDecision?: (d: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  }) => void;
  embedded?: boolean;
}

function humanizeName(name: string): string {
  return name
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function previewJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const cleaned = stripReservedToolKeys(value);
  const rendered =
    typeof cleaned === "string" ? cleaned : JSON.stringify(cleaned, null, 0);
  if (!rendered) return null;
  return rendered.length > 180 ? `${rendered.slice(0, 177)}...` : rendered;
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
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function approvalLabel(state: ToolApprovalState): string {
  switch (state) {
    case "pending":
      return "Approval pending";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "not_required":
      return "No approval";
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

export function ToolPartViewGlass({
  part,
  onDecision,
  embedded = false,
}: ToolPartViewProps) {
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

  useEffect(() => {
    ensureAreaDCss();
  }, []);

  if (planClarify && showApprovalControls && toolCallId && onDecision) {
    return (
      <PlanClarifyForm
        questions={planClarify.questions}
        toolCallId={toolCallId}
        onDecision={onDecision}
        busy={decisionBusy}
        setBusy={setDecisionBusy}
      />
    );
  }

  if (planApproval && showApprovalControls && toolCallId && onDecision) {
    return (
      <div
        className="g-d-block"
        role="group"
        aria-label="Review research plan"
        data-testid="tool-call-part"
      >
        <h2 className="t-hl">Review the research plan</h2>
        <p className="t-sh g-d-lead" data-testid="plan-approval-cost">
          {planApproval.estimatedCostUsd !== null
            ? `Estimated ${formatUsdMeter(planApproval.estimatedCostUsd)}. `
            : null}
          {planApproval.capUsd !== null
            ? `The run stops at ${formatUsdMeter(planApproval.capUsd)}.`
            : null}
        </p>
        <ol className="g-d-plan t-co" data-testid="plan-approval-detail">
          {planApproval.plan.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
        <div className="g-d-btns">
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
      </div>
    );
  }

  if (showApprovalControls && toolCallId && onDecision && part.type === "tool_call") {
    const pairs = inputPairs(part.input);
    return (
      <div
        className="g-d-block"
        role="group"
        aria-label={`${label} needs approval`}
        data-testid="tool-call-part"
      >
        <h2 className="t-hl">{label}?</h2>
        <p className="t-sh g-d-lead">Nothing is created until you approve.</p>
        {pairs.length > 0 ? (
          <div className="g-d-kv t-sh">
            {pairs.map(([key, value]) => (
              <span key={key} style={{ display: "contents" }}>
                <span className="k">{key}</span>
                <span className="v">{value}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div className="g-d-btns">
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
      </div>
    );
  }

  const detail =
    planApproval || planClarify
      ? null
      : part.type === "tool_call"
        ? previewJson(part.input)
        : part.error ?? part.summary ?? previewJson(part.output);

  return (
    <div
      className={embedded ? "g-d-steps" : "g-d-block"}
      data-testid={isResult ? "tool-result-part" : "tool-call-part"}
    >
      {planApproval ? (
        <div data-testid="plan-approval-detail">
          <p className="t-sh g-d-lead" data-testid="plan-approval-cost">
            {planApproval.estimatedCostUsd !== null
              ? `Estimated ${formatUsdMeter(planApproval.estimatedCostUsd)}. `
              : null}
            {planApproval.capUsd !== null
              ? `The run stops at ${formatUsdMeter(planApproval.capUsd)}.`
              : null}
          </p>
          <ol className="g-d-plan t-co">
            {planApproval.plan.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {planClarify ? (
        <div data-testid="plan-clarify-detail">
          <p className="t-sh g-d-lead">
            A few questions before starting the research run:
          </p>
          <ol className="g-d-plan t-co">
            {planClarify.questions.map((question, idx) => (
              <li key={idx}>{question}</li>
            ))}
          </ol>
        </div>
      ) : null}
      <div className="st t-sh">
        <b>{label}</b>
        {detail ? <span>{detail}</span> : null}
        <span>
          {approvalState === "approved"
            ? "Approved by you. Complete."
            : approvalState === "rejected"
              ? "Denied by you. Nothing was created."
              : `${statusLabel(status)}${
                  approvalState !== "not_required"
                    ? ` · ${approvalLabel(approvalState)}`
                    : ""
                }`}
        </span>
      </div>
    </div>
  );
}

function PlanClarifyForm({
  questions,
  toolCallId,
  onDecision,
  busy,
  setBusy,
}: {
  questions: string[];
  toolCallId: string;
  onDecision: (d: {
    toolCallId: string;
    decision: "approve" | "deny";
    editedInput?: Record<string, unknown>;
  }) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const maxAnswerChars = 2000;
  const firstAnswerRef = useRef<HTMLTextAreaElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const active = document.activeElement;
    previousFocusRef.current = active instanceof HTMLElement ? active : null;
    const frame = requestAnimationFrame(() => {
      firstAnswerRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      const prior = previousFocusRef.current;
      if (prior && typeof prior.focus === "function") {
        prior.focus();
      }
    };
  }, []);

  return (
    <div
      className="g-d-block g-d-clar"
      data-testid="tool-call-part"
      role="group"
      aria-label="A few questions before the research"
    >
      <h2 className="t-hl" id="plan-clarify-heading">
        A few questions first
      </h2>
      <p className="t-sh g-d-lead">
        Answer the ones that matter. You can leave any of them empty.
      </p>
      <div data-testid="plan-clarify-detail">
        {questions.map((question, idx) => (
          <label className="g-d-cq" key={idx}>
            <span className="t-co">{question}</span>
            <textarea
              ref={idx === 0 ? firstAnswerRef : undefined}
              id={`plan-clarify-answer-${idx}`}
              data-testid={`plan-clarify-answer-${idx}`}
              value={answers[idx] ?? ""}
              onChange={(event) => {
                const next = [...answers];
                next[idx] = event.target.value.slice(0, maxAnswerChars);
                setAnswers(next);
              }}
              rows={1}
              maxLength={maxAnswerChars}
              placeholder="Optional"
            />
          </label>
        ))}
      </div>
      <div className="g-d-btns">
        <ButtonGlass
          type="button"
          disabled={busy}
          data-testid="tool-deny"
          onClick={() => {
            setBusy(true);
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
            setBusy(true);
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
