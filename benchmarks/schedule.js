import luxon from "../build/node/luxon.js";
import { createHash } from "node:crypto";

const { DateTime, Interval } = luxon;

const SHIFTS = 200000;
const ZONE = "America/New_York";
const BASE = Date.UTC(2024, 0, 1);
const SPAN = 3 * 365 * 24 * 60 * 60 * 1000;

let seed = 0x12345678;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x100000000;
}

function run() {
  const ledgers = [];
  for (let i = 0; i < SHIFTS; i++) {
    // 196,486 full-day shifts touch two ledger dates; the remaining 3,514 stay inside one date,
    // for the 396,486 daily ledgers in the workload under test.
    const pattern = i < 196486 ? 24 : 4;
    const day = Math.floor(random() * (SPAN / 86400000));
    const start = DateTime.fromMillis(BASE + day * 86400000 + 8 * 3600000, { zone: ZONE });
    const end = start.plus({ hours: pattern });
    const interval = Interval.fromDateTimes(start, end);
    if (process.env.MODE === "splitBy") {
      ledgers.push(...interval.splitBy({ days: 1 }));
    } else {
      const cuts = [];

      for (
        let cut = start.startOf("day").plus({ days: 1 });
        cut < end;
        cut = cut.plus({ days: 1 })
      ) {
        cuts.push(cut);
      }

      ledgers.push(...interval.splitAt(...cuts));
    }
  }

  return ledgers;
}

run();
if (global.gc) global.gc();
const before = process.memoryUsage().heapUsed;
const cpuStarted = process.cpuUsage();
const started = process.hrtime.bigint();
const ledgers = run();
const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
const cpu = process.cpuUsage(cpuStarted);
if (global.gc) global.gc();
const after = process.memoryUsage().heapUsed;
const rss = process.memoryUsage().rss;
const digest = createHash("sha256");
for (const ledger of ledgers) {
  digest.update(`${ledger.start.toMillis()}:${ledger.end.toMillis()}|`);
}

console.log(
  JSON.stringify({
    shifts: SHIFTS,
    ledgers: ledgers.length,
    elapsedMillis: Math.round(elapsed),
    cpuMillis: Math.round((cpu.user + cpu.system) / 1000),
    retainedMegabytes: Math.round(((after - before) / 1024 / 1024) * 10) / 10,
    rssMegabytes: Math.round((rss / 1024 / 1024) * 10) / 10,
    digest: digest.digest("hex").slice(0, 16),
  })
);
