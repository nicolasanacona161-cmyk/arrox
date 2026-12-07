// Plan, catálogo y admin siempre; con SEED_SAMPLE_DATA=true también tendero y 2 años de precios simulados (no usar en producción).
import path from "node:path";
import { config } from "dotenv";
import bcrypt from "bcryptjs";
import { PLAN } from "@arrox/shared";

config({ path: path.resolve(import.meta.dirname, "../../../.env") });

const { prisma } = await import("../src/index");

type Unit = "BULTO_50KG" | "ARROBA" | "LIBRA" | "KILO" | "TONELADA" | "CARGA";
type Category = "CORRIENTE" | "EXCELSO" | "PREMIUM" | "MARCA" | "PADDY";

const PRODUCTS: {
  slug: string;
  name: string;
  category: Category;
  brand?: string;
  unit: Unit;
  sortOrder: number;
  isReference?: boolean;
  base: number;
}[] = [
  {
    slug: "blanco-corriente-bulto",
    name: "Arroz blanco corriente",
    category: "CORRIENTE",
    unit: "BULTO_50KG",
    sortOrder: 1,
    isReference: true,
    base: 158_000,
  },
  {
    slug: "blanco-excelso-bulto",
    name: "Arroz blanco excelso",
    category: "EXCELSO",
    unit: "BULTO_50KG",
    sortOrder: 2,
    base: 172_000,
  },
  {
    slug: "premium-bulto",
    name: "Arroz premium",
    category: "PREMIUM",
    unit: "BULTO_50KG",
    sortOrder: 3,
    base: 192_000,
  },
  {
    slug: "diana-arroba",
    name: "Arroz Diana",
    category: "MARCA",
    brand: "Diana",
    unit: "ARROBA",
    sortOrder: 10,
    base: 54_000,
  },
  {
    slug: "roa-arroba",
    name: "Arroz Roa",
    category: "MARCA",
    brand: "Roa",
    unit: "ARROBA",
    sortOrder: 11,
    base: 52_500,
  },
  {
    slug: "florhuila-arroba",
    name: "Arroz Florhuila",
    category: "MARCA",
    brand: "Florhuila",
    unit: "ARROBA",
    sortOrder: 12,
    base: 51_000,
  },
  {
    slug: "paddy-verde-tonelada",
    name: "Arroz paddy verde",
    category: "PADDY",
    unit: "TONELADA",
    sortOrder: 20,
    base: 1_550_000,
  },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function mondayOf(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() - day + 1);
  return x;
}

/**
 * Estacionalidad aproximada del arroz en Colombia: el precio baja con la cosecha principal
 * (jul–sep, Llanos) y sube entre dic–mar. Factor multiplicativo por mes (0 = enero).
 */
const SEASON = [1.035, 1.045, 1.03, 1.01, 0.995, 0.985, 0.965, 0.955, 0.965, 0.985, 1.0, 1.02];

async function main() {
  await prisma.plan.upsert({
    where: { code: PLAN.code },
    update: { name: PLAN.name, priceCop: PLAN.priceCop, trialDays: PLAN.trialDays, periodDays: PLAN.periodDays },
    create: {
      code: PLAN.code,
      name: PLAN.name,
      priceCop: PLAN.priceCop,
      trialDays: PLAN.trialDays,
      periodDays: PLAN.periodDays,
    },
  });

  for (const p of PRODUCTS) {
    await prisma.product.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        slug: p.slug,
        name: p.name,
        category: p.category,
        brand: p.brand ?? null,
        unit: p.unit,
        sortOrder: p.sortOrder,
        isReference: p.isReference ?? false,
      },
    });
  }

  const adminEmail = (process.env.ADMIN_EMAIL ?? "").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";
  if (!adminEmail || adminPassword.length < 8) {
    throw new Error("Define ADMIN_EMAIL y ADMIN_PASSWORD (mín. 8 caracteres) en .env antes del seed.");
  }
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { role: "ADMIN" },
    create: {
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      name: "Administrador Arrox",
      businessName: "Arrox",
      phone: "3000000000",
      city: "Bogotá",
      role: "ADMIN",
      acceptedTermsAt: new Date(),
    },
  });
  console.log("Admin:", admin.email);

  if (process.env.SEED_SAMPLE_DATA !== "true") {
    console.log("SEED_SAMPLE_DATA != true → sin datos de ejemplo.");
    return;
  }

  // Tendero de prueba con prueba gratis activa
  const tEmail = (process.env.SEED_TENDERO_EMAIL ?? "tendero@arrox.local").toLowerCase();
  const tPass = process.env.SEED_TENDERO_PASSWORD ?? "Tendero12345";
  const tendero = await prisma.user.upsert({
    where: { email: tEmail },
    update: {},
    create: {
      email: tEmail,
      passwordHash: await bcrypt.hash(tPass, 12),
      name: "Doña Marta",
      businessName: "Tienda La Esquina",
      phone: "3001234567",
      city: "Ibagué",
      acceptedTermsAt: new Date(),
    },
  });
  const now = new Date();
  await prisma.subscription.upsert({
    where: { userId: tendero.id },
    update: {},
    create: {
      userId: tendero.id,
      planCode: PLAN.code,
      status: "TRIALING",
      priceCop: PLAN.priceCop,
      trialEndsAt: new Date(now.getTime() + PLAN.trialDays * 86_400_000),
    },
  });
  console.log("Tendero de prueba:", tendero.email);

  const reference = await prisma.product.findFirst({ where: { isReference: true }, select: { id: true } });
  if (reference) {
    await prisma.priceAlert.upsert({
      where: { userId_productId: { userId: tendero.id, productId: reference.id } },
      update: {},
      create: { userId: tendero.id, productId: reference.id },
    });
  }

  // Historial simulado: 104 semanas hasta la semana actual.
  const products = await prisma.product.findMany();
  const lastMonday = mondayOf(now);
  const WEEKS = 104;
  const rand = rng(20261207);

  // Paddy: camino aleatorio con estacionalidad; el resto sigue al paddy con ~4 semanas de rezago.
  const paddyIdx: number[] = [];
  let level = 1;
  for (let w = 0; w < WEEKS + 6; w++) {
    level *= 1 + (rand() - 0.48) * 0.018;
    paddyIdx.push(level);
  }

  let total = 0;
  for (const product of products) {
    const def = PRODUCTS.find((p) => p.slug === product.slug);
    if (!def) continue;
    const isPaddy = def.category === "PADDY";
    const lag = isPaddy ? 0 : 4;
    const data = [];
    for (let w = 0; w < WEEKS; w++) {
      const date = new Date(lastMonday.getTime() - (WEEKS - 1 - w) * 7 * 86_400_000);
      const month = date.getUTCMonth();
      const seasonal = SEASON[(month - (isPaddy ? 1 : 0) + 12) % 12] ?? 1;
      const idx = paddyIdx[w + 6 - lag] ?? 1;
      const noise = 1 + (rand() - 0.5) * (isPaddy ? 0.02 : 0.012);
      const price = def.base * seasonal * idx * noise;
      const rounded = isPaddy ? Math.round(price / 5000) * 5000 : Math.round(price / 500) * 500;
      data.push({
        productId: product.id,
        date,
        priceCop: rounded,
        source: "Datos de ejemplo (simulados)",
        createdById: admin.id,
      });
    }
    const res = await prisma.priceEntry.createMany({ data, skipDuplicates: true });
    total += res.count;
  }
  console.log(`Precios de ejemplo creados: ${total}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
