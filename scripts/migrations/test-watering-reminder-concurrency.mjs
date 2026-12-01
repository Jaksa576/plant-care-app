import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout } from "node:timers/promises";

const container = process.argv[2];
if (!/^supabase_db_[\w-]+$/.test(container ?? "")) {
  throw new Error("Pass the name of a disposable local Supabase database container.");
}

const owner = "10000000-0000-4000-8000-000000000019";
const plant = "20000000-0000-4000-8000-000000000019";
const initialOccurrence = "30000000-0000-4000-8000-000000000019";

function startPsql() {
  return spawn("docker", ["exec", "-i", container, "psql", "-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { windowsHide: true });
}

function runSql(sql) {
  const psql = startPsql();
  psql.stdin.on("error", () => {});
  psql.stdin.end(sql + "\n");
  return new Promise((resolve, reject) => {
    let output = "";
    let errors = "";
    psql.stdout.on("data", (chunk) => { output += chunk; });
    psql.stderr.on("data", (chunk) => { errors += chunk; });
    psql.on("error", reject);
    psql.on("close", (code) => code === 0 ? resolve(output.trim()) : reject(new Error(errors)));
  });
}

async function concurrentRequests(occurrence, firstRequest, secondRequest) {
  const lock = startPsql();
  lock.stderr.pipe(process.stderr);
  lock.stdin.on("error", () => {});
  const lines = createInterface({ input: lock.stdout });
  const locked = once(lines, "line");
  const exited = once(lock, "close");
  const release = () => { if (!lock.stdin.writableEnded) lock.stdin.end("commit;\n"); };
  lock.stdin.write(`begin; select id from public.plants where id = '${plant}' for update;\n`);

  function water(label, request) {
    return runSql(`
      set role authenticated;
      set request.jwt.claim.sub = '${owner}';
      set application_name = '${label}';
      select public.record_plant_watering('${plant}', '${request}', '${occurrence}',
        '2026-05-25T07:00Z', '2026-05-25', null);
    `).then(JSON.parse);
  }

  let requests;
  try {
    assert.equal(await Promise.race([locked.then(([line]) => line), exited.then(() => "psql exited")]), plant);
    requests = Promise.all([water("watering_test_a", firstRequest), water("watering_test_b", secondRequest)]);
    // Observe the transactions before releasing the row lock.
    requests.catch(() => {});
    const deadline = Date.now() + 8000;
    let waiting = false;
    while (!waiting && Date.now() < deadline) {
      waiting = await runSql(`select count(*) from pg_stat_activity
        where application_name in ('watering_test_a', 'watering_test_b') and wait_event_type = 'Lock';`) === "2";
      if (!waiting) await setTimeout(50);
    }
    assert.equal(waiting, true, "both requests should concurrently wait on transaction locks");
  } finally {
    release();
    await exited;
    if (requests) await requests;
  }
  return requests;
}

const removeFixture = `delete from auth.users where id = '${owner}';`;

try {
  await runSql(`begin;
    ${removeFixture}
    insert into auth.users (id) values ('${owner}');
    insert into public.plants (id, user_id, nickname, watering_interval_days)
      values ('${plant}', '${owner}', 'Concurrent watering', 7);
    insert into public.watering_reminders (plant_id, user_id, occurrence_id, original_due_date, next_reminder_date)
      values ('${plant}', '${owner}', '${initialOccurrence}', '2026-05-24', '2026-05-24');
    commit;`);

  const request = randomUUID();
  const [{ replayed: replayA, ...a }, { replayed: replayB, ...b }] =
    await concurrentRequests(initialOccurrence, request, request);
  assert.deepEqual(a, b, "concurrent replay should return the original result");
  assert.notEqual(replayA, replayB, "one duplicate is a replay");
  assert.equal(await runSql(`select count(*) from public.watering_events where plant_id = '${plant}';`), "1");

  const occurrence = await runSql(`select occurrence_id from public.watering_reminders where plant_id = '${plant}';`);
  const results = await concurrentRequests(occurrence, randomUUID(), randomUUID());
  assert.deepEqual(results.map((result) => result.kind).sort(), ["advanced", "recorded"]);
  assert.notEqual(results[0].event_id, results[1].event_id);
  assert.equal(await runSql(`select count(*) from public.watering_events where plant_id = '${plant}';`), "3");
  assert.equal(await runSql(`select revision from public.watering_reminders where plant_id = '${plant}';`), "2");
  console.log("Concurrent replay and distinct watering transactions passed.");
} finally {
  await runSql(removeFixture);
}
