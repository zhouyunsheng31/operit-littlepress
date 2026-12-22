/** Compose DSL screen that compiles LP-MDX locally and renders it natively. */

import { parseEnvelope } from "../protocol.js";
import { compileSync, ensureCompiler } from "../compiler/index.js";
import { renderArtifact } from "./render.js";

export default function LittlePressScreen(ctx: any): any {
  const [xmlContent] = ctx.useState("xmlContent", "");
  const [chatId] = ctx.useState("chatId", "");
  const [ready, setReady] = ctx.useState("lp-ready", false);
  const [artifact, setArtifact] = ctx.useState("lp-artifact", null);
  const [error, setError] = ctx.useState("lp-error", "");
  const revision = ctx.useRef("lp-revision", 0);

  ctx.useEffect("lp-open", () => {
    let cancelled = false;
    ensureCompiler()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(String(failure));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  ctx.useEffect("lp-compile", () => {
    if (!ready) return () => {};
    let envelope;
    try {
      envelope = parseEnvelope(xmlContent);
    } catch (failure) {
      setError(String(failure));
      return () => {};
    }
    if (envelope.body.trim() === "") {
      setArtifact(null);
      setError("");
      return () => {};
    }
    revision.current += 1;
    try {
      const outcome = compileSync({
        text: envelope.body,
        surfaceId: "littlepress." + (chatId === "" ? "chat" : chatId),
        done: !envelope.streaming,
        revision: revision.current,
      });
      if (outcome.ok) {
        setArtifact(outcome.artifact);
        setError("");
      } else {
        const detail = outcome.error;
        setError((detail ? detail.message : "编译失败") + (detail && detail.path ? " @ " + detail.path : ""));
      }
    } catch (failure) {
      setError(String(failure));
    }
    return () => {};
  }, [ready, xmlContent]);

  const children: any[] = [];
  if (error !== "") children.push(ctx.UI.Text({ text: error, fontSize: 13 }));
  if (artifact) {
    children.push(renderArtifact(ctx, artifact, (name: string) => {
      void ctx.showToast("LittlePress action: " + (name === "" ? "未命名动作" : name));
    }));
  }
  if (children.length === 0) children.push(ctx.UI.Text({ text: "LittlePress…", fontSize: 13 }));
  return ctx.UI.Column({ fillMaxWidth: true, content: children });
}
