import type { Reporter } from "vitest/node";
import { writeReport } from "./write-report";
export default class AdversarialReporter implements Reporter {
  onTestRunEnd: NonNullable<Reporter["onTestRunEnd"]> = (modules,unhandled) => {
    const suites = modules.filter(m => m.moduleId.replaceAll("\\","/").includes("/tests/adversarial/"));
    if (!suites.length) return;
    const tests = suites.flatMap(m=>[...m.children.allTests()]).sort((a,b)=>a.fullName.localeCompare(b.fullName));
    const passed = tests.filter(t=>t.result().state === "passed").length;
    const failed = tests.filter(t=>t.result().state === "failed").length;
    const errors = [...suites.flatMap(s=>s.errors()),...unhandled];
    writeReport("adversarial-summary.md",["# Synthetic adversarial evaluation","",
      `**${passed}/${tests.length} passed**, ${failed} failed, ${tests.length-passed-failed} skipped or pending. Run-level errors: ${errors.length}.`,
      "","| Scenario | Outcome |","|---|---|",...tests.map(t=>`| ${t.fullName} | ${t.result().state} |`),
      "",...tests.flatMap(t=>{ const r=t.result(); return r.state === "failed" ? [t.fullName,...r.errors.map(e=>String(e.message)),""] : []; }),
      ...errors.map(e=>String(e.message)),"Scenarios use synthetic events and independent expected outcomes. Gap-boundary scenarios advance a virtual clock against real session SQLite. HTTP scenarios use isolated local Worker storage.",""].join("\n"));
  };
}
