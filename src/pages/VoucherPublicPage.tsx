import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import QRCode from "qrcode";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { fmtD } from "@/lib/date";
import { REDEEM_MESSAGES, STATUS_LABEL, fmtRsd, getSavedDriverCode, voucherUrl, type VoucherStatus } from "@/lib/vouchers";

interface PublicVoucher { code: string; amount: number; status: VoucherStatus; expires_at: string | null; campaign: string | null; redeemed_at: string | null }

// Stranica koju stranka otvara iz linka: vrednost + QR za vozača.
// Ako link otvori vozač (na telefonu ima zapamćen svoj kod) — može odmah da unovči.
export default function VoucherPublicPage() {
  const { token = "" } = useParams();
  const [v, setV] = useState<PublicVoucher | null | undefined>(undefined);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const driverCode = getSavedDriverCode();

  const load = async () => {
    const { data } = await supabase.rpc("voucher_public", { p_token: token });
    const row = (data as PublicVoucher[] | null)?.[0] ?? null;
    setV(row);
    if (row?.status === "active") setQr(await QRCode.toDataURL(voucherUrl(token), { width: 560, margin: 1, errorCorrectionLevel: "M" }));
  };
  useEffect(() => { load(); document.title = "VIP Taxi — vaučer"; }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const redeem = async () => {
    if (!driverCode) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("voucher_redeem", { p_token: token, p_driver_code: driverCode });
    setBusy(false);
    const r = data as { ok: boolean; reason?: string; amount?: number } | null;
    if (error || !r) setResult({ ok: false, text: "Greška u vezi — pokušaj ponovo" });
    else if (r.ok) setResult({ ok: true, text: `Vaučer prihvaćen: ${fmtRsd(r.amount ?? 0)}` });
    else setResult({ ok: false, text: REDEEM_MESSAGES[r.reason ?? ""] ?? "Vaučer nije prihvaćen" });
    load();
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-neutral-900 to-neutral-950 border border-yellow-500/30 shadow-2xl p-6 text-center space-y-4">
        <img src="/vip-taxi-logo.png" alt="VIP Taxi" className="h-16 w-16 mx-auto rounded-2xl object-cover" />
        <p className="text-xs uppercase tracking-[0.3em] text-yellow-400">Digitalni vaučer</p>

        {v === undefined ? (
          <div className="py-16"><Loader2 className="h-8 w-8 animate-spin mx-auto text-yellow-400" /></div>
        ) : v === null ? (
          <p className="py-12 text-neutral-300">Vaučer nije pronađen. Proveri link.</p>
        ) : (
          <>
            <p className="text-5xl font-display font-bold text-yellow-400">{fmtRsd(v.amount)}</p>
            {v.campaign && <p className="text-sm text-neutral-300">{v.campaign}</p>}
            {v.status === "active" && qr ? (
              <>
                <div className="bg-white rounded-2xl p-3 mx-auto w-fit"><img src={qr} alt="QR kod vaučera" className="w-64 h-64" /></div>
                <p className="text-sm text-neutral-300">Pokaži ovaj QR kod vozaču VIP taksija na kraju vožnje.</p>
              </>
            ) : (
              <div className={`rounded-xl py-4 px-3 ${v.status === "redeemed" || v.status === "paid" ? "bg-green-500/10 text-green-300" : "bg-red-500/10 text-red-300"}`}>
                <p className="font-semibold">{v.status === "redeemed" || v.status === "paid" ? "Vaučer je iskorišćen" : STATUS_LABEL[v.status]}</p>
                {v.redeemed_at && <p className="text-xs mt-1">{fmtD(v.redeemed_at)}</p>}
              </div>
            )}
            <div className="text-xs text-neutral-400 space-y-0.5">
              <p className="font-mono tracking-wider">{v.code}</p>
              {v.expires_at && <p>Važi do {fmtD(v.expires_at)}</p>}
              <p>Jednokratan vaučer · vrednost se koristi u celosti</p>
            </div>

            {driverCode && v.status === "active" && !result && (
              <Button className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-semibold" disabled={busy} onClick={redeem}>
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Unovči vaučer (vozač)
              </Button>
            )}
            {result && (
              <div className={`rounded-xl p-3 flex items-center gap-2 justify-center ${result.ok ? "bg-green-500/15 text-green-300" : "bg-red-500/15 text-red-300"}`}>
                {result.ok ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}<span className="font-medium">{result.text}</span>
              </div>
            )}
            {driverCode && <Link to="/vozac" className="block text-xs text-yellow-400 underline">Moja vozačka aplikacija</Link>}
          </>
        )}
        <p className="text-[11px] text-neutral-500 pt-2">VIP Taxi</p>
      </div>
    </div>
  );
}
