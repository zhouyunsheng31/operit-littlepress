import LittlePressScreen from "./ui/index.ui.js";
import { compileRequest, ensureCompiler } from "./compiler/bridge.js";

const COMPILE_CHANNEL = "littlepress.compile";

/** Routes the plugin-owned XML tag into one persistent Compose DSL screen. */
export function onXmlRender(event: any): any {
  const payload = event.eventPayload;
  if (payload.tagName !== "littlepress") return { handled: false };
  if (typeof payload.xmlContent !== "string") return { handled: false };
  return {
    handled: true,
    composeDsl: {
      screen: LittlePressScreen,
      state: { xmlContent: payload.xmlContent, chatId: payload.chatId ?? "" },
      memo: {},
    },
  };
}

/** Owns the WASM compiler instance in the main runtime and answers view requests. */
async function handleCompile(payload: any): Promise<any> {
  const request = payload && typeof payload.request === "string" ? payload.request : "";
  if (request === "") return { error: "缺少编译请求" };
  try {
    await ensureCompiler();
    return { raw: compileRequest(request) };
  } catch (failure) {
    return { error: String(failure) };
  }
}

/** Registers all LittlePress behavior through public ToolPkg extension points. */
export function registerToolPkg(): boolean {
  ToolPkg.registerXmlRenderPlugin({ id: "littlepress.render", tag: "littlepress", function: onXmlRender });
  ToolPkg.ipc.on(COMPILE_CHANNEL, handleCompile);
  return true;
}
