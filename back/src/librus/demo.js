"use strict";
// Demo account (login/password from config, "aaa" / "bbb" by default) for showing the app without
// a real Librus account. A client with the same methods as ProxiedLibrus that never touches the
// network: a fictional student whose week, grades, attendance and Terminarz are built around
// today's date, so the app always has something current to show. All names are made up.

const { fmt, addDays, mondayOf } = require("./dates");

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = [
  "08:00 - 08:45", "08:55 - 09:40", "09:50 - 10:35", "10:50 - 11:35",
  "11:45 - 12:30", "12:40 - 13:25", "13:35 - 14:20",
];

const USERS = [
  [1, "Anna", "Nowak"], [2, "Jan", "Zieliński"], [3, "Ewa", "Krawczyk"], [4, "Piotr", "Wiśniewski"],
  [5, "Maria", "Lis"], [6, "Tomasz", "Mazur"], [7, "Katarzyna", "Wójcik"], [8, "Paweł", "Kamiński"],
];
const teacher = (id) => USERS.find((u) => u[0] === id).slice(1).join(" ");

// id, name, teacher, room
const SUBJECTS = [
  [10, "Matematyka", 1, "12"], [11, "Język polski", 3, "5"], [12, "Fizyka", 2, "21"], [13, "Historia", 4, "8"],
  [14, "Biologia", 5, "14"], [15, "Chemia", 6, "17"], [16, "Język angielski", 7, "3"], [17, "Wychowanie fizyczne", 8, "sala gim."],
];
const S = Object.fromEntries(SUBJECTS.map(([id, name, t, room]) => [name, { id, name, teacher: t, room }]));

const WEEK = [
  ["Matematyka", "Język polski", "Fizyka", "Historia", "Język angielski", "Biologia"],
  ["Język angielski", "Matematyka", "Chemia", "Język polski", "Wychowanie fizyczne", "Wychowanie fizyczne"],
  ["Fizyka", "Matematyka", "Język polski", "Biologia", "Historia", "Chemia", "Język angielski"],
  ["Język polski", "Język polski", "Matematyka", "Wychowanie fizyczne", "Fizyka"],
  ["Historia", "Biologia", "Matematyka", "Język angielski", "Chemia"],
];

/** The calendar day in Poland (the server may run in UTC). */
function warsawToday(now = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(now).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Monday..Friday of this week and the next one, as Date objects. */
function schoolDays(today) {
  const mon = mondayOf(today);
  return [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map((i) => addDays(mon, i));
}
/** The n-th school day before today (n ≥ 1), skipping weekends. */
function schoolDayBefore(today, n) {
  let d = today;
  while (n > 0) {
    d = addDays(d, -1);
    if (d.getDay() % 6 !== 0) n--;
  }
  return d;
}
const at = (date, hm) => `${fmt(date)} ${hm}:00`;

function build(now = new Date()) {
  const today = warsawToday(now);
  const ago = (n) => schoolDayBefore(today, n);
  const ahead = schoolDays(today).filter((d) => fmt(d) > fmt(today));
  const semester = today.getMonth() >= 1 && today.getMonth() <= 7 ? 2 : 1;

  // Grades: [subject, value, category, school days ago, time, weight]
  const GRADES = [
    ["Matematyka", "5", "kartkówka", 0, "10:41", 1], ["Fizyka", "3+", "sprawdzian", 1, "13:05", 3],
    ["Język polski", "4", "wypracowanie", 2, "12:20", 2], ["Historia", "5-", "odpowiedź ustna", 3, "11:02", 1],
    ["Język angielski", "6", "kartkówka", 4, "09:31", 1], ["Biologia", "4+", "sprawdzian", 5, "14:10", 3],
    ["Chemia", "2", "kartkówka", 6, "10:15", 1], ["Matematyka", "4", "sprawdzian", 8, "15:40", 3],
    ["Wychowanie fizyczne", "5", "aktywność", 9, "12:30", 1], ["Język polski", "3", "kartkówka", 11, "08:50", 1],
    ["Fizyka", "4", "zadanie domowe", 12, "16:05", 1], ["Historia", "4", "sprawdzian", 14, "13:30", 3],
    ["Język angielski", "5", "sprawdzian", 15, "10:00", 3], ["Matematyka", "3+", "kartkówka", 17, "09:12", 1],
    ["Biologia", "5", "projekt", 19, "17:25", 2], ["Chemia", "4-", "sprawdzian", 21, "11:48", 3],
  ].map(([subject, value, category, n, time, weight], i) => {
    const d = n === 0 ? today : ago(n);
    return { id: 101 + i, subject, value, category, date: fmt(d), added: at(d, time), weight, teacher: S[subject].teacher };
  });
  const gradeCats = [...new Set(GRADES.map((g) => g.category))];

  // Attendance: [school days ago, lessons (1-based), type id]
  const ATT = [[1, [5, 6], 1], [3, [1], 2], [6, [1, 2, 3, 4, 5, 6], 3], [10, [3], 1], [13, [2], 4]];
  const attendances = [];
  let attId = 1;
  for (let n = 1; n <= 25; n++) {
    const d = ago(n);
    const plan = WEEK[(d.getDay() + 6) % 7] || [];
    plan.forEach((subject, i) => {
      const mark = ATT.find(([k, lessons]) => k === n && lessons.includes(i + 1));
      attendances.push({
        Id: attId++, Date: fmt(d), LessonNo: i + 1, Semester: semester, Type: { Id: mark ? mark[2] : 100 },
        Lesson: { Id: S[subject].id }, AddedBy: { Id: S[subject].teacher }, AddDate: at(d, HOURS[i].slice(8)),
      });
    });
  }

  // Terminarz: [subject|null, category, school days ahead (index into `ahead`), lesson, content, added days ago]
  const EVENTS = [
    ["Matematyka", 1, 0, 2, "Funkcja kwadratowa", 0, "07:58"],
    ["Fizyka", 2, 2, 3, "Dynamika, zasady Newtona", 1, "15:20"],
    ["Język angielski", 1, 3, 4, "Unit 5 — słownictwo", 2, "18:02"],
    ["Historia", 2, 5, 1, "Rewolucja francuska", 3, "12:44"],
    [null, 3, 6, null, "Wyjście do teatru po lekcjach", 4, "09:00"],
    ["Chemia", 4, 7, 5, "Doświadczenia z kwasami — przynieść fartuch", 2, "10:30"],
  ].map(([subject, cat, k, lessonNo, content, n, time], i) => {
    const d = ahead[Math.min(k, ahead.length - 1)];
    return { id: 201 + i, subject, cat, date: fmt(d), lessonNo, content, added: at(n === 0 ? today : ago(n), time) };
  });
  const EVENT_CATS = { 1: "kartkówka", 2: "sprawdzian", 3: "wycieczka", 4: "praca klasowa" };

  const HOMEWORK = [
    ["Matematyka", "Zadania 4.12–4.18", "Zbiór zadań, str. 112. Rozwiązania z pełnym tokiem obliczeń.", 1, 2],
    ["Język polski", "Rozprawka: „Lalka”", "Czy Wokulski jest romantykiem? Minimum 300 słów.", 2, 5],
    ["Język angielski", "Workbook p. 46–47", "Exercises 1–5.", 0, 1],
    ["Biologia", "Notatka: układ krwionośny", "Schemat obiegu krwi z opisem.", 6, -2],
    ["Historia", "Oś czasu 1789–1815", "Najważniejsze wydarzenia rewolucji i epoki napoleońskiej.", 9, -5],
  ].map(([subject, topic, text, n, due], i) => {
    const given = n === 0 ? today : ago(n);
    return { id: 301 + i, subject, topic, text, given: fmt(given), due: fmt(addDays(today, due + (due > 0 && addDays(today, due).getDay() % 6 === 0 ? 2 : 0))), added: at(given, "14:30") };
  });

  // This week and next: one cancelled lesson, one substitution (shown in Plan lekcji and Aktywność).
  const cancelled = fmt(ahead[0]);
  const substituted = fmt(ahead[1]);
  const absentTeacher = { date: fmt(ahead[1] || ahead[0]), to: fmt(ahead[2] || ahead[0]) };

  const rest = {
    Users: { Users: USERS.map(([Id, FirstName, LastName]) => ({ Id, FirstName, LastName })) },
    Subjects: { Subjects: SUBJECTS.map(([Id, Name]) => ({ Id, Name })) },
    Lessons: { Lessons: SUBJECTS.map(([id, , t]) => ({ Id: id, Subject: { Id: id }, Teacher: { Id: t } })) },
    Grades: {
      Grades: GRADES.map((g) => ({
        Id: g.id, Grade: g.value, Subject: { Id: S[g.subject].id }, Category: { Id: gradeCats.indexOf(g.category) + 1 },
        AddedBy: { Id: g.teacher }, Date: g.date, AddDate: g.added, Semester: semester, IsConstituent: true,
      })),
    },
    "Grades/Categories": { Categories: gradeCats.map((Name, i) => ({ Id: i + 1, Name })) },
    Attendances: { Attendances: attendances },
    "Attendances/Types": {
      Types: [
        { Id: 1, Name: "Nieobecność", Short: "nb", Standard: true },
        { Id: 2, Name: "Spóźnienie", Short: "sp", Standard: true },
        { Id: 3, Name: "Nieobecność usprawiedliwiona", Short: "u", Standard: true },
        { Id: 4, Name: "Zwolnienie", Short: "zw", Standard: true },
        { Id: 100, Name: "Obecność", Short: "ob", Standard: true },
      ],
    },
    HomeWorks: {
      HomeWorks: EVENTS.map((e) => ({
        Id: e.id, Date: e.date, LessonNo: e.lessonNo, Subject: e.subject ? { Id: S[e.subject].id } : null,
        Category: { Id: e.cat }, Content: e.content, CreatedBy: { Id: e.subject ? S[e.subject].teacher : 1 }, AddDate: e.added,
      })),
    },
    "HomeWorks/Categories": { Categories: Object.entries(EVENT_CATS).map(([Id, Name]) => ({ Id: Number(Id), Name })) },
    HomeWorkAssignments: {
      HomeWorkAssignments: HOMEWORK.map((h) => ({
        Id: h.id, Subject: { Id: S[h.subject].id }, Teacher: { Id: S[h.subject].teacher }, Topic: h.topic, Text: h.text,
        Date: h.added, DueDate: h.due,
      })),
    },
    SchoolNotices: {
      SchoolNotices: [{
        Id: "n1", Subject: "Zebranie z rodzicami", Content: "Zebranie z rodzicami odbędzie się w czwartek o 17:00 w salach wychowawców.",
        StartDate: fmt(ago(2)), CreationDate: at(ago(2), "11:15"), AddedBy: { Id: 3 },
      }],
    },
    TeacherFreeDays: {
      TeacherFreeDays: [{ Id: 1, Teacher: { Id: 6 }, DateFrom: absentTeacher.date, DateTo: absentTeacher.to, Name: "szkolenie" }],
    },
  };

  const lesson = (subject) => ({ subject, teacher: teacher(S[subject].teacher), room: S[subject].room, flag: "", cancelled: false });
  function timetable(from) {
    const monday = mondayOf(new Date(`${from}T12:00:00`));
    const table = {};
    WEEKDAYS.forEach((name, i) => {
      const date = fmt(addDays(monday, i));
      table[name] = (WEEK[i] || []).map((subject, k) => {
        const l = lesson(subject);
        if (date === cancelled && k === 2) return { ...l, cancelled: true, flag: "odwołane" };
        if (date === substituted && k === 1) {
          return { ...lesson("Biologia"), flag: "zastępstwo", original: { subject, teacher: l.teacher, room: l.room } };
        }
        return l;
      });
    });
    return { hours: HOURS, table };
  }

  const gradesHtml = SUBJECTS.map(([, name]) => {
    const mine = GRADES.filter((g) => g.subject === name).map((g) => ({ id: g.id, value: g.value, info: g.category }));
    const nums = mine.map((g) => parseFloat(g.value) + (g.value.endsWith("+") ? 0.5 : g.value.endsWith("-") ? -0.25 : 0));
    const avg = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : NaN;
    const sem = { grades: mine, tempAverage: avg, average: NaN };
    const empty = { grades: [], tempAverage: NaN, average: NaN };
    return { name, semester: semester === 1 ? [sem, empty] : [empty, sem], tempAverage: avg, average: NaN };
  });

  const MESSAGES = [
    [401, 3, "Wycieczka do teatru — zgody", "Proszę o przyniesienie podpisanych zgód do piątku.", 1, false],
    [402, 1, "Poprawa sprawdzianu", "Poprawa sprawdzianu z funkcji odbędzie się we wtorek na 8. lekcji.", 4, true],
    [403, 7, "Konkurs językowy", "Zapraszam chętnych do udziału w szkolnym konkursie języka angielskiego.", 8, true],
  ].map(([id, from, title, content, n, read]) => ({ id, user: teacher(from), title, content, date: at(ago(n), "16:20"), read }));

  return { today, semester, GRADES, EVENTS, EVENT_CATS, HOMEWORK, MESSAGES, rest, timetable, gradesHtml };
}

class NotFound extends Error {
  constructor() {
    super("Not found in the demo account");
    this.response = { status: 404 };
  }
}

/** Same surface as ProxiedLibrus (only what the routes call). */
function createDemoClient({ now = () => new Date() } = {}) {
  const data = () => build(now());
  return {
    demo: true,
    authorize: async () => {},
    serializeCookies: () => ({ demo: true }),
    restGet: async (endpoint) => {
      const json = data().rest[endpoint];
      if (!json) throw new NotFound();
      return json;
    },
    getAttendancePage: async () => "",
    info: {
      getAccountInfo: async () => ({
        student: { nameSurname: "Zuzanna Wiśniewska", class: "2 B", index: "17", educator: "Ewa Krawczyk" },
        account: { nameSurname: "Zuzanna Wiśniewska", login: "demo" },
      }),
      getLuckyNumber: async () => (warsawToday(now()).getDate() % 28) + 1,
      getNotifications: async () => ({ grades: 2, absence: 1, inbox: 1, announcements: 0, calendar: 1, homework: 1 }),
      getGrades: async () => data().gradesHtml,
      getGrade: async (id) => {
        const g = data().GRADES.find((x) => x.id === Number(id));
        if (!g) throw new NotFound();
        return {
          grade: g.value, category: g.category, date: g.date, teacher: teacher(g.teacher), lesson: g.subject,
          inAverage: true, multiplier: String(g.weight), user: teacher(g.teacher), comment: "",
        };
      },
      getPointGrade: async () => {
        throw new NotFound();
      },
    },
    calendar: {
      getTimetable: async (from) => data().timetable(from),
      getCalendar: async (month, year) => {
        const d = data();
        const days = new Map();
        for (const e of d.EVENTS) {
          const [y, m] = e.date.split("-").map(Number);
          if (y !== Number(year) || m !== Number(month)) continue;
          const title = [d.EVENT_CATS[e.cat], e.subject].filter(Boolean).join(", ");
          if (!days.has(e.date)) days.set(e.date, []);
          days.get(e.date).push({ id: e.id, day: e.date, title, info: e.content });
        }
        return [...days.values()];
      },
      getEvent: async (id) => {
        const d = data();
        const e = d.EVENTS.find((x) => x.id === Number(id));
        if (!e) throw new NotFound();
        return {
          date: e.date, lessonNumber: e.lessonNo ? String(e.lessonNo) : "", teacher: e.subject ? teacher(S[e.subject].teacher) : "",
          type: d.EVENT_CATS[e.cat], subject: e.subject || "", room: e.subject ? S[e.subject].room : "",
          description: e.content, added: e.added, timespan: "",
        };
      },
    },
    homework: {
      listHomework: async () => [],
      getHomework: async (id) => {
        const h = data().HOMEWORK.find((x) => x.id === Number(id));
        if (!h) throw new NotFound();
        return { user: teacher(S[h.subject].teacher), title: h.topic, type: "Zadanie domowe", from: h.given, to: h.due, content: h.text };
      },
    },
    inbox: {
      listInbox: async (folder) => (Number(folder) === 5 ? data().MESSAGES.map(({ content, ...m }) => m) : []),
      getMessage: async (folder, id) => {
        const msg = Number(folder) === 5 && data().MESSAGES.find((x) => x.id === Number(id));
        if (!msg) throw new NotFound();
        return { ...msg, files: [] };
      },
      getFile: async () => {
        throw new NotFound();
      },
      listAnnouncements: async () => {
        const n = data().rest.SchoolNotices.SchoolNotices[0];
        return [{ title: n.Subject, user: teacher(3), date: n.StartDate, content: n.Content }];
      },
    },
  };
}

module.exports = { createDemoClient, build, warsawToday };
