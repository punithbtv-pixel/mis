import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseDateOnly } from "@/lib/dates";
import { toDateStr } from "@/lib/calc";
import { isUiOnlyMode } from "@/lib/mode";
import { deleteMockReading, getMockReadingWithPrevious } from "@/lib/mockData";
import { requireSession } from "@/lib/apiAuth";
import { ROLES } from "@/lib/roles";

function serialize(r) {
  return r ? { ...r, date: toDateStr(r.date) } : null;
}

// GET /api/readings/2026-06-15 -> { reading, previous }
export async function GET(_request, { params }) {
  const { date: dateParam } = await params;
  const date = parseDateOnly(dateParam);
  if (!date) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }

  if (isUiOnlyMode()) {
    return NextResponse.json(getMockReadingWithPrevious(dateParam));
  }

  const [reading, previous, lastServiceTankRow] = await Promise.all([
    prisma.dailyReading.findUnique({ where: { date } }),
    prisma.dailyReading.findFirst({
      where: { date: { lt: date } },
      orderBy: { date: "desc" },
    }),
    // Service Tank is entered occasionally and held constant in between (see
    // calc.js), so the sanity-check below needs the most recent *known*
    // reading, not just the immediately preceding row (which may itself be blank).
    prisma.dailyReading.findFirst({
      where: { date: { lt: date }, serviceTankLitres: { not: null } },
      orderBy: { date: "desc" },
      select: { date: true, serviceTankLitres: true },
    }),
  ]);
  const lastServiceTank = lastServiceTankRow
    ? { date: toDateStr(lastServiceTankRow.date), litres: lastServiceTankRow.serviceTankLitres }
    : null;

  return NextResponse.json({
    reading: serialize(reading),
    previous: serialize(previous),
    lastServiceTank,
  });
}

// DELETE /api/readings/2026-06-15
export async function DELETE(_request, { params }) {
  const auth = await requireSession(ROLES.ADMIN);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { date: dateParam } = await params;
  const date = parseDateOnly(dateParam);
  if (!date) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }

  if (isUiOnlyMode()) {
    return NextResponse.json(deleteMockReading(dateParam));
  }

  await prisma.dailyReading.deleteMany({ where: { date } });
  return NextResponse.json({ ok: true });
}
