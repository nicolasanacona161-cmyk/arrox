// Importa el área sembrada y la producción de arroz mecanizado por semestre (DANE-Fedearroz, ENAM), total nacional.
//
//   npm run db:import-enam                  descarga de dane.gov.co el anexo más reciente
//   npm run db:import-enam -- anexo.xlsx    usa un anexo ya descargado (anex-ENAM-Isem2026.xlsx o similar)
//
// Usa la hoja "Históricos" del anexo, que trae la serie desde 2000. Fecha de publicación de cada semestre: la
// del anexo para el último y, para los anteriores, la habitual del DANE (I semestre: agosto; II semestre: febrero
// del año siguiente). El motor de predicción no usa un dato antes de esa fecha.
import path from "node:path";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { readSheet, type Row } from "./xlsx";

config({ path: path.resolve(import.meta.dirname, "../../../.env") });

const { prisma } = await import("../src/index");

const SOURCE = "DANE-Fedearroz: Encuesta Nacional de Arroz Mecanizado (ENAM)";
const BASE = "https://www.dane.gov.co/files/operaciones/ENAM";
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

interface Semester {
  year: number;
  semester: 1 | 2;
  plantedHa?: number;
  productionT?: number;
}

const norm = (s: unknown) => (typeof s === "string" ? s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase() : "");

/** "2026 - I" → { year: 2026, semester: 1 } */
function parsePeriod(label: unknown): { year: number; semester: 1 | 2 } | null {
  const m = /^(\d{4})\s*-\s*(I{1,2})$/.exec(String(label ?? "").trim());
  return m ? { year: Number(m[1]), semester: m[2] === "I" ? 1 : 2 } : null;
}

/** Recorre la hoja: "Departamento | <medida>" → fila de semestres → "Total Nacional". */
function parseHistoricos(rows: Row[]): Map<string, Semester> {
  const out = new Map<string, Semester>();
  let measure: "plantedHa" | "productionT" | null = null;
  let header: Row | null = null;
  for (const row of rows) {
    if (norm(row[0]) === "departamento") {
      const what = norm(row[1]);
      measure = what.startsWith("area sembrada") ? "plantedHa" : what.startsWith("produccion") ? "productionT" : null;
      header = null;
      continue;
    }
    if (measure && !header && row.some((c) => parsePeriod(c))) {
      header = row;
      continue;
    }
    if (measure && header && norm(row[0]) === "total nacional") {
      header.forEach((label, col) => {
        const p = parsePeriod(label);
        const v = row[col];
        if (!p || typeof v !== "number" || v <= 0) return;
        const key = `${p.year}-${p.semester}`;
        const s = out.get(key) ?? { ...p };
        s[measure!] = Math.round(v);
        out.set(key, s);
      });
      measure = null;
      header = null;
    }
  }
  return out;
}

/** "Actualizado el 11 de agosto de 2026" en la hoja "Índice". */
function updatedAt(rows: Row[]): Date | null {
  for (const row of rows) {
    for (const c of row) {
      const m = /actualizado el (\d{1,2}) de (\w+) de (\d{4})/.exec(norm(c));
      const month = m ? MESES.indexOf(m[2]!) : -1;
      if (m && month >= 0) return new Date(Date.UTC(Number(m[3]), month, Number(m[1])));
    }
  }
  return null;
}

const usualPublication = (s: { year: number; semester: number }) =>
  s.semester === 1 ? new Date(Date.UTC(s.year, 7, 10)) : new Date(Date.UTC(s.year + 1, 1, 10));

async function latestAnnex(): Promise<Buffer> {
  const now = new Date().getUTCFullYear();
  for (let y = now; y >= now - 2; y--) {
    for (const name of [`anex-ENAM-IIsem${y}.xlsx`, `anex-ENAM-Isem${y}.xlsx`]) {
      const res = await fetch(`${BASE}/${name}`);
      if (res.ok) {
        console.log(`${name}: descargado`);
        return Buffer.from(await res.arrayBuffer());
      }
    }
  }
  throw new Error("No se encontró el anexo de la ENAM en dane.gov.co; descárguelo y páselo como argumento.");
}

const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
const buf = file ? readFileSync(path.resolve(file)) : await latestAnnex();
const series = [...parseHistoricos(readSheet(buf, "Históricos")).values()]
  .filter((s) => s.plantedHa)
  .sort((a, b) => a.year - b.year || a.semester - b.semester);
if (series.length === 0) throw new Error('La hoja "Históricos" no trae el área sembrada del total nacional');
let published: Date | null = null;
try {
  published = updatedAt(readSheet(buf, "Índice"));
} catch {
  published = null;
}

try {
  const last = series.at(-1)!;
  let created = 0;
  let updated = 0;
  for (const s of series) {
    const isLast = s === last;
    const publishedAt = isLast && published ? published : usualPublication(s);
    const data = {
      plantedHa: s.plantedHa!,
      productionT: s.productionT ?? null,
      publishedAt,
      source: SOURCE,
    };
    const where = { year_semester_kind: { year: s.year, semester: s.semester, kind: "OFFICIAL" as const } };
    const before = await prisma.plantingReport.findUnique({ where });
    await prisma.plantingReport.upsert({
      where,
      create: { year: s.year, semester: s.semester, kind: "OFFICIAL", ...data },
      // Si ya estaba, se conserva la fecha en que se conoció por primera vez.
      update: { plantedHa: data.plantedHa, productionT: data.productionT, source: SOURCE },
    });
    if (before) updated++;
    else created++;
  }
  const first = series[0]!;
  console.log(
    `ENAM: ${series.length} semestres (${first.year}-${first.semester === 1 ? "I" : "II"} a ` +
      `${last.year}-${last.semester === 1 ? "I" : "II"}): ${created} nuevos, ${updated} actualizados.`,
  );
  const prev = series.find((s) => s.year === last.year - 1 && s.semester === last.semester);
  if (prev?.plantedHa) {
    const ch = (last.plantedHa! / prev.plantedHa - 1) * 100;
    console.log(
      `Último: ${last.plantedHa!.toLocaleString("es-CO")} ha sembradas, ${ch >= 0 ? "+" : ""}${ch.toFixed(1)} % frente al año anterior.`,
    );
  }
} finally {
  await prisma.$disconnect();
}
