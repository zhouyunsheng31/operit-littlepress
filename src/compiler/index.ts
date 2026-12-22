/** Builds AnswerCompileRequest payloads and drives compilation from the view runtime. */

export interface CompileError {
  code: string;
  path: string;
  message: string;
}

export interface CompileOutcome {
  ok: boolean;
  artifact?: any;
  error?: CompileError;
}

export interface CompileOptions {
  text: string;
  surfaceId: string;
  done: boolean;
  revision: number;
  format?: "lp-mdx" | "markdown";
  requestId?: string;
}

/** Serializes one compile request for the plugin main runtime. */
export function buildRequest(options: CompileOptions): string {
  const request: Record<string, unknown> = {
    text: options.text,
    surface_id: options.surfaceId,
    format: options.format ?? "lp-mdx",
    done: options.done,
    revision: Math.max(1, Math.floor(options.revision)),
  };
  if (options.requestId) request.request_id = options.requestId;
  return JSON.stringify(request);
}

/** Compiles through the main runtime, which owns the WASM instance. */
export async function compileViaHost(options: CompileOptions): Promise<CompileOutcome> {
  let reply: any;
  try {
    reply = await ToolPkg.ipc.call("littlepress.compile", { request: buildRequest(options) });
  } catch (failure) {
    return { ok: false, error: { code: "ipc_failed", path: "", message: String(failure) } };
  }
  if (!reply || typeof reply.raw !== "string") {
    const message = reply && typeof reply.error === "string" ? reply.error : "编译通道无返回";
    return { ok: false, error: { code: "ipc_failed", path: "", message } };
  }
  let parsed: any;
  try {
    parsed = JSON.parse(reply.raw);
  } catch {
    return { ok: false, error: { code: "invalid_response", path: "", message: reply.raw.slice(0, 400) } };
  }
  if (parsed && parsed.error) return { ok: false, error: parsed.error };
  return { ok: true, artifact: parsed && parsed.ok };
}
