/** Renders a LittlePress SurfaceArtifact with native Compose DSL nodes. */

import { pointerLookup, resolveValue, setPointer, spansToText } from "./binding.js";

const GAPS: Record<string, number> = { xs: 4, sm: 8, md: 12, lg: 20 };
const PADDINGS: Record<string, number> = { none: 0, xs: 4, sm: 8, md: 12, lg: 16, compact: 8, standard: 12 };
const RADII: Record<string, number> = { none: 0, sm: 6, md: 10, lg: 16, full: 999 };
const ICON_SIZES: Record<string, number> = { sm: 16, md: 20, lg: 26 };

interface Surface {
  ctx: any;
  components: Map<string, any>;
  dataModel: any;
  chatId: string;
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
  let resolved: any = null;
  try {
    resolved = resolveValue(state.dataModel, raw);
    return renderComponent(state, resolved);
  } catch (failure) {
    const label = typeof resolved?.component === "string" ? resolved.component : "组件";
    return state.ctx.UI.Text({ text: "[" + label + " 渲染失败] " + String(failure).slice(0, 120), fontSize: 12, color: "error" });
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

function colorOf(state: Surface, name: string, fallback = "surface"): any {
  const colorScheme = state.ctx.MaterialTheme.colorScheme;
  const token = colorScheme[name];
  if (token !== undefined && token !== null) return token;
  const backup = colorScheme[fallback];
  return backup === undefined || backup === null ? "primary" : backup;
}

function scheme(state: Surface, name: string): any {
  const colorScheme = state.ctx.MaterialTheme.colorScheme;
  const token = colorScheme[name];
  return token === undefined || token === null ? "primary" : token;
}

/** Maps a LittlePress tone or background token to a themed container color. */
function background(state: Surface, value: any): any {
  const key = String(value ?? "none");
  switch (key) {
    case "surface":
      return scheme(state, "surface");
    case "muted":
      return scheme(state, "surfaceVariant").copy({ alpha: 0.55 });
    case "accent":
    case "positive":
    case "success":
      return scheme(state, "primaryContainer");
    case "secondary":
    case "warning":
      return scheme(state, "secondaryContainer");
    case "info":
      return scheme(state, "tertiaryContainer");
    case "danger":
      return scheme(state, "errorContainer");
    default:
      return undefined;
  }
}

/** Maps a LittlePress tone to a foreground token name. */
function foreground(tone: any): string {
  switch (String(tone ?? "default")) {
    case "accent":
      return "primary";
    case "danger":
      return "error";
    case "muted":
      return "onSurfaceVariant";
    case "positive":
    case "success":
    case "info":
    case "warning":
    case "secondary":
      return "primary";
    default:
      return "onSurface";
  }
}

function headingSize(level: number): number {
  if (level <= 1) return 22;
  if (level === 2) return 19;
  if (level === 3) return 17;
  return 15;
}

/** Maps LittlePress rich-text spans into one native inline paragraph. */
function richRuns(state: Surface, spans: any, fontSize: number, fontWeight: string, tone?: any): any[] {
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
      extra.textBackgroundColor = scheme(state, "surfaceVariant").copy({ alpha: 0.7 });
    }
    if (marks.includes("strikethrough")) extra.color = "onSurfaceVariant";
    if (typeof span.url === "string" && span.url !== "") extra.color = "primary";
    if (tone !== undefined && tone !== "default" && extra.color === undefined) extra.color = foreground(tone);
    push(text, extra);
  }
  return runs;
}

function surfaceVariant(state: Surface, alpha: number): any {
  return scheme(state, "surfaceVariant").copy({ alpha });
}

/** Renders a stack (row, col or box) with the layout tokens LP-MDX emits. */
function renderStack(state: Surface, component: any): any {
  const UI = state.ctx.UI;
  const horizontal = component.axis === "horizontal";
  const gap = GAPS[String(component.gap ?? "md")] ?? 12;
  const justify = String(component.justify ?? "start");
  const children = childNodes(state, component);
  const spaced = justify === "start" || justify === "center" || justify === "end";
  const content: any[] = [];
  children.forEach((node, index) => {
    if (index > 0 && spaced) content.push(horizontal ? UI.Spacer({ width: gap }) : UI.Spacer({ height: gap }));
    content.push(node);
  });
  const props: any = { fillMaxWidth: true, content };
  const bg = background(state, component.background);
  if (bg !== undefined) props.background = bg;
  if (typeof component.radius === "string") props.backgroundShape = { cornerRadius: RADII[component.radius] ?? 10 };
  const padding = PADDINGS[String(component.padding ?? "none")] ?? 0;
  if (padding > 0) props.padding = padding;
  const align = String(component.align ?? "stretch");
  if (horizontal) {
    if (align === "center") props.verticalAlignment = "center";
    else if (align === "end") props.verticalAlignment = "bottom";
    else if (align === "start") props.verticalAlignment = "top";
    if (justify === "center") props.horizontalArrangement = "center";
    else if (justify === "end") props.horizontalArrangement = "end";
    else if (justify === "between") props.horizontalArrangement = "spaceBetween";
    return UI.Row(props);
  }
  if (align === "center") props.horizontalAlignment = "center";
  else if (align === "end") props.horizontalAlignment = "end";
  else if (align === "start") props.horizontalAlignment = "start";
  if (justify === "center") props.verticalArrangement = "center";
  else if (justify === "end") props.verticalArrangement = "end";
  return UI.Column(props);
}

/** Lays children out in a fixed column grid, padding short rows with spacers. */
function renderGrid(state: Surface, component: any): any {
  const UI = state.ctx.UI;
  const columns = Math.max(1, Math.min(4, Number(component.columns ?? 2) || 2));
  const gap = GAPS[String(component.gap ?? "md")] ?? 12;
  const children = childNodes(state, component);
  const rows: any[] = [];
  for (let index = 0; index < children.length; index += columns) {
    const slice = children.slice(index, index + columns);
    const cells: any[] = [];
    for (let cell = 0; cell < columns; cell += 1) {
      if (cell > 0) cells.push(UI.Spacer({ width: gap }));
      const node = slice[cell];
      cells.push(UI.Column({ weight: 1, content: [node ?? UI.Spacer({ height: 1 })] }));
    }
    if (rows.length > 0) rows.push(UI.Spacer({ height: gap }));
    rows.push(UI.Row({ fillMaxWidth: true, content: cells }));
  }
  return UI.Column({ fillMaxWidth: true, content: rows });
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
  return ctx.UI.Row({ fillMaxWidth: true, spacing: 10, paddingVertical: 9, content: cells });
}

/** Resolves option lists the compiler stores under /answer/options. */
function resolveOptions(state: Surface, value: any): { value: string; label: string }[] {
  const list = Array.isArray(value) ? value : [];
  const options: { value: string; label: string }[] = [];
  for (const item of list) {
    if (item === null || typeof item !== "object") continue;
    options.push({ value: String(item.value ?? ""), label: String(item.label ?? item.value ?? "") });
  }
  return options;
}

/** Runs one button tap: host clipboard, follow-up message or the screen action callback. */
function runButtonAction(state: Surface, component: any): void {
  const ctx = state.ctx;
  const tap = component.tapAction;
  const label = textOf(state, component.label);
  const call = tap && typeof tap === "object" && tap.functionCall ? tap.functionCall : null;
  if (call) {
    const fn = String(call.call ?? "");
    const args = call.args && typeof call.args === "object" ? call.args : {};
    if (fn === "copyText") {
      const text = textOf(state, args.text);
      try {
        const clipboard = typeof Tools !== "undefined" && Tools && Tools.System ? Tools.System.setClipboardText : null;
        if (typeof clipboard === "function") {
          void Promise.resolve(clipboard.call(Tools.System, text)).then(() => ctx.showToast("已复制"));
          return;
        }
      } catch {
        // fall through to the toast-only path
      }
      void ctx.showToast("已复制: " + text.slice(0, 40));
      return;
    }
    void ctx.showToast("LittlePress: " + (fn === "" ? label : fn));
    return;
  }
  const event = tap && typeof tap === "object" && tap.event ? tap.event : null;
  if (event && String(event.name) === "followUp") {
    const context = event.context && typeof event.context === "object" ? event.context : {};
    const query = String(context.query ?? label);
    if (state.chatId.trim() === "") {
      void ctx.showToast("无法发送追问：缺少会话");
      return;
    }
    try {
      const chat = typeof Tools !== "undefined" && Tools && Tools.Chat ? Tools.Chat : null;
      if (!chat || typeof chat.sendMessage !== "function") throw new Error("Chat 工具不可用");
      void Promise.resolve(
        chat.sendMessage({
          kind: "submit",
          chatId: state.chatId,
          runtime: "main",
          notifyReply: false,
          turn: { kind: "execute" },
          input: { text: query, attachments: [], replyToMessageTimestamp: null },
        })
      ).catch((failure: unknown) => ctx.showToast("追问失败: " + String(failure)));
    } catch (failure) {
      void ctx.showToast("追问失败: " + String(failure));
    }
    return;
  }
  const name = tap && typeof tap === "object" ? String(tap.name ?? tap.action ?? tap.type ?? "") : "";
  state.onAction(name === "" ? label : name, tap && typeof tap === "object" ? tap.payload : undefined);
}

function renderComponent(state: Surface, component: any): any {
  const ctx = state.ctx;
  const UI = ctx.UI;
  const name = typeof component.component === "string" ? component.component : "";
  const key = String(component.id ?? "node");
  switch (name) {
    case "LPStack_Default":
      return renderStack(state, component);
    case "LPGrid_Default":
    case "LPFlow_Default":
      return renderGrid(state, component);
    case "LPPager_Default": {
      const children = childNodes(state, component);
      if (children.length === 0) return null;
      const label = textOf(state, component.label);
      const content: any[] = [];
      if (label !== "") content.push(UI.Text({ text: label + "（" + children.length + " 项）", fontSize: 12, color: "onSurfaceVariant" }));
      children.forEach((node, index) => {
        content.push(UI.Card({ fillMaxWidth: true, elevation: 0, containerColor: surfaceVariant(state, 0.3), shape: { cornerRadius: 10 }, padding: 10 }, [
          UI.Column({ fillMaxWidth: true, spacing: 6, content: [UI.Text({ text: String(index + 1) + "/" + children.length, fontSize: 11, color: "onSurfaceVariant" }), node] }),
        ]));
      });
      return UI.Column({ fillMaxWidth: true, spacing: 6, content });
    }
    case "LPPopover_Default": {
      const children = childNodes(state, component);
      const label = textOf(state, component.label);
      const [open, setOpen] = ctx.useState("lp-pop-" + key, false);
      const content: any[] = [
        UI.Button({ text: (open ? "收起 " : "展开 ") + (label === "" ? "浮层" : label), onClick: () => setOpen(!open) }),
      ];
      if (open) content.push(UI.Card({ fillMaxWidth: true, elevation: 0, containerColor: surfaceVariant(state, 0.4), shape: { cornerRadius: 10 }, padding: 12 }, children));
      return UI.Column({ fillMaxWidth: true, spacing: 6, content });
    }
    case "LPRichText_Default": {
      const role = String(component.role ?? "body");
      const level = Number(component.headingLevel ?? 2);
      const size = role === "display" ? 26 : role === "title" ? headingSize(1) : role === "heading" ? headingSize(level) : role === "caption" ? 12 : 15;
      const weight = role === "display" || role === "title" || role === "heading" ? "bold" : "normal";
      const runs = richRuns(state, component.content, size, weight, component.tone);
      if (runs.length === 0) return null;
      const props: any = { spans: runs, fillMaxWidth: true };
      if (role === "title" || role === "display") props.paddingVertical = 4;
      else if (role === "heading") props.paddingVertical = 2;
      return UI.RichText(props);
    }
    case "LPText_Default": {
      const text = textOf(state, component.text);
      if (text === "") return null;
      const role = String(component.role ?? "body");
      return UI.Text({ text, fontSize: role === "caption" ? 12 : 15, color: foreground(component.tone) });
    }
    case "LPKicker_Default":
      return UI.Text({ text: textOf(state, component.text), fontSize: 11, fontWeight: "bold", color: "primary" });
    case "LPMetaRow_Default":
      return UI.Text({ text: textOf(state, component.text), fontSize: 12, color: "onSurfaceVariant" });
    case "LPDivider_Default":
      return UI.HorizontalDivider({});
    case "LPChip_Default": {
      const label = textOf(state, component.label);
      if (label === "") return null;
      const bg = background(state, component.tone) ?? surfaceVariant(state, 0.7);
      const fg = component.tone === "accent" || component.tone === "positive" ? "onPrimaryContainer" : "onSurfaceVariant";
      return UI.Box({
        background: bg,
        backgroundShape: { cornerRadius: RADII.full },
        paddingHorizontal: 8,
        paddingVertical: 2,
        content: [UI.Text({ text: label, fontSize: component.size === "sm" ? 11 : 12, color: fg })],
      });
    }
    case "LPIcon_Default": {
      const iconName = String(component.name ?? "circle");
      const size = ICON_SIZES[String(component.size ?? "md")] ?? 20;
      const label = textOf(state, component.label);
      const glyph = UI.Icon({ name: iconName, size, tint: component.tone === "muted" ? "onSurfaceVariant" : "primary" });
      if (label === "") return glyph;
      return UI.Row({ spacing: 6, verticalAlignment: "center", content: [glyph, UI.Text({ text: label, fontSize: 13 })] });
    }
    case "LPBlockquote_Default":
      return UI.Card(
        {
          fillMaxWidth: true,
          containerColor: colorOf(state, "primaryContainer").copy({ alpha: 0.3 }),
          shape: { cornerRadius: 10 },
          border: { width: 1, color: colorOf(state, "primary"), alpha: 0.35 },
          elevation: 0,
          paddingHorizontal: 12,
          paddingVertical: 10,
        },
        [UI.Column({ fillMaxWidth: true, spacing: 6, content: childNodes(state, component) })]
      );
    case "LPCard_Default": {
      const padding = PADDINGS[String(component.padding ?? "standard")] ?? 12;
      const bg = background(state, component.tone === "default" || component.tone === undefined ? "muted" : component.tone);
      const props: any = {
        fillMaxWidth: true,
        containerColor: bg ?? colorOf(state, "surface"),
        shape: { cornerRadius: RADII[String(component.radius ?? "md")] ?? 12 },
        elevation: component.variant === "elevated" ? 2 : 0,
        padding,
      };
      if (component.variant === "outline") props.border = { width: 1, color: colorOf(state, "outlineVariant", "surfaceVariant"), alpha: 0.6 };
      return UI.Card(props, [UI.Column({ fillMaxWidth: true, spacing: 8, content: childNodes(state, component) })]);
    }
    case "LPActionRow_Default":
      return UI.FlowRow({ fillMaxWidth: true, content: childNodes(state, component) });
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
              UI.Text({ text: ordered ? String(start + index) + "." : "\u2022", fontSize: 15, color: "primary" }),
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
      const columns = Math.max(1, aligns.length, ...header.map((row) => row.length), ...rows.map((row) => row.length));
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
          containerColor: colorOf(state, "surface"),
          shape: { cornerRadius: 12 },
          border: { width: 1, color: colorOf(state, "outlineVariant", "surfaceVariant"), alpha: 0.5 },
          elevation: 0,
          paddingHorizontal: 12,
          paddingVertical: 2,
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
    case "LPImage_Default": {
      const source = resolveValue(state.dataModel, component.source);
      const url = typeof source === "string" ? source : "";
      const alt = textOf(state, component.alt);
      const caption = textOf(state, component.caption);
      const content: any[] = [
        UI.Box({
          fillMaxWidth: true,
          height: component.ratio === "wide" || component.ratio === "feature" ? 140 : 120,
          background: surfaceVariant(state, 0.5),
          backgroundShape: { cornerRadius: 10 },
          contentAlignment: "center",
          content: [UI.Text({ text: alt === "" ? "\u56fe\u50cf" : alt, fontSize: 13, color: "onSurfaceVariant" })],
        }),
      ];
      if (caption !== "") content.push(UI.Text({ text: caption, fontSize: 12, color: "onSurfaceVariant" }));
      if (url !== "") content.push(UI.Text({ text: url, fontSize: 11, color: "onSurfaceVariant" }));
      return UI.Column({ fillMaxWidth: true, spacing: 4, content });
    }
    case "LPButton_Default": {
      const label = textOf(state, component.label);
      return UI.Button({
        text: label === "" ? "操作" : label,
        enabled: component.disabled !== true,
        fillMaxWidth: component.fullWidth === true,
        onClick: () => runButtonAction(state, component),
      });
    }
    case "LPInputField_Default": {
      const fieldId = String(component.fieldId ?? "field");
      const initial = resolveValue(state.dataModel, component.value);
      const [value, setValue] = ctx.useState("lp-field-" + fieldId, typeof initial === "string" ? initial : "");
      const multiline = String(component.inputType ?? "text") === "textarea";
      const label = textOf(state, component.label);
      const content: any[] = [];
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 12, color: "onSurfaceVariant" }));
      content.push(
        UI.TextField({
          value: String(value ?? ""),
          onValueChange: setValue,
          placeholder: textOf(state, component.placeholder),
          enabled: component.disabled !== true,
          singleLine: !multiline,
          minLines: multiline ? Number(component.rows ?? 3) : 1,
          fillMaxWidth: true,
        })
      );
      return UI.Column({ fillMaxWidth: true, spacing: 4, content });
    }
    case "LPSelect_Default": {
      const fieldId = String(component.fieldId ?? "select");
      const options = resolveOptions(state, component.options);
      const initial = resolveValue(state.dataModel, component.value);
      const [value, setValue] = ctx.useState("lp-select-" + fieldId, typeof initial === "string" ? initial : "");
      const label = textOf(state, component.label);
      const content: any[] = [];
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 13, color: "onSurfaceVariant" }));
      const chips: any[] = [];
      for (const option of options) {
        const selected = option.value === value;
        chips.push(
          UI.Row({
            onClick: () => setValue(option.value),
            background: selected ? scheme(state, "primaryContainer") : surfaceVariant(state, 0.5),
            backgroundShape: { cornerRadius: RADII.full },
            paddingHorizontal: 10,
            paddingVertical: 4,
            content: [UI.Text({ text: option.label, fontSize: 13, color: selected ? "onPrimaryContainer" : "onSurfaceVariant" })],
          })
        );
        chips.push(UI.Spacer({ width: 6 }));
      }
      content.push(UI.FlowRow({ fillMaxWidth: true, content: chips }));
      return UI.Column({ fillMaxWidth: true, spacing: 6, content });
    }
    case "LPChoiceGroup_Default": {
      const fieldId = String(component.fieldId ?? "choice");
      const options = resolveOptions(state, component.options);
      const initial = resolveValue(state.dataModel, component.value);
      const [value, setValue] = ctx.useState("lp-choice-" + fieldId, typeof initial === "string" ? initial : "");
      const label = textOf(state, component.label);
      const content: any[] = [];
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 13, color: "onSurfaceVariant" }));
      for (const option of options) {
        const selected = option.value === value;
        content.push(
          UI.Row({
            onClick: () => setValue(option.value),
            fillMaxWidth: true,
            spacing: 8,
            verticalAlignment: "center",
            paddingVertical: 4,
            content: [
              UI.Text({ text: selected ? "\u25c9" : "\u25cb", fontSize: 15, color: selected ? "primary" : "onSurfaceVariant" }),
              UI.Text({ text: option.label, fontSize: 14 }),
            ],
          })
        );
      }
      return UI.Column({ fillMaxWidth: true, spacing: 2, content });
    }
    case "LPCheckbox_Default": {
      const fieldId = String(component.fieldId ?? "checkbox");
      const initial = resolveValue(state.dataModel, component.value);
      const [checked, setChecked] = ctx.useState("lp-check-" + fieldId, initial === true);
      return UI.Row({
        spacing: 6,
        verticalAlignment: "center",
        content: [
          UI.Checkbox({ checked, onCheckedChange: setChecked, enabled: component.disabled !== true }),
          UI.Text({ text: textOf(state, component.label), fontSize: 15 }),
        ],
      });
    }
    case "LPSlider_Default": {
      const fieldId = String(component.fieldId ?? "slider");
      const min = Number(component.min ?? 0);
      const max = Number(component.max ?? 100);
      const step = Number(component.step ?? 0);
      const initial = resolveValue(state.dataModel, component.value);
      const [value, setValue] = ctx.useState("lp-slider-" + fieldId, Number.isFinite(Number(initial)) ? Number(initial) : min);
      const label = textOf(state, component.label);
      const content: any[] = [];
      if (label !== "") content.push(UI.Text({ text: label + "：" + value, fontSize: 13, color: "onSurfaceVariant" }));
      const props: any = { value: Number(value) || min, min, max, onValueChange: setValue, fillMaxWidth: true };
      if (step > 0) props.divisions = Math.max(1, Math.round((max - min) / step));
      content.push(UI.Slider(props));
      return UI.Column({ fillMaxWidth: true, spacing: 4, content });
    }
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
      return UI.Column({ fillMaxWidth: true, spacing: 4, content });
    }
    case "LPAsyncState_Default": {
      const title = textOf(state, component.title);
      const detail = textOf(state, component.detail);
      const content: any[] = [];
      if (title !== "") content.push(UI.Text({ text: title, fontSize: 15, fontWeight: "bold" }));
      if (detail !== "") content.push(UI.Text({ text: detail, fontSize: 13, color: "onSurfaceVariant" }));
      return content.length === 0 ? null : UI.Column({ content });
    }
    case "LPForm_Default": {
      const children = childNodes(state, component);
      const title = textOf(state, component.title);
      const content: any[] = [];
      if (title !== "") content.push(UI.Text({ text: title, fontSize: 15, fontWeight: "bold" }));
      content.push(...children);
      content.push(
        UI.Button({
          text: textOf(state, component.submitLabel) || "提交",
          enabled: component.disabled !== true,
          onClick: () => state.onAction(textOf(state, component.action) || "submit", component.payload),
        })
      );
      return UI.Card(
        { fillMaxWidth: true, containerColor: surfaceVariant(state, 0.35), shape: { cornerRadius: 12 }, elevation: 0, padding: 12 },
        [UI.Column({ fillMaxWidth: true, spacing: 10, content })]
      );
    }
    case "LPListRow_Default":
    case "LPMediaFrame_Default":
    case "LPDownload_Default":
    case "LPMap_Default":
    case "LPAvatar_Default":
    case "LPTabs_Default":
    case "LPChartElements_Default": {
      const label = textOf(state, component.label ?? component.title ?? component.name);
      const children = childNodes(state, component);
      const content: any[] = [];
      if (label !== "") content.push(UI.Text({ text: label, fontSize: 14 }));
      content.push(...children);
      if (content.length === 0) return UI.Text({ text: "[" + name + "]", fontSize: 12, color: "onSurfaceVariant" });
      return UI.Card(
        { fillMaxWidth: true, containerColor: surfaceVariant(state, 0.35), shape: { cornerRadius: 10 }, elevation: 0, padding: 10 },
        [UI.Column({ fillMaxWidth: true, spacing: 6, content })]
      );
    }
    case "LPAegisBlock_Default": {
      const fallback = component.fallback && typeof component.fallback === "object" ? String(component.fallback.text ?? "") : textOf(state, component.fallback);
      const title = textOf(state, component.title);
      const content: any[] = [];
      if (title !== "") content.push(UI.Text({ text: title, fontSize: 14, fontWeight: "bold" }));
      content.push(UI.Text({ text: fallback === "" ? "Aegis 程序暂不可用" : fallback, fontSize: 13, color: "onSurfaceVariant" }));
      return UI.Card(
        { fillMaxWidth: true, containerColor: surfaceVariant(state, 0.4), shape: { cornerRadius: 10 }, elevation: 0, padding: 12 },
        [UI.Column({ fillMaxWidth: true, spacing: 6, content })]
      );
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
      if (children.length > 0) return UI.Column({ fillMaxWidth: true, spacing: 6, content: children });
      const label = name === "" ? "未知组件" : name;
      return UI.Text({ text: "[" + label + "]", fontSize: 12, color: "onSurfaceVariant" });
    }
  }
}

export function renderArtifact(
  ctx: any,
  artifact: any,
  chatId: string,
  onAction: (name: string, payload: unknown) => void
): any {
  const { components, dataModel } = collect(artifact);
  const rootId = findRootId(components);
  if (rootId === null) return ctx.UI.Text({ text: "LittlePress: 空界面" });
  const state: Surface = { ctx, components, dataModel, chatId, onAction, stack: new Set<string>() };
  return renderNode(state, rootId);
}
