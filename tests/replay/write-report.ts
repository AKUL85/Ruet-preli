import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function writeReport(name: string, contents: string) {
  mkdirSync("reports",{recursive:true});
  const path = join("reports",name);
  const temp = path+"."+process.pid+".tmp";
  writeFileSync(temp,contents);
  renameSync(temp,path);
}
