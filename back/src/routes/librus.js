"use strict";
const express = require("express");
const { loadHomework } = require("../librus/homework");
const { loadEvents } = require("../librus/events");
const { loadActivity } = require("../librus/activity");
const { loadChanges } = require("../librus/changes");
const { loadAttendance } = require("../librus/attendance");
const { averagesFromRest, mergeAverages } = require("../librus/averages");
const { rateLimit } = require("express-rate-limit");
const { E } = require("../errors");
const { Checker } = require("../middleware/validate");
const { requireSession } = require("../middleware/auth");
const { rateLimitHandler } = require("./common");
const m = require("../librus/mappers");
const { fmt, addDays, mondayOf, daysBetween } = require("../librus/dates");

const FOLDERS = { inbox: 5, sent: 6 };

/** RFC 5987 Content-Disposition for any (Polish) file name. */
function contentDisposition(name) {
  const safe = String(name || "attachment").replace(/[\r\n"\\/]/g, "_").slice(0, 200) || "attachment";
  const ascii = safe.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}

module.exports = function librusRoutes({ librus }) {
  const r = express.Router();

  r.use(requireSession(librus));
  r.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 60,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      keyGenerator: (req) => req.session.id,
      handler: rateLimitHandler,
    })
  );

  const call = (req, key, fn) => librus.call(req.session, key, fn);
  const orNotFound = (v, what) => {
    if (v === null || v === undefined) throw E.notFound(what);
    return v;
  };

  r.get("/me", async (req, res) => {
    res.json(await call(req, "me", async (c) => m.me(await c.info.getAccountInfo())));
  });

  r.get("/overview", async (req, res) => {
    res.json(
      await call(req, "overview", async (c) => {
        // Sequential on purpose: both hit the same page, be gentle with Librus.
        const lucky = await c.info.getLuckyNumber().catch(() => null);
        const notifications = await c.info.getNotifications();
        return m.overview(lucky, notifications);
      })
    );
  });

  r.get("/timetable", async (req, res) => {
    const c = new Checker();
    const day = c.date("from", req.query.from, new Date());
    c.done();
    const monday = mondayOf(day);
    const from = fmt(monday);
    const to = fmt(addDays(monday, 6));
    res.json(await call(req, `timetable:${from}`, async (cl) => m.timetable(await cl.calendar.getTimetable(from, to), monday)));
  });

  // Terminarz events of the timetable week (kartkówki, sprawdziany, …), for the lesson rows.
  r.get("/events", async (req, res) => {
    const c = new Checker();
    const day = c.date("from", req.query.from, new Date());
    c.done();
    const monday = mondayOf(day);
    const from = fmt(monday);
    const to = fmt(addDays(monday, 6));
    res.json(await call(req, `events:${from}`, async (cl) => (await loadEvents(cl, { from, to }, m.calendar, librus.log)).events));
  });

  // "Aktywność": what was added to Librus in the last `days` days (default 30), newest first.
  r.get("/activity", async (req, res) => {
    const c = new Checker();
    const days = c.intParam("days", req.query.days, { min: 1, max: 120, def: 30 });
    c.done();
    const since = fmt(addDays(new Date(), -days));
    res.json(
      await call(req, `activity:${days}`, async (cl) => {
        const [items, changes] = await Promise.all([
          loadActivity(cl, { since, limit: 200 }, librus.log),
          loadChanges(cl, new Date(), m.timetable, librus.log),
        ]);
        return { items, changes };
      })
    );
  });

  r.get("/grades", async (req, res) => {
    res.json(
      await call(req, "grades", async (c) => {
        const subjects = m.grades(await c.info.getGrades());
        let computed = null;
        if (typeof c.restGet === "function") {
          try {
            const [grades, categories, names] = await Promise.all(
              ["Grades", "Grades/Categories", "Subjects"].map((e) => c.restGet(e))
            );
            computed = averagesFromRest({ grades, categories, subjects: names });
          } catch (err) {
            if (err?.name !== "LibrusRestError") throw err;
            librus.log?.warn?.("librus.rest.grades", { code: err.code, status: err.status });
          }
        }
        return { subjects, summary: mergeAverages(subjects, computed) };
      })
    );
  });

  r.get("/grades/:id", async (req, res) => {
    const c = new Checker();
    const id = c.intParam("id", req.params.id, { min: 1 });
    const kind = c.oneOf("kind", req.query.kind, ["regular", "point"], "regular");
    c.done();
    const grade = await call(req, `grade:${kind}:${id}`, async (cl) =>
      m.grade(kind === "point" ? await cl.info.getPointGrade(id) : await cl.info.getGrade(id))
    );
    res.json(orNotFound(grade, "Grade"));
  });

  r.get("/absences", async (req, res) => {
    res.json(await call(req, "absences", async (c) => loadAttendance(c, librus.log)));
  });

  r.get("/homework", async (req, res) => {
    const c = new Checker();
    const today = new Date();
    const subjectId = c.intParam("subjectId", req.query.subjectId, { min: -1, def: -1 });
    const from = c.date("from", req.query.from, addDays(today, -14));
    const to = c.date("to", req.query.to, addDays(today, 30));
    if (from && to && (to < from || daysBetween(from, to) > 366)) c.fail("to", "must be >= from and within 366 days");
    c.done();
    const key = `hw:${subjectId}:${fmt(from)}:${fmt(to)}`;
    res.json(
      await call(req, key, async (cl) => {
        const r = await loadHomework(cl, { subjectId, from: fmt(from), to: fmt(to) }, librus.log);
        return r.source === "api" ? r.items : m.homeworkList(r.items).map((h) => ({ ...h, content: null }));
      })
    );
  });

  r.get("/homework/:id", async (req, res) => {
    const c = new Checker();
    const id = c.intParam("id", req.params.id, { min: 1 });
    c.done();
    res.json(orNotFound(await call(req, `hw:${id}`, async (cl) => m.homework(await cl.homework.getHomework(id))), "Homework"));
  });

  r.get("/calendar", async (req, res) => {
    const c = new Checker();
    const now = new Date();
    const month = c.intParam("month", req.query.month, { min: 1, max: 12, def: now.getMonth() + 1 });
    const year = c.intParam("year", req.query.year, { min: 2000, max: 2100, def: now.getFullYear() });
    c.done();
    res.json(await call(req, `cal:${year}-${month}`, async (cl) => m.calendar(await cl.calendar.getCalendar(month, year))));
  });

  r.get("/calendar/:id", async (req, res) => {
    const c = new Checker();
    const id = c.intParam("id", req.params.id, { min: 1 });
    c.done();
    res.json(orNotFound(await call(req, `event:${id}`, async (cl) => m.event(await cl.calendar.getEvent(id))), "Event"));
  });

  r.get("/messages", async (req, res) => {
    const c = new Checker();
    const folder = c.oneOf("folder", req.query.folder, Object.keys(FOLDERS), "inbox");
    c.done();
    res.json(await call(req, `msgs:${folder}`, async (cl) => m.messages(await cl.inbox.listInbox(FOLDERS[folder]))));
  });

  r.get("/messages/:folder/:id", async (req, res) => {
    const c = new Checker();
    const folder = c.oneOf("folder", req.params.folder, Object.keys(FOLDERS));
    const id = c.intParam("id", req.params.id, { min: 1 });
    c.done();
    // Not cached: opening a message changes its read state in Librus.
    const msg = await call(req, null, async (cl) => m.message(await cl.inbox.getMessage(FOLDERS[folder], id), folder));
    res.json(orNotFound(msg, "Message"));
  });

  r.get("/attachments", async (req, res) => {
    const c = new Checker();
    const path = c.string("path", req.query.path, { min: 1, max: 128 });
    if (path && !m.ATTACHMENT_PATH_RE.test(path)) c.fail("path", "must look like wiadomosci/pobierz_zalacznik/<id>/<id>");
    const name = c.string("name", req.query.name, { max: 200, def: "attachment" });
    c.done();
    const data = await call(req, null, (cl) => cl.inbox.getFile(path));
    res.set("Content-Type", "application/octet-stream");
    res.set("Content-Disposition", contentDisposition(name));
    if (data && typeof data.pipe === "function") {
      data.on("error", () => res.destroy());
      data.pipe(res);
    } else {
      res.end(Buffer.isBuffer(data) ? data : Buffer.from(data ?? ""));
    }
  });

  r.get("/announcements", async (req, res) => {
    res.json(await call(req, "announcements", async (c) => m.announcements(await c.inbox.listAnnouncements())));
  });

  return r;
};

module.exports.contentDisposition = contentDisposition;
