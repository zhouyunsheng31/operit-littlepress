/** Compose DSL screen that compiles LP-MDX locally and renders it natively. */

import { parseEnvelope } from "../protocol.js";
import { compileViaHost } from "../compiler/index.js";
import { renderArtifact } from "./render.js";

export default function LittlePressScreen(ctx: any): any {
  const [xmlContent] = ctx.useState("xmlContent", "");
  const [chatId] = ctx.useState("chatId", "");
  const [artifact, setArtifact] = ctx.useState("lp-artifact", null);
  const [error, setError] = ctx.useState("lp-error", "");
  const [stage, setStage] = ctx.useState("lp-stage", "init");
  const revision = ctx.useRef("lp-revision", 0);

  ctx.useEffect("lp-compile", () => {
    let active = true;
    let envelope: any;
    try {
      envelope = parseEnvelope(xmlContent);
    } catch (failure) {
      setStage("envelope-error");
      setError(String(failure));
      return () => {
        active = false;
      };
    }
    if (envelope.body.trim() === "") {
      setArtifact(null);
      setError("");
      setStage("empty");
      return () => {
        active = false;
      };
    }
    revision.current += 1;
    const mine = revision.current;
    setStage("compiling#" + mine);
    compileViaHost({
      text: envelope.body,
      surfaceId: "littlepress." + (chatId === "" ? "chat" : chatId),
      done: !envelope.streaming,
      revision: mine,
    })
      .then((outcome) => {
        if (!active || revision.current !== mine) return;
        if (outcome.ok) {
          setArtifact(outcome.artifact);
          setError("");
          setStage("rendered#" + mine);
          return;
        }
        const detail = outcome.error;
        setStage("failed#" + mine);
        setError((detail ? detail.message : "编译失败") + (detail && detail.path ? " @ " + detail.path : ""));
      })
      .catch((failure) => {
        if (!active || revision.current !== mine) return;
        setStage("threw#" + mine);
        setError(String(failure));
      });
    return () => {
      active = false;
    };
  }, [xmlContent, chatId]);

  const children: any[] = [];
  if (error !== "") children.push(ctx.UI.Text({ text: error, fontSize: 13 }));
  if (artifact) {
    children.push(
      renderArtifact(ctx, artifact, chatId, (name: string, payload: unknown) => {
        void ctx.showToast(
          "LittlePress action: " + (name === "" ? "未命名动作" : name) + (payload === undefined ? "" : " " + JSON.stringify(payload))
        );
      })
    );
  }
  if (children.length === 0) {
    children.push(ctx.UI.Text({ text: "LittlePress… " + stage, fontSize: 13 }));
  }
  const scheme = ctx.MaterialTheme.colorScheme;
  const surface = scheme.surface;
  const outline = scheme.outlineVariant ?? scheme.surfaceVariant;
  const cardProps: any = {
    fillMaxWidth: true,
    shape: { cornerRadius: 14 },
    elevation: 0,
    padding: 14,
    modifier: ctx.Modifier.clipToBounds(),
  };
  if (surface !== undefined && surface !== null) cardProps.containerColor = surface.copy({ alpha: 0.97 });
  if (outline !== undefined && outline !== null) cardProps.border = { width: 1, color: outline, alpha: 0.45 };
  return ctx.UI.Card(cardProps, [ctx.UI.Column({ fillMaxWidth: true, spacing: 10, content: children })]);
}
