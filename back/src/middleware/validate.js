"use strict";
const { E } = require("../errors");
const { parseDate } = require("../librus/dates");

/** Collects field errors and throws one VALIDATION_ERROR. */
class Checker {
  constructor() {
    this.errors = {};
  }
  fail(field, reason) {
    this.errors[field] = reason;
    return undefined;
  }
  intParam(field, raw, { min = -Infinity, max = Infinity, def } = {}) {
    if (raw === undefined || raw === "") return def;
    if (typeof raw !== "string" || !/^-?\d+$/.test(raw)) return this.fail(field, "must be an integer");
    const n = Number(raw);
    if (n < min || n > max) return this.fail(field, `must be between ${min} and ${max}`);
    return n;
  }
  date(field, raw, def) {
    if (raw === undefined || raw === "") return def;
    return parseDate(raw) || this.fail(field, "must be a valid YYYY-MM-DD date");
  }
  oneOf(field, raw, values, def) {
    if (raw === undefined || raw === "") return def;
    return values.includes(raw) ? raw : this.fail(field, `must be one of: ${values.join(", ")}`);
  }
  string(field, raw, { min = 0, max = Infinity, trim = false, def } = {}) {
    if (raw === undefined && def !== undefined) return def;
    if (typeof raw !== "string") return this.fail(field, "must be a string");
    const v = trim ? raw.trim() : raw;
    if (v.length < min || v.length > max) return this.fail(field, `length must be ${min}-${max}`);
    return v;
  }
  done() {
    if (Object.keys(this.errors).length) throw E.validation(this.errors);
  }
}

module.exports = { Checker };
