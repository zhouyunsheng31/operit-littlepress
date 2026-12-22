/** Scalar-ABI bridge to the LittlePress LP-MDX compiler compiled to WebAssembly. */

let instance: any = null;

export async function openCompiler(): Promise<void> {
  if (instance !== null) return;
  instance = await ToolPkg.wasm.open("lp_answer");
}

export function isCompilerOpen(): boolean {
  return instance !== null;
}

export function closeCompiler(): void {
  if (instance === null) return;
  try {
    instance.close();
  } catch {
    // the host already released the instance
  }
  instance = null;
}

function encodeUtf8(text: string): Uint8Array {
  const out: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    let code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        index += 1;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else {
      out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function decodeUtf8(bytes: Uint8Array): string {
  let out = "";
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index];
    let code: number;
    if (first < 0x80) {
      code = first;
      index += 1;
    } else if (first < 0xe0) {
      code = ((first & 0x1f) << 6) | (bytes[index + 1] & 0x3f);
      index += 2;
    } else if (first < 0xf0) {
      code = ((first & 0x0f) << 12) | ((bytes[index + 1] & 0x3f) << 6) | (bytes[index + 2] & 0x3f);
      index += 3;
    } else {
      code = ((first & 0x07) << 18) | ((bytes[index + 1] & 0x3f) << 12) | ((bytes[index + 2] & 0x3f) << 6) | (bytes[index + 3] & 0x3f);
      index += 4;
    }
    if (code > 0xffff) {
      const rest = code - 0x10000;
      out += String.fromCharCode(0xd800 + (rest >> 10), 0xdc00 + (rest & 0x3ff));
    } else {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function callI32(target: any, name: string, ...values: number[]): number {
  const result = target.call(name, values.map((value) => ({ type: "i32", value })));
  return typeof result === "number" ? result : Number(result);
}

function writeCString(target: any, text: string): { ptr: number; size: number } {
  const bytes = encodeUtf8(text);
  const size = bytes.length + 1;
  const ptr = callI32(target, "lp_alloc", size);
  if (!ptr) throw new Error("lp_alloc 失败");
  target.writeMemory(ptr, bytes);
  target.writeMemory(ptr + bytes.length, new Uint8Array([0]));
  return { ptr, size };
}

function readCString(target: any, ptr: number): string {
  if (!ptr) return "";
  const memory: Uint8Array = target.memory();
  let end = ptr;
  while (end < memory.length && memory[end] !== 0) end += 1;
  return decodeUtf8(memory.slice(ptr, end));
}

function takeString(target: any, ptr: number): string {
  try {
    return readCString(target, ptr);
  } finally {
    if (ptr) callI32(target, "lp_free_string", ptr);
  }
}

function withRequestString(requestJson: string, run: (ptr: number) => string): string {
  const target = instance;
  if (target === null) throw new Error("编译器尚未加载");
  const { ptr, size } = writeCString(target, requestJson);
  try {
    return run(ptr);
  } finally {
    callI32(target, "lp_free", ptr, size);
  }
}

/** Compiles one AnswerCompileRequest JSON and returns the raw `{ok}` / `{error}` JSON text. */
export function compileRequest(requestJson: string): string {
  const target = instance;
  if (target === null) throw new Error("编译器尚未加载");
  return withRequestString(requestJson, (ptr) => takeString(target, callI32(target, "lp_compile", ptr)));
}

/** Returns the LP-MDX authoring guide rendered by the compiler itself. */
export function authoringGuide(): string {
  const target = instance;
  if (target === null) throw new Error("编译器尚未加载");
  return takeString(target, callI32(target, "lp_guide"));
}

/** Lists the complete `<script-block>` / `<svg>` programs in `text`. */
export function extractScripts(text: string, finalFrame: boolean): string {
  const target = instance;
  if (target === null) throw new Error("编译器尚未加载");
  return withRequestString(text, (ptr) => takeString(target, callI32(target, "lp_extract_scripts", ptr, finalFrame ? 1 : 0)));
}
