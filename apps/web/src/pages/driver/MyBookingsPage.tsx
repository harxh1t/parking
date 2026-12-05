import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BookingStatus } from '@smart-parking/shared';
import { CalendarPlus, QrCode, Receipt, XCircle } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';
import { QrCodeDisplay } from '@/components/QrCodeDisplay';
import { formatIstDateTime, formatPaiseToInr } from '@/lib/format';

interface BookingItem {
  id: string;
  status: BookingStatus;
  startTime: string;
  endTime: string;
  baseAmountPaise: number;
  overstayAmountPaise: number;
  qrToken: string | null;
  lot: { id: string; name: string; area: string };
  slot: { id: string; code: string; floor: { name: string } };
  vehicle: { plateNumber: string; type: string } | null;
  payments: Array<{ id: string; amountPaise: number; status: string; provider: string; purpose: string }>;
}

export function MyBookingsPage() {
  const queryClient = useQueryClient();
  const [qrBooking, setQrBooking] = useState<BookingItem | null>(null);
  const [extendBooking, setExtendBooking] = useState<BookingItem | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<BookingItem | null>(null);
  const [extraHours, setExtraHours] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: bookings, isLoading } = useQuery({
    queryKey: ['bookings'],
    queryFn: () => apiRequest<BookingItem[]>('/bookings?page=1&limit=50'),
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ refundPaise: number; refundPercent: number }>(`/bookings/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by driver' }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to cancel booking');
    },
  });

  const extendMut = useMutation({
    mutationFn: async ({ booking, hours }: { booking: BookingItem; hours: number }) => {
      const newEndTime = new Date(
        new Date(booking.endTime).getTime() + hours * 60 * 60 * 1000,
      ).toISOString();
      const quote = await apiRequest<{ extraAmountPaise: number }>(
        `/bookings/${booking.id}/extend`,
        {
          method: 'POST',
          body: JSON.stringify({ newEndTime }),
        },
      );
      if (quote.extraAmountPaise > 0) {
        const orderRes = await apiRequest<{
          payment: { id: string; providerOrderId: string };
          mockMode: boolean;
        }>('/payments/orders', {
          method: 'POST',
          body: JSON.stringify({
            bookingId: booking.id,
            purpose: 'EXTENSION',
            extraAmountPaise: quote.extraAmountPaise,
          }),
        });
        if (orderRes.mockMode) {
          await apiRequest('/payments/verify', {
            method: 'POST',
            body: JSON.stringify({
              paymentId: orderRes.payment.id,
              razorpayOrderId: orderRes.payment.providerOrderId,
              razorpayPaymentId: `mock_ext_${Date.now()}`,
              razorpaySignature: 'mock_signature',
              newEndTime,
            }),
          });
        }
      }
    },
    onSuccess: () => {
      setExtendBooking(null);
      setErrorMsg(null);
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to extend booking');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          View active QR passes, extend your stay, cancel, or inspect payment receipts.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading bookings...
        </div>
      ) : bookings?.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          You have no bookings yet.
        </div>
      ) : (
        <div className="space-y-4">
          {bookings?.map((b) => (
            <div
              key={b.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-slate-900">{b.lot.name}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    {b.status}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Slot <strong>{b.slot.code}</strong> ({b.slot.floor.name}) ·{' '}
                  {b.vehicle?.plateNumber ?? 'N/A'}
                </p>
                <p className="text-xs text-slate-500">
                  {formatIstDateTime(b.startTime)} → {formatIstDateTime(b.endTime)}
                </p>
                <p className="text-xs font-medium text-slate-700">
                  Base: {formatPaiseToInr(b.baseAmountPaise)}
                  {b.overstayAmountPaise > 0 &&
                    ` · Overstay: ${formatPaiseToInr(b.overstayAmountPaise)}`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {b.qrToken && (
                  <button
                    type="button"
                    onClick={() => setQrBooking(b)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    <span>Show QR Pass</span>
                  </button>
                )}

                {['RESERVED', 'CHECKED_IN'].includes(b.status) && (
                  <button
                    type="button"
                    onClick={() => setExtendBooking(b)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Extend</span>
                  </button>
                )}

                {['PENDING_PAYMENT', 'RESERVED'].includes(b.status) && (
                  <button
                    type="button"
                    onClick={() => cancelMut.mutate(b.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                )}

                {b.payments[0] && (
                  <button
                    type="button"
                    onClick={() => setReceiptBooking(b)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Receipt ({b.payments[0].status})</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {qrBooking && qrBooking.qrToken && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-center text-lg font-semibold text-slate-900">
              QR Pass — Slot {qrBooking.slot.code}
            </h2>
            <p className="mt-1 text-center text-xs text-slate-500">
              Scan once at entry and once at exit.
            </p>
            <div className="mt-4">
              <QrCodeDisplay value={qrBooking.qrToken} />
            </div>
            <button
              type="button"
              onClick={() => setQrBooking(null)}
              className="mt-5 w-full rounded-md border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {receiptBooking && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">Payment Receipt</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {receiptBooking.lot.name} · Slot {receiptBooking.slot.code} ·{' '}
              {receiptBooking.vehicle?.plateNumber ?? 'N/A'}
            </p>
            <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              {receiptBooking.payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2">
                  <div>
                    <div className="font-medium text-slate-900">
                      {p.purpose} ({p.provider})
                    </div>
                    <div className="text-xs text-slate-500">Status: {p.status}</div>
                  </div>
                  <div className="font-semibold text-slate-900">
                    {formatPaiseToInr(p.amountPaise)}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setReceiptBooking(null)}
              className="mt-5 w-full rounded-md border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {extendBooking && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-slate-900">Extend Booking</h2>
            <p className="mt-1 text-xs text-slate-600">
              Current departure: {formatIstDateTime(extendBooking.endTime)}
            </p>
            <div className="mt-4">
              <label htmlFor="extraHours" className="block text-xs font-medium text-slate-700">
                Additional hours
              </label>
              <input
                id="extraHours"
                type="number"
                min={1}
                max={12}
                value={extraHours}
                onChange={(e) => setExtraHours(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setExtendBooking(null)}
                className="flex-1 rounded-md border border-slate-300 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={extendMut.isPending}
                onClick={() => extendMut.mutate({ booking: extendBooking, hours: extraHours })}
                className="flex-1 rounded-md bg-blue-600 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {extendMut.isPending ? 'Extending...' : 'Confirm & Pay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
