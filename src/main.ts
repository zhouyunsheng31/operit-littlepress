import LittlePressScreen from "./ui/index.ui.js";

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

/** Registers all LittlePress behavior through public ToolPkg extension points. */
export function registerToolPkg(): boolean {
  ToolPkg.registerXmlRenderPlugin({ id: "littlepress.render", tag: "littlepress", function: onXmlRender });
  return true;
}
