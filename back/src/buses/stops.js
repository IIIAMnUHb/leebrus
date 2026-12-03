"use strict";
const fs = require("node:fs");

/** Lowercase + strip Polish (and other) diacritics: "Żeromskiego" → "zeromskiego". */
function normalize(s) {
  return String(s)
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const collator = new Intl.Collator("pl");

class StopIndex {
  /** @param {{id: string, name: string}[]} stops */
  constructor(stops) {
    this.stops = stops
      .filter((s) => s && s.id !== undefined && s.name)
      .map((s) => ({ id: String(s.id), name: String(s.name), key: normalize(s.name) }))
      .sort((a, b) => collator.compare(a.name, b.name) || Number(a.id) - Number(b.id));
    this.byId = new Map(this.stops.map((s) => [s.id, s]));
  }

  static fromFile(path) {
    return new StopIndex(JSON.parse(fs.readFileSync(path, "utf8")));
  }

  get(id) {
    const s = this.byId.get(String(id));
    return s ? { id: s.id, name: s.name } : null;
  }

  search(q = "", limit = 50) {
    const words = normalize(q).split(" ").filter(Boolean);
    let hits = this.stops;
    if (words.length) {
      hits = hits.filter((s) => words.every((w) => s.key.includes(w)));
      const first = words[0];
      // Stable sort keeps the alphabetical order inside each group.
      hits = [...hits].sort((a, b) => Number(!a.key.startsWith(first)) - Number(!b.key.startsWith(first)));
    }
    return { total: hits.length, items: hits.slice(0, limit).map((s) => ({ id: s.id, name: s.name })) };
  }
}

module.exports = { StopIndex, normalize };
