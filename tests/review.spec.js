// Issue #15: Reports → Period review, for performance reviews and quarterly reports.
// One manager's (or the whole team's) load, projects, and work over a period, compared
// with the period before — all worked out from dates already in the data.
const fs = require("fs");
const { test, expect, seed, openApp, nav } = require("./helpers");

// Monday 14 Dec 2026 in every zone below: 2026 Q4 is 75 days in, so it is compared
// with the first 75 days of Q3 (1 Jul – 13 Sep).
const ZONES = [
  { tz: "UTC", at: "2026-12-14T08:00:00Z" },
  { tz: "America/New_York", at: "2026-12-14T08:00:00Z" },
  { tz: "Pacific/Auckland", at: "2026-12-14T08:00:00Z" }
];

function data() {
  return seed({
    managers: [
      { id: "m-1", name: "Ada", title: "Senior Manager", active: true,
        // Balanced through October, Heavy through November, Light in December.
        scoreHistory: [{ d: "2026-10-01", s: 6, c: 1 }, { d: "2026-11-01", s: 12, c: 1 }, { d: "2026-12-01", s: 3, c: 1 }] },
      { id: "m-2", name: "Bo", active: true }
    ],
    projects: [
      { id: "p-1", name: "Apollo", status: "complete", priority: "high", startDate: "2026-09-01", completedDate: "2026-11-30" },
      { id: "p-2", name: "Borealis", status: "active", priority: "med", startDate: "2026-10-15" }
    ],
    assignments: [
      { id: "a-1", projectId: "p-1", managerId: "m-1", role: "lead", effort: "heavy" },
      { id: "a-2", projectId: "p-2", managerId: "m-1", role: "contributor", effort: "light" },
      { id: "a-3", projectId: "p-2", managerId: "m-2", role: "lead", effort: "medium" }
    ],
    workItems: [
      { id: "w-1", type: "escalation", title: "Outage review", managerId: "m-1", status: "done", archived: true,
        openedDate: "2026-10-05", completedDate: "2026-10-15" },
      { id: "w-2", type: "ditl", title: "Ride-along", managerId: "m-1", status: "done", archived: true,
        openedDate: "2026-11-01", completedDate: "2026-11-05" },
      { id: "w-3", type: "oneoff", title: "Summer audit", managerId: "m-1", status: "done", archived: true,
        openedDate: "2026-07-10", completedDate: "2026-08-01" },
      { id: "w-4", type: "escalation", title: "Billing bug", managerId: "m-1", status: "open", openedDate: "2026-11-20" },
      { id: "w-5", type: "ditl", title: "Handover DITL", managerId: "m-2", status: "open", openedDate: "2026-10-01",
        ownerHistory: [{ managerId: "m-1", from: "2026-10-01", to: "2026-10-20" }, { managerId: "m-2", from: "2026-10-20", to: null }] },
      { id: "w-6", type: "oneoff", title: "Vendor review", managerId: "m-2", status: "done", archived: true,
        openedDate: "2026-11-01", completedDate: "2026-11-10",
        helpers: [{ managerId: "m-1", from: "2026-11-01", to: null }] }
    ]
  });
}

function stat(page, name) {
  return page.locator("#reviewBody .stat", { has: page.locator(".k", { hasText: name }) });
}

for (const z of ZONES) {
  test.describe(z.tz, () => {
    test.use({ timezoneId: z.tz });
    test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(z.at)); });

    test("one manager's quarter: load, projects, work done, and the comparison", async ({ page }) => {
      await openApp(page, data());
      await nav(page, "reports");
      await expect(page.locator("#revPeriod")).toHaveValue("q0");
      await page.locator("#revWho").selectOption("m-1");
      const body = page.locator("#reviewBody");
      await expect(body.locator(".rev-name")).toHaveText("Ada — Senior Manager");
      await expect(body.locator(".rev-when")).toContainText("2026 Q4: Oct 1, 2026 – Dec 31, 2026 (to date, Dec 14, 2026)");
      await expect(body.locator(".rev-when")).toContainText("compared with 2026 Q3, first 75 days (Jul 1, 2026 – Sep 13, 2026)");

      // 31 days at 6, 30 at 12, 13 at 3, and today's live score of 5 (Borealis 1 + escalation 4).
      await expect(stat(page, "Average load").locator(".v")).toHaveText("7.9Balanced");
      await expect(stat(page, "Peak load")).toContainText("12");
      await expect(stat(page, "Peak load")).toContainText("on Nov 1, 2026");
      await expect(stat(page, "Days Heavy or above").locator(".v")).toHaveText("30");
      await expect(stat(page, "Days Heavy or above")).toContainText("40% of the period");
      // w-1, w-2, and w-6 (helping Bo); the previous period had w-3.
      await expect(stat(page, "Work items completed").locator(".v")).toHaveText("3");
      await expect(stat(page, "Work items completed")).toContainText("prev 1");
      await expect(stat(page, "Work items carried").locator(".v")).toHaveText("5");
      await expect(stat(page, "Projects")).toContainText("1 led · 1 contributing");
      await expect(stat(page, "Median days to close").locator(".v")).toHaveText("9");

      await expect(body).toContainText("Projects (1 led, 1 contributing, 1 closed out)");
      await expect(body).toContainText("Project closed out: Apollo — Lead");
      await expect(body).toContainText("One-off: Vendor review (helping Bo)");
      await expect(body).toContainText("DITL: Handover DITL → Bo");
      await expect(body).toContainText("1 still open at the end (1 open 14+ days)");
      await expect(body.locator("svg.trend")).toHaveCount(1);
    });
  });
}

test("whole team, and a name drills into that manager's review", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T08:00:00Z"));
  await openApp(page, data());
  await nav(page, "reports");
  await expect(page.locator("#revWho")).toHaveValue("");
  const body = page.locator("#reviewBody");
  await expect(body.locator(".rev-name")).toHaveText("Whole team");
  // Opened in Q4: w-1, w-2, w-4, w-5, w-6. Completed: w-1, w-2, w-6 (w-3 was in Q3).
  await expect(stat(page, "Work items opened").locator(".v")).toHaveText("5");
  await expect(stat(page, "Work items completed").locator(".v")).toHaveText("3");
  await expect(stat(page, "Escalations completed").locator(".v")).toHaveText("1");
  await expect(stat(page, "Projects closed out").locator(".v")).toHaveText("1");
  await expect(body).toContainText("Apollo — led by Ada");
  const row = body.locator("tbody tr", { hasText: "Bo" }).first();
  await expect(row.locator("td").nth(4)).toHaveText("1");   // projects led
  await body.locator("button", { hasText: "Ada" }).first().click();
  await expect(page.locator("#revWho")).toHaveValue("m-1");
  await expect(body.locator(".rev-name")).toHaveText("Ada — Senior Manager");
});

test("CSV and copied summary carry the same figures; custom dates compare with the days before", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.clock.setFixedTime(new Date("2026-12-14T08:00:00Z"));
  await openApp(page, data());
  await nav(page, "reports");
  await page.locator("#revWho").selectOption("m-1");

  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#btnReviewCsv").click()]);
  expect(dl.suggestedFilename()).toBe("heimdall-review-ada-2026-q4.csv");
  const rows = fs.readFileSync(await dl.path(), "utf8").slice(1).split("\r\n");
  expect(rows).toContain("Period,2026 Q4,2026-10-01,2026-12-14");
  // Q3's first 75 days predate the snapshots, so they are estimated from dates: the
  // one-off for 23 days, then Apollo (lead, heavy = 6) from 1 Sep — 101 over 66 days.
  expect(rows).toContain("Average load,7.9,1.5");
  expect(rows).toContain("Work items completed,3,1");
  expect(rows).toContain("Handed on,1,0");
  expect(rows).toContain("Apollo,Lead,Heavy,2026-09-01,2026-11-30,Complete");
  expect(rows).toContain("2026-11-10,One-off,Vendor review (helping Bo),2026-11-01,9,");

  await page.locator("#btnReviewCopy").click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Period review — Ada (Senior Manager)");
  expect(text).toContain("Average load: 7.9 (Balanced) — previous 1.5");
  expect(text).toContain("Projects (1 led, 1 contributing, 1 closed out)");

  await page.locator("#revPeriod").selectOption("custom");
  await expect(page.locator("#revFrom")).toBeVisible();
  await page.locator("#revFrom").fill("2026-11-01");
  await page.locator("#revFrom").dispatchEvent("change");
  await page.locator("#revTo").fill("2026-11-30");
  await page.locator("#revTo").dispatchEvent("change");
  const when = page.locator("#reviewBody .rev-when");
  await expect(when).toContainText("Nov 1, 2026 – Nov 30, 2026");
  await expect(when).toContainText("compared with the 30 days before (Oct 2, 2026 – Oct 31, 2026)");
  await expect(stat(page, "Average load").locator(".v")).toHaveText("12Heavy");
  await expect(stat(page, "Work items completed").locator(".v")).toHaveText("2");
  await expect(stat(page, "Work items completed")).toContainText("prev 1");
});

test("an empty team and a period with nothing in it don't break the review", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T08:00:00Z"));
  await openApp(page, seed({}));
  await nav(page, "reports");
  await expect(page.locator("#reviewBody")).toContainText("No managers yet.");
  await openApp(page, seed({ managers: [{ id: "m-1", name: "Ada", active: true }] }));
  await nav(page, "reports");
  await page.locator("#revWho").selectOption("m-1");
  await page.locator("#revPeriod").selectOption("y1");
  await expect(page.locator("#reviewBody")).toContainText("No workload record for this period.");
  await expect(page.locator("#reviewBody")).toContainText("Nothing completed in this period.");
});
