"""Agentic run budget: worst-case cost estimate + admission control (M3).

Reuses `app/providers/pricing.py` — there is NO parallel cost model. The per-run
budget is enforced at two gates:

- **Pre-spawn reservation** (`estimate_run_cost` + `admit`). Before fan-out, the
  orchestrator estimates the run's WORST-CASE cost and reserves it against the
  per-run cap (`AGENTIC_RUN_BUDGET_USD`) composed with the caller's remaining
  user/platform headroom. If the estimate already exceeds the effective cap the
  run is NOT admitted — the orchestrator degrades gracefully to a labeled
  empty/partial synthesis instead of silently overrunning.
- **Mid-flight kill** (`exceeds_cap`). Because the reservation is only an
  estimate, the orchestrator also checks the ACTUAL accumulated cost (from
  `pricing.py`, summed as each phase/`SubagentDone` lands) against the cap.
  On breach it stops spawning, cancels in-flight workers, and aggregates the
  workers that completed (a labeled partial synthesis).

The estimate is sized against the PRODUCT of the two cost-estimate multipliers
(reasoning-token burn x multi-agent fan-out burn), not either alone, so the cap
guards the realistic worst case rather than a single-turn baseline.

Both estimators charge `CostBreakdown.subtotal_usd` alone: any long-context
surcharge is already folded into it and `session_surcharge_usd` is a disclosure
slice of that total, not an addend (`pricing.compute_cost_breakdown`).
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass

from app.agentic.clarify import ClarificationRecord, clarification_extra_input_tokens
from app.config import Settings
from app.providers.pricing import compute_cost_breakdown
from app.providers.protocol import UsageUpdate
from app.providers.tiers import TierBinding

# A `CostForUsage`-style callable that prices an accumulated usage. Supplied by
# the handler so estimation stays provider-agnostic when a pre-built pricer is
# more convenient than a (binding, image_count) pair.
CostForUsage = Callable[[UsageUpdate], float]


@dataclass(frozen=True)
class BudgetDecision:
    """Outcome of the pre-spawn admission check."""

    estimated_usd: float
    cap_usd: float
    effective_cap_usd: float
    admitted: bool


def _subagent_count(sub_question_count: int, settings: Settings) -> int:
    """Planner + workers + aggregator (+ verifier judge samples when enabled).

    When ``AGENTIC_VERIFIER`` is off, the verifier adds 0 model calls.
    When on, reserve ``AGENTIC_VERIFIER_N`` judge samples (each one expected
    subagent usage) — not N phantom full workers beyond that. ``N`` is the
    independent-sample count for closed-form verdict consensus only.
    """
    workers = max(1, sub_question_count)
    # +1 planner + workers +1 aggregator.
    count = 1 + workers + 1
    if settings.agentic_verifier:
        count += max(1, settings.agentic_verifier_n)
    return count


def expected_subagent_usage(settings: Settings) -> UsageUpdate:
    """Worst-case per-subagent token expectation over the round bound.

    Public because the orchestrator's per-phase gates (verifier samples,
    aggregator funding) size themselves against the same expectation this
    module's whole-run estimators use. A second private copy of the arithmetic is
    how those gates drift apart.
    """
    rounds = max(1, settings.tool_max_rounds)
    return UsageUpdate(
        input_tokens=settings.agentic_expected_input_tokens_per_round * rounds,
        output_tokens=settings.agentic_expected_output_tokens_per_round * rounds,
    )


def residual_phase_count(
    *,
    remaining_workers: int,
    settings: Settings,
    include_planner: bool = False,
) -> int:
    """Phases still ahead on a resume: workers + aggregator, plus planner/verifier."""
    workers = max(0, remaining_workers)
    count = workers + 1
    if include_planner:
        count += 1
    if settings.agentic_verifier:
        count += max(1, settings.agentic_verifier_n)
    return max(1, count)


def priced_phase_cost(unit_usd: float, *, phases: int, settings: Settings) -> float:
    """Scale one subagent's priced usage by phase count and both cost-estimate multipliers."""
    return (
        unit_usd
        * phases
        * settings.agentic_reasoning_token_multiplier
        * settings.agentic_fanout_token_multiplier
    )


def _unit_subagent_usd(
    *,
    binding: TierBinding,
    settings: Settings,
    image_count: int,
) -> float:
    breakdown = compute_cost_breakdown(
        usage=expected_subagent_usage(settings),
        binding=binding,
        image_count=image_count,
        reserve_at_peak=True,
    )
    return breakdown.subtotal_usd


def estimate_run_cost(
    *,
    sub_question_count: int,
    binding: TierBinding,
    settings: Settings,
    image_count: int = 0,
) -> float:
    """Estimate a deep-research run's worst-case USD cost.

    `Σ subagent estimates x reasoning-multiplier x fan-out-multiplier`, where
    each subagent's estimate is `expected_tokens x tier_price` from
    `pricing.py`. This is the number the plan-approval terminal surfaces as the
    estimated cost and the number a fresh deep-research reservation holds.
    """
    return priced_phase_cost(
        _unit_subagent_usd(binding=binding, settings=settings, image_count=image_count),
        phases=_subagent_count(sub_question_count, settings),
        settings=settings,
    )


def estimate_single_phase_cost(
    *,
    binding: TierBinding,
    settings: Settings,
    image_count: int = 0,
) -> float:
    """Worst-case USD for the one primary phase ``run_single`` admits.

    ``estimate_run_cost(sub_question_count=1)`` prices planner + worker +
    aggregator. Single mode never runs those phases, so the platform hold has
    to be this one-phase figure instead.
    """
    return priced_phase_cost(
        _unit_subagent_usd(binding=binding, settings=settings, image_count=image_count),
        phases=1,
        settings=settings,
    )


def estimate_residual_run_cost(
    *,
    remaining_workers: int,
    binding: TierBinding,
    settings: Settings,
    image_count: int = 0,
    include_planner: bool = False,
) -> float:
    """AR-007: estimate remaining phases only (resume reservation).

    Counts aggregator (+ optional planner) + ``remaining_workers`` + verifier
    samples when enabled — never a full fresh planner+N-workers estimate when
    those phases are already complete.
    """
    return priced_phase_cost(
        _unit_subagent_usd(binding=binding, settings=settings, image_count=image_count),
        phases=residual_phase_count(
            remaining_workers=remaining_workers,
            settings=settings,
            include_planner=include_planner,
        ),
        settings=settings,
    )


def estimate_clarification_uplift(
    *,
    records: Sequence[ClarificationRecord] | None,
    worker_count: int,
    binding: TierBinding,
    image_count: int = 0,
) -> float:
    """USD added when clarification text is copied onto the remaining phases.

    This is the raw token price, not the cost-estimate product. Admission adds the
    same amount on top of the residual so the hold and the admit check match.
    """
    if not records:
        return 0.0
    extra = clarification_extra_input_tokens(list(records), worker_count=worker_count)
    if extra <= 0:
        return 0.0
    breakdown = compute_cost_breakdown(
        usage=UsageUpdate(input_tokens=extra),
        binding=binding,
        image_count=image_count,
        reserve_at_peak=True,
    )
    return breakdown.subtotal_usd


def estimate_resume_hold(
    *,
    remaining_workers: int,
    binding: TierBinding,
    settings: Settings,
    image_count: int = 0,
    include_planner: bool = False,
    clarify_records: Sequence[ClarificationRecord] | None = None,
) -> float:
    """Residual reservation for a plan or clarify resume, including clarify uplift."""
    residual = estimate_residual_run_cost(
        remaining_workers=remaining_workers,
        binding=binding,
        settings=settings,
        image_count=image_count,
        include_planner=include_planner,
    )
    return residual + estimate_clarification_uplift(
        records=clarify_records,
        worker_count=max(0, remaining_workers),
        binding=binding,
        image_count=image_count,
    )


def effective_cap(*, cap_usd: float, headroom_usd: float | None) -> float:
    """Compose the per-run cap with the caller's remaining headroom.

    The run must fit BOTH the per-run cap and whatever user/platform (and
    per-conversation) budget the caller has left, so the effective cap is the
    minimum.

    Semantics:
    - ``None`` — no extra constraint (cap only); e.g. BYOK turns exempt from
      platform quotas.
    - a finite number (including ``0.0``) — remaining allowance; ``0`` means
      *no money remains* and rejects any positive estimate/actual. Never treat
      numeric zero as unlimited.
    """
    if headroom_usd is None:
        return cap_usd
    return min(cap_usd, max(0.0, headroom_usd))


def admit(
    *,
    estimated_usd: float,
    cap_usd: float,
    headroom_usd: float | None = None,
) -> BudgetDecision:
    """Pre-spawn reservation: admit iff the estimate fits the effective cap."""
    cap = effective_cap(cap_usd=cap_usd, headroom_usd=headroom_usd)
    return BudgetDecision(
        estimated_usd=estimated_usd,
        cap_usd=cap_usd,
        effective_cap_usd=cap,
        admitted=estimated_usd <= cap,
    )


def admit_run(
    *,
    estimate_usd: float,
    settings: Settings,
    headroom_usd: float | None,
) -> BudgetDecision:
    """Pre-spawn admission for one agentic run (M3).

    Reserves the worst-case ``estimate_usd`` against this deployment's per-run cap
    composed with the caller's remaining user/platform headroom. A phase only fans
    out when the returned decision is admitted.
    """
    return admit(
        estimated_usd=estimate_usd,
        cap_usd=settings.agentic_run_budget_usd,
        headroom_usd=headroom_usd,
    )


def exceeds_cap(
    *,
    actual_usd: float,
    cap_usd: float,
    headroom_usd: float | None = None,
) -> bool:
    """Mid-flight check: has the ACTUAL accumulated cost breached the cap?"""
    return actual_usd > effective_cap(cap_usd=cap_usd, headroom_usd=headroom_usd)


def continuation_exceeds(
    *,
    total_usd: float,
    already_billed_usd: float,
    cap_usd: float,
    hold_usd: float | None,
    pending_usd: float = 0.0,
) -> bool:
    """Resume gate: the run cap sees the durable total, the hold sees new spend.

    ``hold_usd`` is the residual reserved for this continuation. Pause spend that
    was already billed counts toward the run cap and does not consume that hold.
    ``pending_usd`` is estimated spend not yet included in ``total_usd``.
    A fresh run passes ``already_billed_usd=0``, which matches ``exceeds_cap``
    composed with ``hold_usd``.
    """
    pending = max(0.0, pending_usd)
    total = total_usd + pending
    if exceeds_cap(actual_usd=total, cap_usd=cap_usd, headroom_usd=None):
        return True
    if hold_usd is None:
        return False
    new_spend = max(0.0, total_usd - max(0.0, already_billed_usd)) + pending
    return new_spend > max(0.0, hold_usd)


@dataclass(frozen=True)
class BudgetGate:
    """Stop one subagent's own stream once the RUN's total breaches the cap.

    ``baseline_usd`` is what the run had already banked before this stream's
    session, so the gate asks about the run's total rather than one phase's. A
    fresh fan-out passes no gate: its cap breach is enforced by the consumer
    cancelling workers, not by each worker halting itself.
    """

    baseline_usd: float
    cap_usd: float
    headroom_usd: float | None = None

    def breached(self, session_cost_usd: float) -> bool:
        return exceeds_cap(
            actual_usd=self.baseline_usd + session_cost_usd,
            cap_usd=self.cap_usd,
            headroom_usd=self.headroom_usd,
        )


def compose_headroom(*values: float | None) -> float | None:
    """Compose multiple headroom sources into one effective remaining allowance.

    ``None`` entries are ignored (no constraint from that source). An empty /
    all-None list yields ``None`` (unconstrained). Any finite value — including
    ``0.0`` — participates in the min.
    """
    finite = [max(0.0, v) for v in values if v is not None]
    if not finite:
        return None
    return min(finite)
