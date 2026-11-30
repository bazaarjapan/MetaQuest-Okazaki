export function normalizeStudentLoginId(value) {
  return typeof value === "string" ? value.normalize("NFKC").trim().toLowerCase() : "";
}

export function normalizeStudentPassword(value) {
  return typeof value === "string" ? value.normalize("NFKC").trim() : "";
}

export function validStudentLoginId(value) {
  return typeof value === "string" && /^s(?:0[1-9]|[12][0-9]|30|-[a-z0-9_-]{10})$/.test(value);
}

export function validStudentPassword(value) {
  return typeof value === "string" && /^(?:[0-9]{4}|[A-Za-z0-9_-]{24})$/.test(value);
}
