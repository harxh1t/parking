import PDFDocument from 'pdfkit';
import type { ActivityLogsQuery, AnalyticsQuery, ReportExportQuery } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { assertLotOwner } from '../../utils/ownership.js';

function getDateRange(query: { from?: string; to?: string }) {
  const to = query.to ? new Date(query.to) : new Date();
  const from = query.from ? new Date(query.from) : new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { from, to };
}

function formatIst(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getIstHour(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  return Number.parseInt(hourPart, 10) % 24;
}

export async function getLotDashboard(lotId: string, ownerId: string, query: AnalyticsQuery) {
  await assertLotOwner(lotId, ownerId);
  const { from, to } = getDateRange(query);

  const [totalSlots, occupiedNow, bookings, payments] = await Promise.all([
    prisma.slot.count({ where: { floor: { lotId }, status: 'ACTIVE' } }),
    prisma.booking.count({
      where: { lotId, status: { in: ['CHECKED_IN', 'OVERSTAYED'] } },
    }),
    prisma.booking.findMany({
      where: { lotId, createdAt: { gte: from, lte: to } },
      select: {
        id: true,
        status: true,
        startTime: true,
        source: true,
        overstayAmountPaise: true,
        createdAt: true,
      },
    }),
    prisma.payment.findMany({
      where: {
        booking: { lotId },
        status: 'SUCCEEDED',
        createdAt: { gte: from, lte: to },
      },
      select: { amountPaise: true, createdAt: true, purpose: true },
    }),
  ]);

  const occupancyPercent = totalSlots > 0 ? Math.round((occupiedNow / totalSlots) * 100) : 0;
  const totalRevenuePaise = payments.reduce((sum, p) => sum + p.amountPaise, 0);
  const overstayCount = bookings.filter(
    (b) => b.status === 'OVERSTAYED' || b.overstayAmountPaise > 0,
  ).length;

  // Peak hours in Asia/Kolkata (0..23)
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    bookings: 0,
  }));
  for (const b of bookings) {
    const h = getIstHour(b.startTime);
    if (hourBuckets[h]) {
      hourBuckets[h].bookings += 1;
    }
  }

  // Daily revenue series
  const dailyMap = new Map<string, number>();
  for (const p of payments) {
    const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      p.createdAt,
    );
    dailyMap.set(dayKey, (dailyMap.get(dayKey) ?? 0) + p.amountPaise);
  }
  const revenueByDay = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, revenuePaise]) => ({ date, revenueInr: revenuePaise / 100 }));

  return {
    summary: {
      totalSlots,
      occupiedNow,
      occupancyPercent,
      totalBookings: bookings.length,
      totalRevenuePaise,
      overstayCount,
    },
    peakHours: hourBuckets,
    revenueByDay,
  };
}

export async function getActivityLogs(lotId: string, ownerId: string, query: ActivityLogsQuery) {
  await assertLotOwner(lotId, ownerId);
  const skip = (query.page - 1) * query.limit;

  const where = {
    lotId,
    ...(query.action ? { action: query.action } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: query.limit,
    }),
    prisma.activityLog.count({ where }),
  ]);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function generateReport(lotId: string, ownerId: string, query: ReportExportQuery) {
  const lot = await assertLotOwner(lotId, ownerId);
  const { from, to } = getDateRange(query);

  const bookings = await prisma.booking.findMany({
    where: { lotId, createdAt: { gte: from, lte: to } },
    include: {
      slot: { select: { code: true } },
      vehicle: { select: { plateNumber: true } },
      payments: { where: { status: 'SUCCEEDED' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (query.format === 'csv') {
    const header = [
      'Booking ID',
      'Slot',
      'Plate',
      'Vehicle Type',
      'Source',
      'Status',
      'Start (IST)',
      'End (IST)',
      'Base (INR)',
      'Overstay (INR)',
      'Paid (INR)',
    ].join(',');

    const rows = bookings.map((b) => {
      const paidPaise = b.payments.reduce((acc, p) => acc + p.amountPaise, 0);
      return [
        b.id,
        b.slot.code,
        b.vehicle?.plateNumber ?? b.walkInPlate ?? 'N/A',
        b.vehicleType,
        b.source,
        b.status,
        `"${formatIst(b.startTime)}"`,
        `"${formatIst(b.endTime)}"`,
        (b.baseAmountPaise / 100).toFixed(2),
        (b.overstayAmountPaise / 100).toFixed(2),
        (paidPaise / 100).toFixed(2),
      ].join(',');
    });

    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `parking-report-${lot.name.toLowerCase().replace(/\s+/g, '-')}.csv`,
      buffer: Buffer.from([header, ...rows].join('\n'), 'utf-8'),
    };
  }

  // PDFKit report
  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).text(`SmartPark Report: ${lot.name}`);
    doc.fontSize(10).fillColor('#555').text(`Area: ${lot.area} | Period: ${formatIst(from)} - ${formatIst(to)}`);
    doc.moveDown();

    const totalRevenue = bookings.reduce(
      (sum, b) => sum + b.payments.reduce((acc, p) => acc + p.amountPaise, 0),
      0,
    );
    doc
      .fillColor('#000')
      .fontSize(12)
      .text(`Total Bookings: ${bookings.length}   |   Total Revenue: INR ${(totalRevenue / 100).toFixed(2)}`);
    doc.moveDown();

    doc.fontSize(9);
    for (const b of bookings.slice(0, 40)) {
      const paidPaise = b.payments.reduce((acc, p) => acc + p.amountPaise, 0);
      const plate = b.vehicle?.plateNumber ?? b.walkInPlate ?? 'N/A';
      doc.text(
        `${b.slot.code} | ${plate} (${b.vehicleType}) | ${b.status} | ${formatIst(b.startTime)} | INR ${(paidPaise / 100).toFixed(2)}`,
      );
    }

    doc.end();
  });

  return {
    contentType: 'application/pdf',
    filename: `parking-report-${lot.name.toLowerCase().replace(/\s+/g, '-')}.pdf`,
    buffer: pdfBuffer,
  };
}
