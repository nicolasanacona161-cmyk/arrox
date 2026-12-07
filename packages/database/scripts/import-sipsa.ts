// Importa los precios oficiales del arroz en molinos (DANE-SIPSA, serie mensual) y los carga como precio nacional.
//
//   npm run db:import-sipsa                      descarga de dane.gov.co la serie desde 2013 hasta el año actual
//   npm run db:import-sipsa -- a.xlsx b.xlsx     usa archivos ya descargados
//   ... -- --reemplazar-simulados                además borra los precios de ejemplo de la semilla
//
// Precio nacional = promedio simple de los municipios que reporta el DANE para ese mes, convertido de
// tonelada a la presentación del producto. Cada promedio mensual se fecha el día 15, la mitad del mes que resume.
import path from "node:path";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { config } from "dotenv";
import { KG } from "@arrox/shared";

config({ path: path.resolve(import.meta.dirname, "../../../.env") });

const { prisma } = await import("../src/index");

const SOURCE = "DANE-SIPSA: promedio nacional en molinos (mensual)";
const SAMPLE_SOURCE = "Datos de ejemplo (simulados)";
const LEGACY =
  "https://www.dane.gov.co/files/investigaciones/agropecuario/sipsa/series-historicas/series-historicas-precios-mayoristas-arroz-sub-molinos";
const url = (year: number) =>
  `https://www.dane.gov.co/files/operaciones/SIPSA/anex-SIPSArroz-SerieHistoricaPrecio-${year}.xlsx`;

type Unit = keyof typeof KG;

/** Producto del DANE → producto de Arrox. `round` redondea el precio de la presentación. */
const MAPPING: {
  sipsa: string;
  slug: string;
  name: string;
  category: "CORRIENTE" | "PADDY";
  unit: Unit;
  sortOrder: number;
  round: number;
}[] = [
  {
    sipsa: "Arroz blanco en bulto",
    slug: "blanco-corriente-bulto",
    name: "Arroz blanco",
    category: "CORRIENTE",
    unit: "BULTO_50KG",
    sortOrder: 1,
    round: 100,
  },
  {
    sipsa: "Arroz blanco empacado",
    slug: "blanco-empacado-arroba",
    name: "Arroz blanco empacado",
    category: "CORRIENTE",
    unit: "ARROBA",
    sortOrder: 2,
    round: 50,
  },
  {
    sipsa: "Arroz paddy verde",
    slug: "paddy-verde-tonelada",
    name: "Arroz paddy verde",
    category: "PADDY",
    unit: "TONELADA",
    sortOrder: 10,
    round: 1000,
  },
];

// --- Lectura mínima de .xlsx (zip + XML) sin dependencias ---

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

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

function readFirstSheet(buf: Buffer): (string | number | undefined)[][] {
  const files = unzip(buf);
  const shared = [...(files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => unescapeXml([...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const sheetName = [...files.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheetName) throw new Error("El archivo no tiene hojas");
  const xml = files.get(sheetName)!.toString("utf8");
  const rows: (string | number | undefined)[][] = [];
  for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: (string | number | undefined)[] = [];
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

// --- Datos ---

const excelDate = (serial: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000);
const normalize = (s: string) => s.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * Promedio por tonelada de cada (producto DANE, mes). Los archivos hasta 2021 traen "Año" y "Mes" en columnas
 * separadas; desde 2022 traen una sola "Fecha". Las columnas se ubican por el encabezado.
 */
function monthlyAverages(rows: (string | number | undefined)[][], into: Map<string, Map<string, number[]>>) {
  const header = rows.find((r) => r.includes("Producto") && r.some((c) => typeof c === "string" && /precio/i.test(c)));
  if (!header) throw new Error("No se encontró el encabezado de la hoja del DANE");
  const col = (name: string) => header.findIndex((c) => typeof c === "string" && normalize(c) === normalize(name));
  const [cDate, cYear, cMonth, cProduct] = [col("Fecha"), col("Año"), col("Mes"), col("Producto")];
  const cPrice = header.findIndex((c) => typeof c === "string" && /precio/i.test(c));

  for (const row of rows) {
    const product = row[cProduct];
    const price = row[cPrice];
    if (typeof product !== "string" || typeof price !== "number" || price <= 0) continue;
    let year: number;
    let month: number;
    if (cDate >= 0 && typeof row[cDate] === "number") {
      const d = excelDate(row[cDate] as number);
      year = d.getUTCFullYear();
      month = d.getUTCMonth() + 1;
    } else if (cYear >= 0 && typeof row[cYear] === "number" && typeof row[cMonth] === "string") {
      year = row[cYear] as number;
      month = MONTHS.indexOf(normalize(row[cMonth] as string).slice(0, 3)) + 1;
      if (month === 0) continue;
    } else continue;
    const key = normalize(product);
    const iso = `${year}-${String(month).padStart(2, "0")}-15`;
    if (!into.has(key)) into.set(key, new Map());
    const byMonth = into.get(key)!;
    byMonth.set(iso, [...(byMonth.get(iso) ?? []), price]);
  }
}

async function download(link: string, label: string): Promise<Buffer | null> {
  const res = await fetch(link);
  if (res.status === 404) {
    console.log(`${label}: el DANE aún no lo publica`);
    return null;
  }
  if (!res.ok) throw new Error(`No se pudo descargar ${link} (HTTP ${res.status})`);
  console.log(`${label}: descargado`);
  return Buffer.from(await res.arrayBuffer());
}

async function loadWorkbooks(files: string[]): Promise<Buffer[]> {
  if (files.length > 0) return files.map((f) => readFileSync(path.resolve(f)));
  const links: [string, string][] = [
    [`${LEGACY}-2013-2020.xlsx`, "2013-2020"],
    [`${LEGACY}-2021.xlsx`, "2021"],
    [`${LEGACY}-2022.xlsx`, "2022"],
  ];
  for (let year = 2023; year <= new Date().getFullYear(); year++) links.push([url(year), String(year)]);
  const out: Buffer[] = [];
  for (const [link, label] of links) {
    const buf = await download(link, label);
    if (buf) out.push(buf);
  }
  return out;
}

const args = process.argv.slice(2);
const replaceSample = args.includes("--reemplazar-simulados");
const workbooks = await loadWorkbooks(args.filter((a) => !a.startsWith("--")));

const averages = new Map<string, Map<string, number[]>>();
for (const wb of workbooks) monthlyAverages(readFirstSheet(wb), averages);

try {
  if (replaceSample) {
    const removed = await prisma.priceEntry.deleteMany({ where: { source: SAMPLE_SOURCE } });
    console.log(`Precios simulados borrados: ${removed.count}`);
  }

  for (const m of MAPPING) {
    const months = averages.get(normalize(m.sipsa));
    if (!months?.size) {
      console.log(`${m.name}: el DANE no trae datos, se omite`);
      continue;
    }
    const product = await prisma.product.upsert({
      where: { slug: m.slug },
      update: { name: m.name, category: m.category, unit: m.unit, brand: null, active: true },
      create: { slug: m.slug, name: m.name, category: m.category, unit: m.unit, sortOrder: m.sortOrder },
    });
    // La serie oficial se reemplaza completa; los precios que el admin cargue a mano no se tocan.
    await prisma.priceEntry.deleteMany({ where: { productId: product.id, source: SOURCE } });
    const factor = KG[m.unit] / 1000;
    const entries = [...months.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [month, prices] of entries) {
      const avgTon = prices.reduce((a, b) => a + b, 0) / prices.length;
      const priceCop = Math.round((avgTon * factor) / m.round) * m.round;
      const date = new Date(`${month}T00:00:00Z`);
      const notes = `${prices.length} municipios`;
      await prisma.priceEntry.upsert({
        where: { productId_date: { productId: product.id, date } },
        create: { productId: product.id, date, priceCop, source: SOURCE, notes },
        update: { priceCop, source: SOURCE, notes },
      });
    }
    const [first] = entries[0]!;
    const [last, lastPrices] = entries.at(-1)!;
    const lastAvg = lastPrices.reduce((a, b) => a + b, 0) / lastPrices.length;
    console.log(
      `${m.name}: ${entries.length} meses (${first} → ${last}), último ${Math.round((lastAvg * factor) / m.round) * m.round} COP por ${m.unit}`,
    );
  }

  // Productos sin ningún precio (marcas, calidades que el DANE no reporta) se ocultan en vez de mostrar datos inventados.
  const empty = await prisma.product.findMany({
    where: { active: true, prices: { none: {} } },
    select: { id: true, name: true },
  });
  if (empty.length > 0) {
    await prisma.product.updateMany({ where: { id: { in: empty.map((p) => p.id) } }, data: { active: false } });
    console.log(`Ocultos por no tener precios: ${empty.map((p) => p.name).join(", ")}`);
  }
} finally {
  await prisma.$disconnect();
}
