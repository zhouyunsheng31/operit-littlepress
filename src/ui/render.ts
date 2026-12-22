/** Renders a LittlePress SurfaceArtifact with native Compose DSL nodes. */

import { resolveValue, setPointer, spansToText } from "./binding.js";

const GAPS: Record<string, number> = { xs: 4, sm: 8, md: 12, lg: 20 };
const ROLE_SIZE: Record<string, number> = { display: 28, title: 22, heading: 18, body: 15, caption: 12 };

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
      let markdown = spansToText(state.dataModel, component.content);
      const role = String(component.role ?? "body");
      if (role === "display" || role === "title") markdown = "# " + markdown;
      else if (role === "heading") markdown = "#".repeat(Math.max(1, Number(component.headingLevel ?? 2))) + " " + markdown;
      if (markdown.trim() === "") return null;
      return UI.Markdown({ text: markdown, fillMaxWidth: true });
    }
    case "LPText_Default": {
      const text = textOf(state, component.text);
      if (text === "") return null;
      const role = String(component.role ?? "body");
      return UI.Text({ text, fontSize: ROLE_SIZE[role] ?? 15, bold: role === "display" || role === "title" });
    }
    case "LPKicker_Default":
      return UI.Text({ text: textOf(state, component.text), fontSize: 12 });
    case "LPMetaRow_Default":
      return UI.Text({ text: textOf(state, component.text), fontSize: 12 });
    case "LPDivider_Default":
      return UI.HorizontalDivider({});
    case "LPBlockquote_Default":
    case "LPCard_Default":
      return UI.Card({ material: true }, childNodes(state, component));
    case "LPActionRow_Default":
      return UI.Row({ fillMaxWidth: true, content: childNodes(state, component) });
    case "LPList_Default": {
      const children = childNodes(state, component);
      const ordered = component.ordered === true;
      const start = Number.isFinite(Number(component.start)) ? Number(component.start) : 1;
      const content: any[] = [];
      children.forEach((node, index) => {
        content.push(UI.Row({ fillMaxWidth: true, content: [
          UI.Text({ text: ordered ? String(start + index) + "." : "•", fontSize: 15 }),
          UI.Spacer({ width: 6 }),
          node,
        ] }));
      });
      return UI.Column({ fillMaxWidth: true, content });
    }
    case "LPListItem_Default": {
      const checked = component.checked;
      const mark = checked === true ? "☑" : checked === false ? "☐" : "";
      const children = childNodes(state, component);
      if (mark === "") return UI.Column({ fillMaxWidth: true, content: children });
      return UI.Row({ fillMaxWidth: true, content: [UI.Text({ text: mark, fontSize: 15 }), UI.Spacer({ width: 6 }), UI.Column({ content: children })] });
    }
    case "LPTable_Default": {
      const lines: string[] = [];
      const renderRow = (cells: any[]): string => cells.map((cell) => textOf(state, cell?.content ?? cell)).join(" | ");
      for (const row of component.header ?? []) lines.push(renderRow(row));
      for (const row of component.rows ?? []) lines.push(renderRow(row));
      for (const row of component.footerRows ?? []) if (Array.isArray(row)) lines.push(renderRow(row));
      const body = lines.filter((line) => line !== "").join("\n");
      return body === "" ? null : UI.Markdown({ text: body, fillMaxWidth: true });
    }
    case "LPCodeBlock_Default": {
      const language = typeof component.language === "string" && component.language !== "" ? component.language : "txt";
      return UI.CodeText({ text: String(component.code ?? ""), filePath: "snippet." + language, fillMaxWidth: true });
    }
    case "LPMath_Default":
      return UI.Text({ text: String(component.tex ?? ""), fontFamily: "monospace" });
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
      return UI.Text({ text: textOf(state, component.label), fontSize: 13 });
    case "LPStat_Default": {
      const value = textOf(state, component.value);
      const unit = textOf(state, component.unit);
      const label = textOf(state, component.label);
      const content: any[] = [UI.Text({ text: unit === "" ? value : value + " " + unit, fontSize: 24, bold: true })];
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 12 }));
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
      if (title !== "") content.push(UI.Text({ text: title, fontSize: 15, bold: true }));
      if (detail !== "") content.push(UI.Text({ text: detail, fontSize: 13 }));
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
      return UI.Row({ content: [
        UI.Checkbox({ checked, onCheckedChange: setChecked, enabled: component.disabled !== true }),
        UI.Text({ text: textOf(state, component.label), fontSize: 15 }),
      ] });
    }
    case "LPSlider_Default": {
      const fieldId = String(component.fieldId ?? "slider");
      const [value, setValue] = ctx.useState("lp-slider-" + fieldId, Number(component.value ?? component.min ?? 0));
      return UI.Slider({ value, onValueChange: setValue, valueRange: [Number(component.min ?? 0), Number(component.max ?? 100)] });
    }
    case "LPImage_Default":
    case "LPIcon_Default":
    case "LPAvatar_Default":
    case "LPSelect_Default":
      return null;
    case "LPAegisBlock_Default": {
      const fallback = component.fallback && typeof component.fallback === "object" ? String(component.fallback.text ?? "") : "";
      return UI.Text({ text: fallback === "" ? "Aegis 程序暂不可用" : fallback, fontSize: 13 });
    }
    default: {
      if (name.startsWith("InsightChart_")) {
        const title = textOf(state, component.title);
        const summary = textOf(state, component.summary);
        const lines = [title, summary].filter((line) => line !== "").join("\n");
        return lines === "" ? null : UI.Markdown({ text: lines, fillMaxWidth: true });
      }
      const children = childNodes(state, component);
      if (children.length > 0) return UI.Column({ fillMaxWidth: true, content: children });
      const label = name === "" ? "未知组件" : name;
      return UI.Text({ text: "[" + label + "]", fontSize: 12 });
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
