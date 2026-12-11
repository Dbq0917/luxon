/* global test expect */

import { DateTime, Duration, Interval, Settings } from "../../src/luxon";

const ny = "America/New_York";

test("DST calendar days bill as 23 and 25 real hours", () => {
  const spring = Interval.fromDateTimes(
    DateTime.fromISO("2024-03-10T00:00", { zone: ny }),
    DateTime.fromISO("2024-03-11T00:00", { zone: ny })
  );
  const fall = Interval.fromDateTimes(
    DateTime.fromISO("2024-11-03T00:00", { zone: ny }),
    DateTime.fromISO("2024-11-04T00:00", { zone: ny })
  );

  expect(spring.length("hours")).toBe(23);
  expect(fall.length("hours")).toBe(25);
  expect(spring.length()).toBe(23 * 60 * 60 * 1000);
  expect(fall.length()).toBe(25 * 60 * 60 * 1000);
});

test("2028 daily ledgers reconcile without net hour drift", () => {
  let cursor = DateTime.fromISO("2020-01-01T00:00", { zone: ny });
  const start = cursor;
  let billedHours = 0,
    shortDays = 0,
    longDays = 0;

  for (let i = 0; i < 2028; i++) {
    const next = cursor.startOf("day").plus({ days: 1 });
    const hours = Interval.fromDateTimes(cursor, next).length("hours");
    billedHours += hours;
    if (hours === 23) shortDays += 1;
    if (hours === 25) longDays += 1;
    cursor = next;
  }

  expect(cursor.toMillis() - start.toMillis()).toBe(billedHours * 60 * 60 * 1000);
  expect(shortDays).toBeGreaterThan(0);
  expect(longDays).toBeGreaterThan(0);
});

test("the repeated fall-back hour keeps both distinct shifts", () => {
  const zone = "Europe/Berlin";
  const first = DateTime.fromISO("2023-10-29T02:30:00+02:00", { zone });
  const second = DateTime.fromISO("2023-10-29T02:30:00+01:00", { zone });

  expect(first.hour).toBe(2);
  expect(second.hour).toBe(2);
  expect(first.offset).toBe(120);
  expect(second.offset).toBe(60);
  expect(second.toMillis() - first.toMillis()).toBe(60 * 60 * 1000);
  expect(first.getPossibleOffsets()).toHaveLength(2);

  const day = Interval.fromDateTimes(
    DateTime.fromISO("2023-10-29T00:00:00+02:00", { zone }),
    DateTime.fromISO("2023-10-30T00:00:00+01:00", { zone })
  );
  const split = day.splitAt(first, second);
  expect(split).toHaveLength(3);
  expect(split[1].start.toISO()).toBe(first.toISO());
  expect(split[1].end.toISO()).toBe(second.toISO());
  expect(split[1].length("hours")).toBe(1);
});

test("wall time survives a UTC round trip when the schedule zone is explicit", () => {
  const schedule = DateTime.fromISO("2024-01-01T08:00", { zone: "Asia/Shanghai" });
  const stored = schedule.toUTC();
  const shown = stored.setZone("Asia/Shanghai");

  expect(stored.hour).toBe(0);
  expect(shown.hour).toBe(8);
  expect(shown.minute).toBe(0);
  expect(shown.toISO()).toBe("2024-01-01T08:00:00.000+08:00");
});

test("calendar counting keeps dates whose local midnight is skipped", () => {
  const zone = "Africa/Cairo";
  const interval = Interval.fromDateTimes(
    DateTime.fromISO("2025-04-25T09:00", { zone }),
    DateTime.fromISO("2025-04-28T09:00", { zone })
  );

  expect(interval.count("days")).toBe(4);
});

test("endOf stays inside the requested unit across unusual DST boundaries", () => {
  expect(
    DateTime.fromISO("2022-11-05T12:00", { zone: "America/Havana" }).endOf("day").toISO()
  ).toBe("2022-11-05T23:59:59.999-04:00");
  expect(DateTime.fromISO("2009-06-18T23:30", { zone: "Asia/Dhaka" }).endOf("day").toISO()).toBe(
    "2009-06-18T23:59:59.999+06:00"
  );
});

test("interval splitting rejects non-progressing durations", () => {
  const interval = Interval.fromDateTimes(
    DateTime.fromISO("2024-01-01T00:00", { zone: "UTC" }),
    DateTime.fromISO("2024-01-02T00:00", { zone: "UTC" })
  );

  expect(interval.splitBy({ hours: -1 })).toEqual([]);
  expect(interval.divideEqually(0)).toEqual([]);
  expect(interval.divideEqually(-1)).toEqual([]);
  expect(interval.divideEqually(1.5)).toEqual([]);
  expect(interval.splitBy(Duration.fromObject({}))).toEqual([]);
});

test("offset resolution does not depend on a distant current offset guess", () => {
  const oldNow = Settings.now;
  try {
    Settings.now = () => Date.UTC(2026, 11, 7);
    Settings.resetCaches();

    const samoa = DateTime.fromObject(
      { year: 2010, month: 9, day: 26, hour: 1, minute: 30 },
      { zone: "Pacific/Apia" }
    );
    expect(samoa.hour).toBe(1);
    expect(samoa.offset).toBe(-10 * 60);
    expect(samoa.wasHole).toBe(false);

    const adi = DateTime.fromObject(
      { year: 1937, month: 1, day: 1, hour: 0, minute: 15 },
      { zone: "Africa/Addis_Ababa" }
    );
    expect(adi.offset).toBe(165);
    expect(adi.wasHole).toBe(false);
  } finally {
    Settings.now = oldNow;
    Settings.resetCaches();
  }
});
