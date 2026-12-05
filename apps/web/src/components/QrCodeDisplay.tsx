import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check } from 'lucide-react';

export function QrCodeDisplay({ value, label }: { value: string; label?: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(value, { width: 220, margin: 2 })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [value]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      {label && <p className="text-sm font-medium text-slate-700">{label}</p>}
      {dataUrl ? (
        <img
          src={dataUrl}
          alt="Parking QR Pass"
          className="h-52 w-52 rounded-lg border border-slate-200 bg-white p-2"
        />
      ) : (
        <div className="flex h-52 w-52 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
          Generating QR...
        </div>
      )}
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span>Copied token</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy QR token</span>
          </>
        )}
      </button>
    </div>
  );
}
