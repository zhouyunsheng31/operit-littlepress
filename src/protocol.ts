/** Parses the plugin-owned `<littlepress>` envelope around one LP-MDX answer. */
export interface Envelope {
  body: string;
  streaming: boolean;
}

const OPENING = /^\s*<littlepress\s*>/i;
const CLOSING = /<\/littlepress\s*>\s*$/i;
const DELIMITER = "</littlepress>";

export function parseEnvelope(xml: string): Envelope {
  const opening = OPENING.exec(xml);
  if (opening === null) throw new Error("LittlePress 需要 <littlepress> 包裹");
  const body = xml.slice(opening[0].length);
  const closing = CLOSING.exec(body);
  if (closing !== null) return { body: body.slice(0, closing.index), streaming: false };
  for (let length = DELIMITER.length - 1; length > 0; length -= 1) {
    if (body.slice(-length).toLowerCase() === DELIMITER.slice(0, length)) {
      return { body: body.slice(0, -length), streaming: true };
    }
  }
  return { body, streaming: true };
}
