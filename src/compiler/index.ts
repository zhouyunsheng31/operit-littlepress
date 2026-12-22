import { compileRequest, openCompiler } from "./bridge.js";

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

export function ensureCompiler(): Promise<void> {
  return openCompiler();
}

export function compileSync(options: CompileOptions): CompileOutcome {
  const request: Record<string, unknown> = {
    text: options.text,
    surface_id: options.surfaceId,
    format: options.format ?? "lp-mdx",
    done: options.done,
    revision: Math.max(1, Math.floor(options.revision)),
  };
  if (options.requestId) request.request_id = options.requestId;
  const raw = compileRequest(JSON.stringify(request));
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: { code: "invalid_response", path: "", message: raw.slice(0, 400) } };
  }
  if (parsed && parsed.error) return { ok: false, error: parsed.error };
  return { ok: true, artifact: parsed && parsed.ok };
}
