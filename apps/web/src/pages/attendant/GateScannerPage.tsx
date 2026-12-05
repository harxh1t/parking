import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, QrCode, ShieldAlert } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';
import { formatPaiseToInr } from '@/lib/format';

interface AssignedLot {
  id: string;
  name: string;
  area: string;
}

export function GateScannerPage() {
  const [lotId, setLotId] = useState('');
  const [mode, setMode] = useState<'entry' | 'exit'>('entry');
  const [qrToken, setQrToken] = useState('');
  const [scanning, setScanning] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [overstayContext, setOverstayContext] = useState<{
    bookingId: string;
    overstayDuePaise: number;
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const { data: lots } = useQuery({
    queryKey: ['my-lots'],
    queryFn: () => apiRequest<AssignedLot[]>('/lots/mine'),
  });

  useEffect(() => {
    if (lots?.length && !lotId) setLotId(lots[0]!.id);
  }, [lots, lotId]);

  useEffect(() => {
    return () => {
      scannerRef.current?.stop().catch(() => {});
    };
  }, []);

  const scanMut = useMutation({
    mutationFn: (token: string) =>
      apiRequest<{ slotCode: string }>(`/gate/scan-${mode}`, {
        method: 'POST',
        body: JSON.stringify({ lotId, qrToken: token }),
      }),
    onSuccess: (data) => {
      setErrorMsg(null);
      setOverstayContext(null);
      setResultMsg(
        `${mode === 'entry' ? 'Checked IN' : 'Checked OUT'} successfully — Slot ${data.slotCode}`,
      );
      setQrToken('');
    },
    onError: (err) => {
      setResultMsg(null);
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        const details = err.details as { overstayDuePaise?: number; bookingId?: string } | undefined;
        if (details?.bookingId && details?.overstayDuePaise) {
          setOverstayContext({
            bookingId: details.bookingId,
            overstayDuePaise: details.overstayDuePaise,
          });
        }
      } else {
        setErrorMsg('Gate scan failed');
      }
    },
  });

  const cashOverstayMut = useMutation({
    mutationFn: async () => {
      if (!overstayContext) return;
      await apiRequest('/gate/cash-payment', {
        method: 'POST',
        body: JSON.stringify({ bookingId: overstayContext.bookingId, purpose: 'OVERSTAY' }),
      });
      await apiRequest('/gate/scan-exit', {
        method: 'POST',
        body: JSON.stringify({ lotId, qrToken }),
      });
    },
    onSuccess: () => {
      setOverstayContext(null);
      setErrorMsg(null);
      setResultMsg('Overstay cash collected & vehicle checked out.');
      setQrToken('');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Cash collection failed');
    },
  });

  const overrideMut = useMutation({
    mutationFn: () =>
      apiRequest('/gate/override', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: overstayContext!.bookingId,
          action: 'WAIVE_OVERSTAY',
          reason: overrideReason,
        }),
      }),
    onSuccess: () => {
      setOverstayContext(null);
      setOverrideReason('');
      setErrorMsg(null);
      setResultMsg('Overstay waived by manual override & vehicle checked out.');
      setQrToken('');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Override failed');
    },
  });

  const startCamera = async () => {
    try {
      setScanning(true);
      const html5Qr = new Html5Qrcode('qr-reader');
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          setQrToken(decodedText);
          scanMut.mutate(decodedText);
          html5Qr.stop().catch(() => {});
          setScanning(false);
        },
        () => {},
      );
    } catch {
      setScanning(false);
      setErrorMsg('Camera unavailable. Use the manual QR token input below.');
    }
  };

  const stopCamera = async () => {
    await scannerRef.current?.stop().catch(() => {});
    setScanning(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Gate QR Scanner</h1>
        <p className="mt-1 text-sm text-slate-600">
          Scan driver QR passes for one-time entry and exit verification.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="lotSelect" className="block text-xs font-medium text-slate-700">
                Assigned Lot
              </label>
              <select
                id="lotSelect"
                value={lotId}
                onChange={(e) => setLotId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {lots?.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.area})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700">Gate Mode</span>
              <div className="mt-1 flex rounded-md border border-slate-300 p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('entry')}
                  className={`flex-1 rounded py-1.5 text-xs font-semibold ${
                    mode === 'entry' ? 'bg-blue-600 text-white' : 'text-slate-700'
                  }`}
                >
                  Entry Check-In
                </button>
                <button
                  type="button"
                  onClick={() => setMode('exit')}
                  className={`flex-1 rounded py-1.5 text-xs font-semibold ${
                    mode === 'exit' ? 'bg-blue-600 text-white' : 'text-slate-700'
                  }`}
                >
                  Exit Check-Out
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
            <div id="qr-reader" className="mx-auto max-w-xs" />
            {!scanning ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Start Camera Scanner</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="mt-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Stop Camera
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (qrToken.trim()) scanMut.mutate(qrToken.trim());
            }}
            className="space-y-2"
          >
            <label htmlFor="qrTokenInput" className="block text-xs font-medium text-slate-700">
              Or paste QR token manually
            </label>
            <div className="flex gap-2">
              <input
                id="qrTokenInput"
                value={qrToken}
                onChange={(e) => setQrToken(e.target.value)}
                placeholder="Paste signed QR token..."
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={!lotId || !qrToken.trim() || scanMut.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>Verify</span>
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-4">
          {resultMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{resultMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {errorMsg}
            </div>
          )}

          {overstayContext && (
            <div className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-5">
              <div className="flex items-center gap-2 font-semibold text-amber-900">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                <span>
                  Overstay Dues: {formatPaiseToInr(overstayContext.overstayDuePaise)}
                </span>
              </div>

              <button
                type="button"
                disabled={cashOverstayMut.isPending}
                onClick={() => cashOverstayMut.mutate()}
                className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Collect Cash & Complete Exit
              </button>

              <div className="border-t border-amber-200 pt-3">
                <label htmlFor="overrideReason" className="block text-xs font-medium text-amber-900">
                  Or Manual Override (mandatory reason)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="overrideReason"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Reason for waiving overstay..."
                    className="flex-1 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={overrideReason.trim().length < 5 || overrideMut.isPending}
                    onClick={() => overrideMut.mutate()}
                    className="rounded-md bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                  >
                    Override Exit
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
