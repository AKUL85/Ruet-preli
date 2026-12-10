import { expect, it } from "vitest";
import { localService } from "../fixtures/local-service";
import { sample } from "../fixtures/events";
import { precedingState } from "../replay/diagnostics";
import { readFixture } from "../replay/fixture";
import { nightReport } from "../replay/reports";
import { replay } from "../replay/run";

it("locates an injected wire difference using the real prior balance, active program and persisted reply", async () => {
  const id="qa-diagnostics";
  const ack={decision:"ACK",reason_codes:["NONE"],matched_rules:[],actions:[]};
  const f=readFixture(JSON.stringify({night:"diagnostic",path:"synthetic",waves:[],saved_reference:0,saved_if_answered:0,night_taka:null,
    deliveries:[{event:sample("SESSION_START",id),body:ack,wave:"seq",status:200},...[2,3].map(seq=>({
      event:sample("BILL_PAY",id,seq),body:{...ack,decision:"APPROVE",balance_after:1000-(seq-1)*150,facts:{},explanation:"Approved."},
      wave:"seq",status:200}))]}));
  const service=await localService();
  try {
    const rows=await replay(f,async (wire,signal)=>{
      const reply=await service.post(wire,signal);
      if (JSON.parse(wire).seq !== 3) return reply;
      return Response.json({...await reply.json() as object,balance_after:699});
    });
    const {report}=nightReport(f,rows,"synthetic",index=>precedingState(service.directory,f.deliveries[index]!));
    expect(report.failed).toBe(1);
    expect(report.deliveries[2]).toMatchObject({firstMismatch:{path:"/body/balance_after",expected:700,actual:699},
      precedingState:{installedAt:1,activeRules:{version:"R1"},balances:expect.arrayContaining([{id:"A-1",available:"850",reserved:"0",frozen:false}]),
        postings:[{event_seq:2,kind:"DEBIT",amount:150}],slotAfterReplay:{body:{balance_after:700}}}});
  } finally { await service.close(); }
});
