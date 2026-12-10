import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { localService } from "../fixtures/local-service";
import { precedingState } from "../replay/diagnostics";
import { readFixture } from "../replay/fixture";
import { nightReport } from "../replay/reports";
import { writeReport } from "../replay/write-report";
import { replay } from "../replay/run";

it("replays every official delivery and reconciles the published Saved amounts", async () => {
  const raw = readFileSync(new URL("../../Night_Watch_Night_0.json",import.meta.url),"utf8");
  const fixture = readFixture(raw);
  let service: Awaited<ReturnType<typeof localService>> | undefined;
  let startupError: unknown;
  try { service = await localService(); } catch (error) { startupError = error; }
  try {
    const observed = await replay(fixture,service?.post ?? (async () => { throw Error("Local startup failed: "+startupError); }));
    const {report,md} = nightReport(fixture,observed,createHash("sha256").update(raw).digest("hex"),
      i => {
        if (!service) return {unavailable:String(startupError)};
        try { return precedingState(service.directory,fixture.deliveries[i]!); }
        catch (error) { return {unavailable:"Could not read diagnostic state: "+String(error)}; }
      });
    writeReport("night0-results.json",JSON.stringify(report,null,2)+"\n");
    writeReport("night0-summary.md",md);
    expect(report.total).toBe(fixture.deliveries.length);
    expect(report.failed,md).toBe(0);
    expect(report.taka.matchesReference).toBe(true);
    expect(report.taka.matchesIfAnswered).toBe(true);
    if (fixture.night_taka !== null) expect(report.taka.matchesNormalization).toBe(true);
  } finally { await service?.close(); }
});
