// Lectura mínima de .xlsx (zip + XML) sin dependencias, para los anexos del DANE.
import { inflateRawSync } from "node:zlib";

function unzip(buf: Buffer): Map<string, Buffer> {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("No es un archivo .xlsx válido");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const skip = nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, method === 8 ? inflateRawSync(raw) : raw);
    p += 46 + skip;
  }
  return files;
}

function firstSheetPath(files: Map<string, Buffer>): string | undefined {
  return [...files.keys()]
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]))[0];
}

function sheetPath(files: Map<string, Buffer>, name: string): string | undefined {
  const wb = files.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const rels = files.get("xl/_rels/workbook.xml.rels")?.toString("utf8") ?? "";
  const want = name.normalize("NFC").trim().toLowerCase();
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const tag = m[0];
    const sheetName = unescapeXml(/name="([^"]*)"/.exec(tag)?.[1] ?? "")
      .normalize("NFC")
      .trim()
      .toLowerCase();
    const rid = /r:id="([^"]*)"/.exec(tag)?.[1];
    if (sheetName !== want || !rid) continue;
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((r) => r[0]).find((r) => r.includes(`Id="${rid}"`));
    const target = rel && /Target="([^"]*)"/.exec(rel)?.[1];
    if (target) return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  }
  return undefined;
}

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

export type Row = (string | number | undefined)[];

/** Filas de una hoja (la primera, o la que se llame `sheet`), con las celdas en su columna. */
export function readSheet(buf: Buffer, sheet?: string): Row[] {
  const files = unzip(buf);
  const shared = [...(files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => unescapeXml([...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const sheetName = sheet ? sheetPath(files, sheet) : firstSheetPath(files);
  if (!sheetName) throw new Error(sheet ? `El archivo no tiene la hoja "${sheet}"` : "El archivo no tiene hojas");
  const xml = files.get(sheetName)!.toString("utf8");
  const rows: Row[] = [];
  for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: Row = [];
    for (const c of r[1]!.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...c[1]!].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const type = /t="(\w+)"/.exec(c[2]!)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? "")?.[1];
      if (type === "s") row[col] = shared[Number(v)];
      else if (type === "inlineStr") row[col] = unescapeXml(/<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3] ?? "")?.[1] ?? "");
      else if (v !== undefined) row[col] = Number.isNaN(Number(v)) ? unescapeXml(v) : Number(v);
    }
    rows.push(row);
  }
  return rows;
}
