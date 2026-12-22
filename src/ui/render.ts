/** Renders a LittlePress SurfaceArtifact with native Compose DSL nodes. */

import { pointerLookup, resolveValue, setPointer, spansToText } from "./binding.js";

const GAPS: Record<string, number> = { xs: 4, sm: 8, md: 12, lg: 20 };

interface Surface {
  ctx: any;
  components: Map<string, any>;
  dataModel: any;
  onAction: (name: string, payload: unknown) => void;
  stack: Set<string>;
}

/** Folds create/update messages into one component table and data model. */
function collect(artifact: any): { components: Map<string, any>; dataModel: any } {
  const components = new Map<string, any>();
  let dataModel: any = {};
  const messages = Array.isArray(artifact?.messages) ? artifact.messages : [];
  for (const message of messages) {
    const create = message?.createSurface;
    if (create) {
      components.clear();
      for (const component of create.components ?? []) {
        if (component && typeof component.id === "string") components.set(component.id, component);
      }
      dataModel = create.dataModel && typeof create.dataModel === "object" ? create.dataModel : {};
      continue;
    }
    const update = message?.updateComponents;
    if (update) {
      for (const component of update.components ?? []) {
        if (component && typeof component.id === "string") components.set(component.id, component);
      }
    }
    const updateData = message?.updateDataModel;
    if (updateData && typeof updateData.path === "string") setPointer(dataModel, updateData.path, updateData.value);
  }
  return { components, dataModel };
}

function findRootId(components: Map<string, any>): string | null {
  if (components.has("root")) return "root";
  const referenced = new Set<string>();
  for (const component of components.values()) {
    if (Array.isArray(component.children)) for (const child of component.children) referenced.add(String(child));
  }
  for (const id of components.keys()) if (!referenced.has(id)) return id;
  return null;
}

function childNodes(state: Surface, component: any): any[] {
  const nodes: any[] = [];
  if (!Array.isArray(component.children)) return nodes;
  for (const child of component.children) {
    const node = renderNode(state, String(child));
    if (node) nodes.push(node);
  }
  return nodes;
}

function renderNode(state: Surface, id: string): any {
  if (state.stack.has(id)) return null;
  const raw = state.components.get(id);
  if (!raw) return null;
  state.stack.add(id);
  try {
    return renderComponent(state, resolveValue(state.dataModel, raw));
  } finally {
    state.stack.delete(id);
  }
}

function textOf(state: Surface, value: any): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return spansToText(state.dataModel, value);
  if (typeof value === "object") {
    if (typeof value.text === "string") return value.text;
    return JSON.stringify(value);
  }
  return String(value);
}

/** Heading sizes for the LP-MDX levels the compiler emits. */
function headingSize(level: number): number {
  if (level <= 1) return 22;
  if (level === 2) return 19;
  if (level === 3) return 17;
  return 15;
}

/** Maps LittlePress rich-text spans into one native inline paragraph. */
function richRuns(state: Surface, spans: any, fontSize: number, fontWeight: string): any[] {
  const runs: any[] = [];
  const push = (text: string, extra?: any): void => {
    if (text === "") return;
    runs.push({ text, fontSize, fontWeight, ...(extra ?? {}) });
  };
  if (!Array.isArray(spans)) {
    if (typeof spans === "string") push(spans);
    return runs;
  }
  for (const span of spans) {
    if (span === null || span === undefined) continue;
    if (typeof span !== "object") {
      push(String(span));
      continue;
    }
    let text = typeof span.text === "string" ? span.text : "";
    if (text === "" && typeof span.path === "string") {
      const resolved = pointerLookup(state.dataModel, span.path);
      text = resolved === null || resolved === undefined ? "" : String(resolved);
    }
    if (text === "") continue;
    const marks: string[] = Array.isArray(span.marks) ? span.marks.map(String) : [];
    const extra: any = {};
    if (marks.includes("bold") || marks.includes("strong")) extra.fontWeight = "bold";
    if (marks.includes("code")) {
      extra.fontFamily = "monospace";
      extra.fontSize = Math.max(12, fontSize - 1);
      extra.textBackgroundColor = state.ctx.MaterialTheme.colorScheme.surfaceVariant.copy({ alpha: 0.7 });
    }
    if (typeof span.url === "string" && span.url !== "") extra.color = "primary";
    push(text, extra);
  }
  return runs;
}

function surfaceVariant(state: Surface, alpha: number): any {
  return state.ctx.MaterialTheme.colorScheme.surfaceVariant.copy({ alpha });
}

/** Builds one native table row whose cells share the remaining width. */
function tableRow(state: Surface, row: any[], bold: boolean, aligns: string[], columns: number): any {
  const ctx = state.ctx;
  const cells: any[] = [];
  for (let index = 0; index < columns; index += 1) {
    const cell = Array.isArray(row) ? row[index] : null;
    const content = cell && typeof cell === "object" ? cell.content : cell;
    const runs = richRuns(state, content, 14, bold ? "bold" : "normal");
    const plain = runs.every(
      (run) => run.fontWeight === (bold ? "bold" : "normal") && run.fontFamily === undefined && run.color === undefined
    );
    const align = aligns[index] ?? "start";
    const node =
      runs.length === 0
        ? ctx.UI.Text({ text: "", fontSize: 14 })
        : plain
          ? ctx.UI.Text({
              text: runs.map((run) => run.text).join(""),
              fontSize: 14,
              fontWeight: bold ? "bold" : "normal",
              textAlign: align,
              fillMaxWidth: true,
            })
          : ctx.UI.RichText({ spans: runs, fillMaxWidth: true });
    cells.push(ctx.UI.Column({ weight: 1, content: [node] }));
  }
  return ctx.UI.Row({ fillMaxWidth: true, spacing: 8, paddingVertical: 6, content: cells });
}

function renderComponent(state: Surface, component: any): any {
  const ctx = state.ctx;
  const UI = ctx.UI;
  const name = typeof component.component === "string" ? component.component : "";
  switch (name) {
    case "LPStack_Default": {
      const gap = GAPS[String(component.gap ?? "md")] ?? 12;
      const children = childNodes(state, component);
      const content: any[] = [];
      children.forEach((node, index) => {
        if (index > 0) content.push(component.axis === "horizontal" ? UI.Spacer({ width: gap }) : UI.Spacer({ height: gap }));
        content.push(node);
      });
      return component.axis === "horizontal"
        ? UI.Row({ fillMaxWidth: true, content })
        : UI.Column({ fillMaxWidth: true, content });
    }
    case "LPRichText_Default": {
      const role = String(component.role ?? "body");
      const level = Number(component.headingLevel ?? 2);
      const size = role === "display" ? 26 : role === "title" ? headingSize(1) : role === "heading" ? headingSize(level) : 15;
      const weight = role === "display" || role === "title" || role === "heading" ? "bold" : "normal";
      const runs = richRuns(state, component.content, size, weight);
      if (runs.length === 0) return null;
      return UI.RichText({ spans: runs, fillMaxWidth: true });
    }
    case "LPText_Default": {
      const text = textOf(state, component.text);
      if (text === "") return null;
      const role = String(component.role ?? "body");
      return UI.Text({ text, fontSize: role === "caption" ? 12 : 15, fontWeight: role === "display" || role === "title" ? "bold" : "normal" });
    }
    case "LPKicker_Default":
      return UI.Text({ text: textOf(state, component.text), fontSize: 11, fontWeight: "bold", color: "primary" });
    case "LPMetaRow_Default":
      return UI.Text({ text: textOf(state, component.text), fontSize: 12, color: "onSurfaceVariant" });
    case "LPDivider_Default":
      return UI.HorizontalDivider({});
    case "LPBlockquote_Default":
      return UI.Card(
        {
          fillMaxWidth: true,
          containerColor: surfaceVariant(state, 0.55),
          shape: { cornerRadius: 10 },
          elevation: 0,
          paddingHorizontal: 12,
          paddingVertical: 8,
        },
        [UI.Column({ fillMaxWidth: true, spacing: 6, content: childNodes(state, component) })]
      );
    case "LPCard_Default":
      return UI.Card(
        {
          fillMaxWidth: true,
          containerColor: surfaceVariant(state, 0.35),
          shape: { cornerRadius: 12 },
          elevation: 0,
          padding: 12,
        },
        [UI.Column({ fillMaxWidth: true, spacing: 8, content: childNodes(state, component) })]
      );
    case "LPActionRow_Default":
      return UI.Row({ fillMaxWidth: true, content: childNodes(state, component) });
    case "LPList_Default": {
      const children = childNodes(state, component);
      const ordered = component.ordered === true;
      const start = Number.isFinite(Number(component.start)) ? Number(component.start) : 1;
      const content: any[] = [];
      children.forEach((node, index) => {
        content.push(
          UI.Row({
            fillMaxWidth: true,
            content: [
              UI.Text({ text: ordered ? String(start + index) + "." : "\u2022", fontSize: 15, color: "onSurfaceVariant" }),
              UI.Spacer({ width: 6 }),
              UI.Column({ weight: 1, content: [node] }),
            ],
          })
        );
      });
      return UI.Column({ fillMaxWidth: true, spacing: 4, content });
    }
    case "LPListItem_Default": {
      const checked = component.checked;
      const mark = checked === true ? "\u2611" : checked === false ? "\u2610" : "";
      const children = childNodes(state, component);
      if (mark === "") return UI.Column({ fillMaxWidth: true, spacing: 4, content: children });
      return UI.Row({
        fillMaxWidth: true,
        content: [UI.Text({ text: mark, fontSize: 15 }), UI.Spacer({ width: 6 }), UI.Column({ weight: 1, spacing: 4, content: children })],
      });
    }
    case "LPTable_Default": {
      const aligns: string[] = Array.isArray(component.columns)
        ? component.columns.map((column: any) => String(column?.align ?? "start"))
        : [];
      const header: any[][] = Array.isArray(component.header) ? component.header : [];
      const rows: any[][] = Array.isArray(component.rows) ? component.rows : [];
      const columns = Math.max(
        1,
        aligns.length,
        ...header.map((row) => row.length),
        ...rows.map((row) => row.length)
      );
      const content: any[] = [];
      for (const row of header) content.push(tableRow(state, row, true, aligns, columns));
      if (header.length > 0 && rows.length > 0) content.push(UI.HorizontalDivider({}));
      rows.forEach((row, index) => {
        if (index > 0) content.push(UI.HorizontalDivider({}));
        content.push(tableRow(state, row, false, aligns, columns));
      });
      if (content.length === 0) return null;
      return UI.Card(
        {
          fillMaxWidth: true,
          containerColor: surfaceVariant(state, 0.3),
          shape: { cornerRadius: 10 },
          elevation: 0,
          paddingHorizontal: 12,
          paddingVertical: 4,
        },
        [UI.Column({ fillMaxWidth: true, content })]
      );
    }
    case "LPCodeBlock_Default": {
      const language = typeof component.language === "string" && component.language !== "" ? component.language : "txt";
      return UI.CodeText({ text: String(component.code ?? ""), filePath: "snippet." + language, fillMaxWidth: true });
    }
    case "LPMath_Default":
      return UI.Text({ text: String(component.tex ?? ""), fontFamily: "monospace", fontSize: 15 });
    case "LPButton_Default": {
      const label = textOf(state, component.label);
      const tap = component.tapAction;
      const actionName = tap && typeof tap === "object" ? String(tap.name ?? tap.action ?? tap.type ?? "") : "";
      return UI.Button({
        text: label === "" ? "操作" : label,
        enabled: component.disabled !== true,
        onClick: () => state.onAction(actionName, tap && typeof tap === "object" ? tap.payload : undefined),
      });
    }
    case "LPChip_Default":
      return UI.Box(
        {
          background: surfaceVariant(state, 0.7),
          backgroundShape: { cornerRadius: 12 },
          paddingHorizontal: 8,
          paddingVertical: 2,
          content: [UI.Text({ text: textOf(state, component.label), fontSize: 12, color: "onSurfaceVariant" })],
        }
      );
    case "LPStat_Default": {
      const value = textOf(state, component.value);
      const unit = textOf(state, component.unit);
      const label = textOf(state, component.label);
      const content: any[] = [
        UI.Text({ text: unit === "" ? value : value + " " + unit, fontSize: 26, fontWeight: "bold" }),
      ];
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 12, color: "onSurfaceVariant" }));
      return UI.Column({ content });
    }
    case "LPProgress_Default": {
      const value = Number(component.value ?? 0);
      const total = Number(component.total ?? 100);
      const ratio = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
      const content: any[] = [];
      const label = textOf(state, component.label);
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 13 }));
      content.push(UI.LinearProgressIndicator({ progress: ratio, fillMaxWidth: true }));
      return UI.Column({ content });
    }
    case "LPAsyncState_Default": {
      const title = textOf(state, component.title);
      const detail = textOf(state, component.detail);
      const content: any[] = [];
      if (title !== "") content.push(UI.Text({ text: title, fontSize: 15, fontWeight: "bold" }));
      if (detail !== "") content.push(UI.Text({ text: detail, fontSize: 13, color: "onSurfaceVariant" }));
      return content.length === 0 ? null : UI.Column({ content });
    }
    case "LPInputField_Default": {
      const fieldId = String(component.fieldId ?? "field");
      const [value, setValue] = ctx.useState("lp-field-" + fieldId, String(component.value ?? ""));
      return UI.TextField({
        value,
        onValueChange: setValue,
        label: textOf(state, component.label),
        placeholder: textOf(state, component.placeholder),
        enabled: component.disabled !== true,
        fillMaxWidth: true,
      });
    }
    case "LPCheckbox_Default": {
      const fieldId = String(component.fieldId ?? "checkbox");
      const [checked, setChecked] = ctx.useState("lp-check-" + fieldId, component.value === true);
      return UI.Row({
        content: [
          UI.Checkbox({ checked, onCheckedChange: setChecked, enabled: component.disabled !== true }),
          UI.Text({ text: textOf(state, component.label), fontSize: 15 }),
        ],
      });
    }
    case "LPSlider_Default": {
      const fieldId = String(component.fieldId ?? "slider");
      const [value, setValue] = ctx.useState("lp-slider-" + fieldId, Number(component.value ?? component.min ?? 0));
      return UI.Slider({
        value,
        onValueChange: setValue,
        valueRange: [Number(component.min ?? 0), Number(component.max ?? 100)],
      });
    }
    case "LPImage_Default":
    case "LPIcon_Default":
    case "LPAvatar_Default":
    case "LPSelect_Default":
      return null;
    case "LPAegisBlock_Default": {
      const fallback = component.fallback && typeof component.fallback === "object" ? String(component.fallback.text ?? "") : "";
      return UI.Text({ text: fallback === "" ? "Aegis 程序暂不可用" : fallback, fontSize: 13, color: "onSurfaceVariant" });
    }
    default: {
      if (name.startsWith("InsightChart_")) {
        const title = textOf(state, component.title);
        const summary = textOf(state, component.summary);
        const content: any[] = [];
        if (title !== "") content.push(UI.Text({ text: title, fontSize: 15, fontWeight: "bold" }));
        if (summary !== "") content.push(UI.Text({ text: summary, fontSize: 13, color: "onSurfaceVariant" }));
        return content.length === 0 ? null : UI.Column({ content });
      }
      const children = childNodes(state, component);
      if (children.length > 0) return UI.Column({ fillMaxWidth: true, content: children });
      const label = name === "" ? "未知组件" : name;
      return UI.Text({ text: "[" + label + "]", fontSize: 12, color: "onSurfaceVariant" });
    }
  }
}

export function renderArtifact(ctx: any, artifact: any, onAction: (name: string, payload: unknown) => void): any {
  const { components, dataModel } = collect(artifact);
  const rootId = findRootId(components);
  if (rootId === null) return ctx.UI.Text({ text: "LittlePress: 空界面" });
  const state: Surface = { ctx, components, dataModel, onAction, stack: new Set<string>() };
  return renderNode(state, rootId);
}
