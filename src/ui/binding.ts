/** Data-model binding helpers for A2UI component properties. */

export function pointerLookup(dataModel: unknown, path: string): unknown {
  if (path === "" || path === "/") return dataModel;
  const parts = path.split("/").slice(1).map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  let current: any = dataModel;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = Array.isArray(current) ? current[Number(part)] : current[part];
  }
  return current;
}

export function setPointer(target: any, path: string, value: unknown): void {
  const parts = path.split("/").slice(1).map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  if (parts.length === 0) return;
  let current: any = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const key = parts[index];
    if (current[key] === null || typeof current[key] !== "object") current[key] = {};
    current = current[key];
  }
  current[parts[parts.length - 1]] = value;
}

/** Resolves A2UI path bindings and literal wrappers throughout one property tree. */
export function resolveValue(dataModel: unknown, value: any): any {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => resolveValue(dataModel, item));
  const keys = Object.keys(value);
  if (keys.length === 1) {
    const key = keys[0];
    if (key === "path" && typeof value.path === "string") return pointerLookup(dataModel, value.path);
    if (key === "literalString") return value.literalString;
    if (key === "literalNumber") return value.literalNumber;
    if (key === "literalBoolean") return value.literalBoolean;
    if (key === "literal") return value.literal;
  }
  const out: Record<string, unknown> = {};
  for (const key of keys) out[key] = resolveValue(dataModel, value[key]);
  return out;
}

/** Flattens LittlePress rich-text spans into Markdown, resolving path spans. */
export function spansToText(dataModel: unknown, spans: any): string {
  if (!Array.isArray(spans)) return typeof spans === "string" ? spans : "";
  const parts: string[] = [];
  for (const span of spans) {
    if (span === null || typeof span !== "object") {
      parts.push(span === null || span === undefined ? "" : String(span));
      continue;
    }
    let text = typeof span.text === "string" ? span.text : "";
    if (text === "" && typeof span.path === "string") {
      const resolved = pointerLookup(dataModel, span.path);
      text = resolved === null || resolved === undefined ? "" : String(resolved);
    }
    const marks: string[] = Array.isArray(span.marks) ? span.marks.map(String) : [];
    if (marks.includes("code")) text = "`" + text + "`";
    if (marks.includes("italic")) text = "*" + text + "*";
    if (marks.includes("bold")) text = "**" + text + "**";
    if (typeof span.url === "string" && span.url !== "") text = "[" + text + "](" + span.url + ")";
    parts.push(text);
  }
  return parts.join("");
}
