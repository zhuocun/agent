// TEMPORARY: print every slow action of tests that take over 20 s, to see where
// CI spends the time. Removed before merge.
export default class SlowSteps {
  onTestEnd(test, result) {
    if (result.duration < 20_000) return;
    const lines = [`SLOW ${test.titlePath().slice(-2).join(" > ")} retry=${result.retry} ${result.duration}ms`];
    const walk = (steps) => {
      for (const step of steps) {
        if ((step.category === "pw:api" || step.category === "expect") && step.duration >= 250) {
          const at = step.startTime - result.startTime;
          lines.push(`SLOW ${String(at).padStart(6)} +${String(step.duration).padStart(5)} ${step.title.slice(0, 110)}`);
        }
        walk(step.steps);
      }
    };
    walk(result.steps);
    console.log(lines.join("\n"));
  }
}
