import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Select only workerd descendants of this Vitest process. Other test jobs
// and the load driver are excluded from the service CPU and RSS measurements.
export function processMeter() {
  if (process.platform !== "linux") return undefined;
  const table = execFileSync("ps", ["-eo", "pid=,ppid=,comm="], { encoding: "utf8" })
    .trim().split("\n").map(line => line.trim().split(/\s+/, 3));
  const parents = new Map(table.map(([pid, parent]) => [Number(pid), Number(parent)]));
  const pids = table.filter(([id,,name]) => {
    let pid = Number(id);
    while (pid && pid !== process.pid) pid = parents.get(pid) ?? 0;
    return pid === process.pid && name === "workerd";
  }).map(([id]) => Number(id));
  if (!pids.length) return undefined;
  const ticks = Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }));
  return () => {
    let cpuMs = 0, rss = 0;
    for (const pid of pids) {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]!.split(" ");
      cpuMs += 1000 * (Number(stat[11]) + Number(stat[12])) / ticks;
      const status = readFileSync(`/proc/${pid}/status`, "utf8");
      rss += Number(/^VmRSS:\s+(\d+)/m.exec(status)?.[1]) / 1024;
    }
    return { cpuMs, rss };
  };
}
