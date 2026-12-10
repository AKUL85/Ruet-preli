import { z } from "zod";
import { object, parseJson, type ObjectJson } from "./json";

const jsonObject = z.custom<ObjectJson>(object);
const schema = z.object({
  night:z.string(), path:z.string(), waves:z.array(z.object({kind:z.literal("ooo"),order:z.array(z.int()).min(1)})),
  saved_reference:z.number(), saved_if_answered:z.number(), night_taka:z.number().nullable(),
  deliveries:z.array(z.object({
    event:jsonObject.and(z.object({session_id:z.string(),seq:z.int(),type:z.string()})),
    status:z.int(), body:jsonObject, wave:z.enum(["seq","ooo"]), block:z.int().nonnegative().optional(),
  })).min(1),
});
export type Fixture = z.infer<typeof schema>;
export type Delivery = Fixture["deliveries"][number];
export function readFixture(wire: string): Fixture { return schema.parse(parseJson(wire)); }

// Each index remains a delivery identity, even if several entries share seq.
export function schedule(fixture: Fixture): number[][] {
  const waves: number[][] = [];
  const used = new Set<number>();
  for (let i=0; i<fixture.deliveries.length;) {
    const d = fixture.deliveries[i]!;
    if (d.wave === "seq") {
      if (d.block !== undefined) throw Error("Unexpected block on sequential delivery "+i);
      waves.push([i++]); continue;
    }
    const block = d.block;
    if (block === undefined || !fixture.waves[block] || used.has(block)) throw Error("Invalid or split wave at delivery "+i);
    used.add(block);
    const members: number[] = [];
    while (fixture.deliveries[i]?.wave === "ooo" && fixture.deliveries[i]?.block === block) members.push(i++);
    const ordered = fixture.waves[block]!.order.map(seq => {
      const pos = members.findIndex(index => fixture.deliveries[index]!.event.seq === seq);
      if (pos < 0) throw Error("Wave "+block+" has no remaining delivery for seq "+seq);
      return members.splice(pos,1)[0]!;
    });
    if (members.length) throw Error("Wave "+block+" omits deliveries");
    waves.push(ordered);
  }
  if (used.size !== fixture.waves.length) throw Error("Unreferenced wave definition");
  if (fixture.deliveries[0]!.event.type !== "SESSION_START" || waves[0]!.length !== 1) throw Error("Start must be sent alone");
  return waves;
}
