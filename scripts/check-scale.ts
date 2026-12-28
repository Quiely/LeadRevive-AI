// Times each main screen's query for one busy dealer with a year of enquiries, next to 200 other dealers.
// Local, in-memory and fictional. Takes under a minute. Shows trends, not live speed: the hosted server and network differ.
import { freshDb, seed, asUser, ids } from "../tests/db/harness.ts";

const LIMIT_MS = 1000;
const mine = 9000, others = 200000; // 750 enquiries a month is the largest plan
const db = await freshDb();
await seed(db);
await db.exec("set session_replication_role = replica");
await db.exec(`insert into workspaces select (jsonb_populate_record(w, jsonb_build_object('id', gen_random_uuid(), 'name', 'Other ' || g))).*
  from workspaces w, generate_series(1, 200) g where w.id = '${ids.wsA}'`);
const add = (count: number, workspace: string) => db.exec(`
  insert into leads (workspace_id, name, email, status, lost_reason, received_at, first_response_at, last_contact_at, details)
  select ${workspace}, 'Buyer ' || g, 'b' || g || '@example.test',
         (case when g % 10 = 0 then (array['new', 'contacted'])[1 + (g / 10) % 2] when g % 3 = 0 then 'won' else 'lost' end)::lead_status,
         case when g % 10 <> 0 and g % 3 <> 0 then 'other' end, now() - (g % 365) * interval '1 day',
         case when g % 20 <> 0 then now() - (g % 365) * interval '1 day' end, case when g % 20 <> 0 then now() - (g % 365) * interval '1 day' end,
         jsonb_build_object('vehicle', 'Car ' || (g % 80), 'message', 'Is it still available? I would like to see it on Saturday.')
    from generate_series(1, ${count}) g`);
await add(mine, `'${ids.wsA}'::uuid`);
await add(others, "(array(select id from workspaces where name like 'Other %'))[1 + g % 200]");
await db.exec("set session_replication_role = origin; analyze");

const ws = `'${ids.wsA}'`;
const screens = {
  "One enquiry": `select * from lead_overview where workspace_id = ${ws} limit 1`,
  "Inbox, 1,000 rows": `select * from lead_overview where workspace_id = ${ws} order by received_at desc, id limit 1000`,
  "Inbox count": `select count(*) from lead_overview where workspace_id = ${ws}`,
  "Search": `select * from lead_overview where workspace_id = ${ws} and (name ilike '%8123%' or email ilike '%8123%' or details_text ilike '%8123%')`,
  "Needs attention": `select * from attention_queue(${ws})`,
  "Today": `select * from today_summary(${ws})`,
  "Interested buyers": `select * from vehicles_of_interest(${ws})`,
};
let slow = false;
for (const [name, sql] of Object.entries(screens)) {
  const ms = await asUser(db, ids.ownerA, async () => {
    const times: number[] = [];
    for (let i = 0; i < 4; i++) { const start = performance.now(); await db.query(sql); times.push(performance.now() - start); }
    return Math.min(...times.slice(1)); // the first run also plans and warms up
  });
  if (ms > LIMIT_MS) slow = true;
  console.log(`${ms > LIMIT_MS ? "SLOW" : "PASS"} ${name.padEnd(20)} ${ms.toFixed(0).padStart(5)} ms`);
}
await db.close();
process.exit(slow ? 1 : 0);
