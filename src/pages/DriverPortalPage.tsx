import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, CheckCircle2, XCircle, ScanLine, LogOut, Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QrScanner } from "@/components/QrScanner";
import { REDEEM_MESSAGES, fmtRsd, getSavedDriverCode, parseVoucherToken, saveDriverCode } from "@/lib/vouchers";
import { todayISO, localISO } from "@/lib/date";

interface MyVoucher { code: string; amount: number; status: string; redeemed_at: string; paid_at: string | null }
type Result = { ok: boolean; title: string; detail?: string };

// PWA za vozača: prijava ličnim kodom (link /vozac?k=KOD), skeniranje digitalnih vaučera
// i pregled sopstvenih vaučera. Vozač NE vidi ostatak aplikacije.
export default function DriverPortalPage() {
  const [params, setParams] = useSearchParams();
  const [code, setCode] = useState<string | null>(getSavedDriverCode());
  const [name, setName] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [input, setInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [mine, setMine] = useState<MyVoucher[]>([]);
  const [installEvt, setInstallEvt] = useState<any>(null);

  // PWA: manifest i ikonica samo za vozački deo
  useEffect(() => {
    document.title = "VIP Vozač";
    const add = (tag: string, attrs: Record<string, string>) => {
      const el = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      el.setAttribute("data-vozac", "1"); document.head.appendChild(el);
    };
    add("link", { rel: "manifest", href: "/vozac.webmanifest" });
    add("meta", { name: "theme-color", content: "#0a0a0a" });
    add("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
    add("meta", { name: "apple-mobile-web-app-title", content: "VIP Vozač" });
    add("link", { rel: "apple-touch-icon", href: "/vozac-icon-192.png" });
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/vozac-sw.js", { scope: "/vozac" }).catch(() => {});
    const onPrompt = (e: any) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); document.querySelectorAll("[data-vozac]").forEach(el => el.remove()); };
  }, []);

  const login = useCallback(async (c: string) => {
    setChecking(true);
    const { data } = await supabase.rpc("driver_portal_login", { p_code: c });
    const row = (data as { driver_id: string; full_name: string }[] | null)?.[0];
    if (row) { saveDriverCode(c.toUpperCase().trim()); setCode(c.toUpperCase().trim()); setName(row.full_name); }
    else { saveDriverCode(null); setCode(null); setName(null); if (c) setResult({ ok: false, title: "Kod nije ispravan", detail: "Proveri kod koji si dobio od kancelarije." }); }
    setChecking(false);
  }, []);

  useEffect(() => {
    const k = params.get("k");
    if (k) { setParams({}, { replace: true }); login(k); }
    else if (code) login(code);
    else setChecking(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMine = useCallback(async () => {
    if (!code) return;
    const { data } = await supabase.rpc("driver_vouchers", { p_driver_code: code });
    setMine((data as MyVoucher[]) ?? []);
  }, [code]);
  useEffect(() => { if (name) loadMine(); }, [name, loadMine]);

  const onScan = useCallback(async (text: string) => {
    if (busy || !code) return;
    const token = parseVoucherToken(text);
    setScanning(false);
    if (!token) { setResult({ ok: false, title: "Ovo nije VIP vaučer", detail: "QR kod nije prepoznat kao digitalni vaučer." }); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("voucher_redeem", { p_token: token, p_driver_code: code });
    setBusy(false);
    const r = data as { ok: boolean; reason?: string; amount?: number; code?: string; by?: string; redeemed_at?: string; expires_at?: string } | null;
    if (error || !r) setResult({ ok: false, title: "Greška u vezi", detail: "Proveri internet i skeniraj ponovo." });
    else if (r.ok) {
      setResult({ ok: true, title: `Prihvaćen ${fmtRsd(r.amount ?? 0)}`, detail: `Vaučer ${r.code} — isplata na obračunu u kasi.` });
      try { navigator.vibrate?.(150); } catch { /* */ }
    } else {
      const when = r.redeemed_at ? new Date(r.redeemed_at).toLocaleString("sr-RS", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
      setResult({ ok: false, title: REDEEM_MESSAGES[r.reason ?? ""] ?? "Vaučer nije prihvaćen",
        detail: r.reason === "used" ? `${r.code} · ${when}${r.by ? ` · ${r.by}` : ""}` : r.code });
      try { navigator.vibrate?.([80, 60, 80]); } catch { /* */ }
    }
    loadMine();
  }, [busy, code, loadMine]);

  const logout = () => { saveDriverCode(null); setCode(null); setName(null); setMine([]); setResult(null); };
  const today = todayISO();
  const unpaid = mine.filter(v => v.status === "redeemed");
  const todayList = mine.filter(v => v.redeemed_at && localISO(new Date(v.redeemed_at)) === today);

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <div className="mx-auto max-w-md p-4 space-y-4">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/vip-taxi-logo.png" alt="" className="h-10 w-10 rounded-xl object-cover" />
            <div>
              <p className="text-sm font-bold tracking-wide">VIP Vozač</p>
              {name && <p className="text-xs text-neutral-400">{name}</p>}
            </div>
          </div>
          {name && <button onClick={logout} className="text-neutral-500 hover:text-white" title="Odjava"><LogOut className="h-5 w-5" /></button>}
        </header>

        {checking ? (
          <div className="py-24 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-yellow-400" /></div>
        ) : !name ? (
          <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-5 space-y-3">
            <p className="font-semibold">Prijava vozača</p>
            <p className="text-sm text-neutral-400">Otvori link koji si dobio od kancelarije, ili upiši svoj kod.</p>
            <Input value={input} onChange={e => setInput(e.target.value.toUpperCase())} placeholder="KOD VOZAČA"
              className="bg-neutral-950 border-neutral-700 text-center text-lg tracking-[0.3em] font-mono" />
            <Button className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-semibold" disabled={input.trim().length < 6} onClick={() => login(input)}>Prijavi se</Button>
            {result && !result.ok && <p className="text-sm text-red-400 text-center">{result.title}</p>}
          </div>
        ) : (
          <>
            {scanning ? (
              <div className="space-y-3">
                <QrScanner onResult={onScan} paused={busy} />
                <Button variant="outline" className="w-full border-neutral-700 bg-transparent text-white" onClick={() => setScanning(false)}>Otkaži</Button>
              </div>
            ) : (
              <button onClick={() => { setResult(null); setScanning(true); }} disabled={busy}
                className="w-full rounded-3xl bg-yellow-500 hover:bg-yellow-400 active:scale-[0.99] text-black py-10 flex flex-col items-center gap-2 font-bold text-xl shadow-lg">
                {busy ? <Loader2 className="h-10 w-10 animate-spin" /> : <ScanLine className="h-12 w-12" />}
                Skeniraj vaučer
              </button>
            )}

            {result && (
              <div className={`rounded-2xl p-4 flex gap-3 items-start ${result.ok ? "bg-green-500/15 text-green-200 border border-green-500/30" : "bg-red-500/15 text-red-200 border border-red-500/30"}`}>
                {result.ok ? <CheckCircle2 className="h-8 w-8 shrink-0 text-green-400" /> : <XCircle className="h-8 w-8 shrink-0 text-red-400" />}
                <div><p className="font-bold text-lg">{result.title}</p>{result.detail && <p className="text-sm opacity-80">{result.detail}</p>}</div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-3">
                <p className="text-xs text-neutral-400">Danas</p>
                <p className="text-xl font-bold">{fmtRsd(todayList.reduce((s, v) => s + Number(v.amount), 0))}</p>
                <p className="text-xs text-neutral-500">{todayList.length} vaučera</p>
              </div>
              <div className="rounded-2xl bg-neutral-900 border border-neutral-800 p-3">
                <p className="text-xs text-neutral-400">Za isplatu na obračunu</p>
                <p className="text-xl font-bold text-yellow-400">{fmtRsd(unpaid.reduce((s, v) => s + Number(v.amount), 0))}</p>
                <p className="text-xs text-neutral-500">{unpaid.length} vaučera</p>
              </div>
            </div>

            <div className="rounded-2xl bg-neutral-900 border border-neutral-800">
              <p className="px-4 pt-3 pb-2 text-sm font-semibold">Moji vaučeri (60 dana)</p>
              {mine.length === 0 ? <p className="px-4 pb-4 text-sm text-neutral-500">Još nema skeniranih vaučera.</p> : (
                <ul className="divide-y divide-neutral-800">
                  {mine.map(v => (
                    <li key={v.code} className="px-4 py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-mono">{v.code}</p>
                        <p className="text-xs text-neutral-500">{new Date(v.redeemed_at).toLocaleString("sr-RS", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">{fmtRsd(Number(v.amount))}</p>
                        <p className={`text-xs ${v.status === "paid" ? "text-blue-300" : "text-yellow-400"}`}>{v.status === "paid" ? "isplaćen" : "čeka obračun"}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {installEvt && (
              <Button variant="outline" className="w-full border-neutral-700 bg-transparent text-white" onClick={async () => { installEvt.prompt(); setInstallEvt(null); }}>
                <Download className="h-4 w-4 mr-2" />Instaliraj aplikaciju na telefon
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
