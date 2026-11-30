import { readFileSync, statSync } from "node:fs";
import path from "node:path";

// T-80 (BR-151 to BR-155, design section 21): reads docs/help/office-manual.md for the office
// Help page. It knows only the small part of Markdown that the manual uses. It returns plain
// text pieces, which React escapes when it draws them, so nothing in the file can run as code.
// next.config.ts traces the file for /office/help, so the deployed page can read it.

export const HELP_MANUAL_FILE = path.join("docs", "help", "office-manual.md");
const HELP_PICTURE_DIR = path.join("public", "help");
const HELP_PICTURE_PATH = /^\/help\/[a-z0-9][a-z0-9-]*\.png$/;
const URDU_LETTERS = /[؀-ۿ]/;

export type HelpText = { style: "plain" | "bold" | "italic"; text: string };

export type HelpBlock =
  | { kind: "heading"; level: 1 | 2 | 3; id: string; text: HelpText[] }
  | { kind: "paragraph"; text: HelpText[] }
  | { kind: "list"; ordered: boolean; items: HelpText[][] }
  | { kind: "table"; head: HelpText[][]; rows: HelpText[][][] }
  | { kind: "picture"; src: string; alt: string; width: number; height: number; caption: HelpText[] | null }
  | { kind: "note"; text: HelpText[]; urdu: boolean };

export type HelpSection = { id: string; title: string };

export type HelpManual = { title: string; sections: HelpSection[]; blocks: HelpBlock[] };

export type HelpPictureSize = { width: number; height: number };

// Splits **bold** and *italic* out of a line. Anything else stays as it was typed.
export function readHelpText(line: string): HelpText[] {
  const pieces: HelpText[] = [];
  const marks = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  let last = 0;
  for (const match of line.matchAll(marks)) {
    const at = match.index ?? 0;
    if (at > last) pieces.push({ style: "plain", text: line.slice(last, at) });
    if (match[1] !== undefined) pieces.push({ style: "bold", text: match[1] });
    else pieces.push({ style: "italic", text: match[2] });
    last = at + match[0].length;
  }
  if (last < line.length) pieces.push({ style: "plain", text: line.slice(last) });
  return pieces;
}

export function helpPlainText(text: HelpText[]): string {
  return text.map((piece) => piece.text).join("");
}

// A heading's id from its words, such as "Saving a quote" to "saving-a-quote".
export function helpHeadingId(words: string, taken: Set<string>): string {
  const base =
    words
      .toLowerCase()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableRule(line: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line.trim());
}

function onlyItalic(text: HelpText[]): boolean {
  return text.length === 1 && text[0].style === "italic";
}

// Turns the manual's text into blocks. pictureSize gives a /help/ picture's size, or null when
// the file is not there.
export function readHelpManual(source: string, pictureSize: (src: string) => HelpPictureSize | null): HelpManual {
  const withoutNotes = source.replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "");
  const lines = withoutNotes.split("\n");
  const blocks: HelpBlock[] = [];
  const ids = new Set<string>();
  let title = "Office manual";
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed === "") {
      i++;
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length as 1 | 2 | 3;
      const text = readHelpText(heading[2]);
      const words = helpPlainText(text);
      if (level === 1) title = words;
      blocks.push({ kind: "heading", level, id: helpHeadingId(words, ids), text });
      i++;
      continue;
    }

    const picture = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (picture) {
      const [, alt, src] = picture;
      const size = HELP_PICTURE_PATH.test(src) ? pictureSize(src) : null;
      if (size) {
        let next = i + 1;
        while (next < lines.length && lines[next].trim() === "") next++;
        const captionText = next < lines.length ? readHelpText(lines[next].trim()) : [];
        const hasCaption = next < lines.length && onlyItalic(captionText);
        blocks.push({ kind: "picture", src, alt, ...size, caption: hasCaption ? captionText : null });
        i = hasCaption ? next + 1 : i + 1;
        continue;
      }
      // A picture from anywhere else is shown as the text that was typed.
      blocks.push({ kind: "paragraph", text: [{ style: "plain", text: trimmed }] });
      i++;
      continue;
    }

    if (trimmed.startsWith(">")) {
      const parts: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        parts.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      const joined = parts.join(" ");
      blocks.push({ kind: "note", text: readHelpText(joined), urdu: URDU_LETTERS.test(joined) });
      continue;
    }

    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableRule(lines[i + 1])) {
      const head = tableCells(trimmed).map(readHelpText);
      const rows: HelpText[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = tableCells(lines[i]).map(readHelpText);
        while (cells.length < head.length) cells.push([]);
        rows.push(cells.slice(0, head.length));
        i++;
      }
      blocks.push({ kind: "table", head, rows });
      continue;
    }

    const item = /^(-|\d+\.)\s+(.+)$/.exec(trimmed);
    if (item) {
      const ordered = item[1] !== "-";
      const items: HelpText[][] = [];
      while (i < lines.length) {
        const next = /^(-|\d+\.)\s+(.+)$/.exec(lines[i].trim());
        if (!next || (next[1] !== "-") !== ordered) break;
        items.push(readHelpText(next[2]));
        i++;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }

    // A paragraph runs until a blank line or the start of another block.
    const words: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (next === "" || /^(#{1,3}\s|!\[|>|\||-\s|\d+\.\s)/.test(next)) break;
      words.push(next);
      i++;
    }
    blocks.push({ kind: "paragraph", text: readHelpText(words.join(" ")) });
  }

  const sections = blocks.flatMap((block) =>
    block.kind === "heading" && block.level === 2 ? [{ id: block.id, title: helpPlainText(block.text) }] : [],
  );
  return { title, sections, blocks };
}

// A PNG's width and height are in its first chunk, at bytes 16 to 23.
export function pngSize(bytes: Buffer): HelpPictureSize | null {
  const signature = "89504e470d0a1a0a";
  if (bytes.length < 24 || bytes.subarray(0, 8).toString("hex") !== signature) return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function readPictureSize(file: string): HelpPictureSize | null {
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  return pngSize(readFileSync(file).subarray(0, 24));
}

// The manual as the deployed version has it. next.config.ts traces the manual and the pictures in
// public/help for this page, so the deployed server can read their sizes.
export function loadHelpManual(root: string = process.cwd()): HelpManual {
  const source = readFileSync(path.join(root, HELP_MANUAL_FILE), "utf8");
  return readHelpManual(source, (src) => readPictureSize(path.join(root, HELP_PICTURE_DIR, path.basename(src))));
}
