// iOS system colours for subjects (stable per name) and grades.
const SUBJECT_COLORS = ["red", "orange", "yellow", "green", "mint", "teal", "cyan", "blue", "indigo", "purple", "pink", "brown"];

// Common Polish school subjects get fixed, distinct colours; others are hashed.
const KNOWN = [
  ["matematyk", "blue"], ["polski", "red"], ["angielski", "indigo"], ["niemiecki", "brown"], ["francuski", "pink"],
  ["hiszpański", "pink"], ["rosyjski", "brown"], ["histori", "orange"], ["biologi", "green"], ["chemi", "mint"],
  ["fizyk", "purple"], ["geografi", "teal"], ["informatyk", "cyan"], ["wychowanie fizyczne", "yellow"],
  ["religi", "gray"], ["etyk", "gray"], ["wiedza o społeczeństwie", "pink"], ["godzina wychowawcza", "gray"],
  ["edukacja dla bezpieczeństwa", "red"], ["plastyk", "pink"], ["muzyk", "purple"], ["przedsiębiorczo", "green"],
];

export function subjectColor(name = "") {
  const n = name.toLowerCase();
  const hit = KNOWN.find(([k]) => n.includes(k));
  if (hit) return hit[1];
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return SUBJECT_COLORS[h % SUBJECT_COLORS.length];
}

/** Polish school grades 1–6 (+/−), anything else (np, bz, +) is neutral. */
export function gradeColor(value = "") {
  const n = parseInt(value, 10);
  if (n >= 5) return "green";
  if (n === 4) return "teal";
  if (n === 3) return "yellow";
  if (n === 2) return "orange";
  if (n === 1) return "red";
  return "gray";
}

const KIND_COLOR = { present: "green", late: "orange", absent: "red", excused: "teal", released: "gray" };

/** Colour of an attendance mark: by its base type when known (API), else by the Librus symbol. */
export function absenceColor(type = "", kind) {
  if (kind && KIND_COLOR[kind]) return KIND_COLOR[kind];
  const v = type.toLowerCase();
  if (v === "ob") return "green";
  if (v === "nb") return "red";
  if (v === "u" || v === "ns") return "teal";
  if (v === "sp") return "orange";
  return "gray";
}
