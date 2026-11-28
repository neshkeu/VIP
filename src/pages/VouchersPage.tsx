import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Loader2, Plus, Copy, MessageCircle, QrCode, Ban, Download, RefreshCw, KeyRound, Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/context/AppContext";
import { useDriverRoles } from "@/hooks/useDriverRoles";
import { fmtD } from "@/lib/date";
import {
  STATUS_CLASS, STATUS_LABEL, driverPortalUrl, effectiveStatus, fmtRsd, newCode, newDriverCode, newToken, voucherUrl, whatsappUrl,
  type DigitalVoucher, type VoucherStatus,
} from "@/lib/vouchers";
import { ReportTable, type ReportCol } from "@/components/ReportTable";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const copy = async (text: string, what = "Link") => {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} kopiran`); }
  catch { toast.error("Kopiranje nije uspelo — označi i kopiraj ručno"); }
};
const shareText = (v: Pick<DigitalVoucher, "amount" | "token" | "expires_at">) =>
  `Vaš VIP Taxi vaučer od ${fmtRsd(v.amount)}${v.expires_at ? ` (važi do ${fmtD(v.expires_at)})` : ""}. Pokažite QR kod vozaču na kraju vožnje: ${voucherUrl(v.token)}`;

// ─── QR prikaz (za štampu / pokazivanje) ───
function QrDialog({ v, onClose }: { v: DigitalVoucher | null; onClose: () => void }) {
  const [img, setImg] = useState("");
  useEffect(() => { if (v) QRCode.toDataURL(voucherUrl(v.token), { width: 600, margin: 1 }).then(setImg); else setImg(""); }, [v]);
  const print = () => {
    if (!v || !img) return;
    const w = window.open("", "_blank"); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${v.code}</title></head><body style="font-family:Arial;text-align:center;padding:30px">
      <h2 style="margin:0">VIP TAXI — vaučer</h2><p style="font-size:32px;font-weight:bold;margin:10px 0">${fmtRsd(v.amount)}</p>
      <img src="${img}" style="width:320px;height:320px"/><p style="font-family:monospace;font-size:18px">${v.code}</p>
      ${v.expires_at ? `<p>Važi do ${fmtD(v.expires_at)}</p>` : ""}<p style="color:#666;font-size:12px">Jednokratan vaučer. Pokažite QR kod vozaču VIP taksija.</p></body></html>`);
    w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 200);
  };
  return (
    <Dialog open={!!v} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>{v?.code}</DialogTitle><DialogDescription>{v ? `${fmtRsd(v.amount)}${v.campaign ? ` · ${v.campaign}` : ""}` : ""}</DialogDescription></DialogHeader>
        {img ? <img src={img} alt="QR" className="w-full rounded-lg border" /> : <Loader2 className="h-6 w-6 animate-spin mx-auto my-12" />}
        <DialogFooter className="flex-row gap-2 sm:justify-between">
          <Button variant="outline" size="sm" onClick={() => v && copy(voucherUrl(v.token))}><Copy className="h-4 w-4 mr-1.5" />Link</Button>
          <Button variant="outline" size="sm" onClick={print}><Printer className="h-4 w-4 mr-1.5" />Štampaj</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Izdavanje novih vaučera ───
function NewVouchersDialog({ open, onClose, onCreated, campaigns }: { open: boolean; onClose: () => void; onCreated: (list: DigitalVoucher[]) => void; campaigns: string[] }) {
  const { displayName } = useApp();
  const [amount, setAmount] = useState("400");
  const [count, setCount] = useState("1");
  const [campaign, setCampaign] = useState("");
  const [recipient, setRecipient] = useState("");
  const [expires, setExpires] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setCount("1"); setRecipient(""); setNote(""); } }, [open]);
  const n = Math.max(0, Math.min(500, Math.floor(Number(count) || 0)));

  const save = async () => {
    if (!(Number(amount) > 0) || n < 1) return;
    setSaving(true);
    try {
      const rows = Array.from({ length: n }, () => ({
        code: newCode(), token: newToken(), amount: Number(amount), campaign: campaign.trim() || null,
        recipient: n === 1 ? recipient.trim() || null : null, note: note.trim() || null, expires_at: expires || null,
        status: "active", created_by: displayName || "kancelarija",
      }));
      const { data, error } = await supabase.from("digital_vouchers").insert(rows).select();
      if (error) throw error;
      toast.success(`Napravljeno ${n} ${n === 1 ? "vaučer" : "vaučera"} od ${fmtRsd(Number(amount))}`);
      onCreated(data as DigitalVoucher[]);
    } catch (e: any) { toast.error("Greška: " + e.message); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Novi digitalni vaučeri</DialogTitle><DialogDescription>Svaki vaučer dobija svoj jednokratni link sa QR kodom</DialogDescription></DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label>Vrednost (RSD)</Label>
            <div className="flex gap-1.5 flex-wrap">
              {[400, 800, 1000, 2000].map(a => <Button key={a} type="button" size="sm" variant={Number(amount) === a ? "default" : "outline"} onClick={() => setAmount(String(a))}>{a}</Button>)}
              <Input type="number" className="w-28 h-9" value={amount} onChange={e => setAmount(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5"><Label>Broj komada</Label><Input type="number" min={1} max={500} value={count} onChange={e => setCount(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>Važi do (opciono)</Label><Input type="date" value={expires} onChange={e => setExpires(e.target.value)} /></div>
          </div>
          <div className="grid gap-1.5">
            <Label>Kampanja</Label>
            <Input list="vip-campaigns" placeholder="npr. Black Friday, Firma X, Instagram" value={campaign} onChange={e => setCampaign(e.target.value)} />
            <datalist id="vip-campaigns">{campaigns.map(c => <option key={c} value={c} />)}</datalist>
          </div>
          {n === 1 && <div className="grid gap-1.5"><Label>Za koga (opciono)</Label><Input placeholder="ime ili telefon stranke" value={recipient} onChange={e => setRecipient(e.target.value)} /></div>}
          <div className="grid gap-1.5"><Label>Napomena (opciono)</Label><Input value={note} onChange={e => setNote(e.target.value)} /></div>
          {n > 0 && Number(amount) > 0 && <p className="text-xs text-muted-foreground">Ukupno: {n} × {fmtRsd(Number(amount))} = <strong>{fmtRsd(n * Number(amount))}</strong></p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Otkaži</Button>
          <Button disabled={saving || !(Number(amount) > 0) || n < 1} onClick={save}>{saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Napravi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Upravo napravljeni: linkovi za slanje ───
function CreatedDialog({ list, onClose, onQr }: { list: DigitalVoucher[]; onClose: () => void; onQr: (v: DigitalVoucher) => void }) {
  const downloadCsv = () => {
    const lines = ["Kod;Vrednost;Kampanja;Važi do;Link", ...list.map(v => `${v.code};${v.amount};${v.campaign ?? ""};${v.expires_at ?? ""};${voucherUrl(v.token)}`)];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `vauceri_${list[0]?.campaign || "novi"}.csv`; a.click();
  };
  return (
    <Dialog open={list.length > 0} onOpenChange={o => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Vaučeri su spremni</DialogTitle><DialogDescription>Pošalji link stranci (WhatsApp, Viber, SMS, mejl). Link se može iskoristiti samo jednom.</DialogDescription></DialogHeader>
        {list.length > 1 && <Button variant="outline" size="sm" onClick={downloadCsv}><Download className="h-4 w-4 mr-1.5" />Preuzmi sve linkove (Excel)</Button>}
        <ul className="divide-y rounded-lg border">
          {list.map(v => (
            <li key={v.id} className="p-2.5 flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0"><p className="font-mono font-semibold">{v.code}</p><p className="text-xs text-muted-foreground truncate">{fmtRsd(v.amount)}{v.recipient ? ` · ${v.recipient}` : ""}</p></div>
              <div className="flex gap-1 shrink-0">
                <Button size="icon" variant="ghost" title="Kopiraj link" onClick={() => copy(voucherUrl(v.token))}><Copy className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" title="Pošalji na WhatsApp" onClick={() => window.open(whatsappUrl(shareText(v), v.recipient), "_blank")}><MessageCircle className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" title="QR" onClick={() => onQr(v)}><QrCode className="h-4 w-4" /></Button>
              </div>
            </li>
          ))}
        </ul>
        <DialogFooter><Button onClick={onClose}>Gotovo</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ═══ STRANICA ═══
export default function VouchersPage() {
  const { drivers, updateDriver } = useApp();
  const { isOperativni, operativeVehicleId } = useDriverRoles();
  const { vehicles } = useApp();
  const [list, setList] = useState<DigitalVoucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [created, setCreated] = useState<DigitalVoucher[]>([]);
  const [qrFor, setQrFor] = useState<DigitalVoucher | null>(null);
  const [cancelFor, setCancelFor] = useState<DigitalVoucher | null>(null);
  const [statusF, setStatusF] = useState<"all" | VoucherStatus>("all");
  const [campF, setCampF] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const out: DigitalVoucher[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("digital_vouchers").select("*").order("created_at", { ascending: false }).range(from, from + 999);
      if (error) { toast.error("Greška: " + error.message); break; }
      out.push(...((data ?? []) as DigitalVoucher[]));
      if (!data || data.length < 1000) break;
    }
    setList(out); setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const driverName = (id: string | null) => (id && drivers.find(d => d.id === id)?.full_name) || "";
  const campaigns = useMemo(() => [...new Set(list.map(v => v.campaign).filter((c): c is string => !!c))].sort(), [list]);
  const withStatus = useMemo(() => list.map(v => ({ ...v, st: effectiveStatus(v) })), [list]);
  const filtered = withStatus.filter(v => (statusF === "all" || v.st === statusF) && (campF === "all" || (v.campaign ?? "") === campF)
    && (!q.trim() || [v.code, v.recipient, v.campaign, driverName(v.redeemed_by)].some(x => (x ?? "").toLowerCase().includes(q.trim().toLowerCase()))));

  const stat = (s: VoucherStatus) => { const r = withStatus.filter(v => v.st === s); return { n: r.length, sum: r.reduce((a, v) => a + Number(v.amount), 0) }; };

  const doCancel = async () => {
    if (!cancelFor) return;
    const { error } = await supabase.from("digital_vouchers").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", cancelFor.id).eq("status", "active");
    if (error) toast.error("Greška: " + error.message); else toast.success(`Vaučer ${cancelFor.code} poništen`);
    setCancelFor(null); load();
  };

  type Row = DigitalVoucher & { st: VoucherStatus };
  const cols: ReportCol<Row>[] = [
    { key: "code", label: "Kod", value: r => r.code, render: r => <span className="font-mono font-semibold">{r.code}</span> },
    { key: "amount", label: "Vrednost", value: r => Number(r.amount), money: true, sum: true },
    { key: "st", label: "Status", value: r => STATUS_LABEL[r.st], render: r => <Badge variant="outline" className={`text-xs ${STATUS_CLASS[r.st]}`}>{STATUS_LABEL[r.st]}</Badge> },
    { key: "campaign", label: "Kampanja", value: r => r.campaign },
    { key: "recipient", label: "Za koga", value: r => r.recipient },
    { key: "created", label: "Napravljen", value: r => r.created_at, render: r => fmtD(r.created_at) },
    { key: "exp", label: "Važi do", value: r => r.expires_at, render: r => r.expires_at ? fmtD(r.expires_at) : "—" },
    { key: "drv", label: "Iskoristio (vozač)", value: r => driverName(r.redeemed_by) },
    { key: "red", label: "Kada", value: r => r.redeemed_at, render: r => r.redeemed_at ? new Date(r.redeemed_at).toLocaleString("sr-RS", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—" },
    { key: "paid", label: "Isplaćen", value: r => r.paid_at, render: r => r.paid_at ? fmtD(r.paid_at) : "—" },
    { key: "act", label: "", value: () => null, render: r => (
      <span className="flex gap-0.5" onClick={e => e.stopPropagation()}>
        <Button size="icon" variant="ghost" className="h-7 w-7" title="Kopiraj link" onClick={() => copy(voucherUrl(r.token))}><Copy className="h-3.5 w-3.5" /></Button>
        {r.st === "active" && <Button size="icon" variant="ghost" className="h-7 w-7" title="Pošalji na WhatsApp" onClick={() => window.open(whatsappUrl(shareText(r), r.recipient), "_blank")}><MessageCircle className="h-3.5 w-3.5" /></Button>}
        <Button size="icon" variant="ghost" className="h-7 w-7" title="QR" onClick={() => setQrFor(r)}><QrCode className="h-3.5 w-3.5" /></Button>
        {r.st === "active" && <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" title="Poništi" onClick={() => setCancelFor(r)}><Ban className="h-3.5 w-3.5" /></Button>}
      </span>
    ) },
  ];

  // Po kampanji
  const byCampaign = useMemo(() => {
    const m = new Map<string, { id: string; c: string; n: number; sum: number; used: number; usedSum: number; paidSum: number }>();
    for (const v of withStatus) {
      const k = v.campaign || "(bez kampanje)";
      const r = m.get(k) ?? { id: k, c: k, n: 0, sum: 0, used: 0, usedSum: 0, paidSum: 0 };
      r.n++; r.sum += Number(v.amount);
      if (v.st === "redeemed" || v.st === "paid") { r.used++; r.usedSum += Number(v.amount); }
      if (v.st === "paid") r.paidSum += Number(v.amount);
      m.set(k, r);
    }
    return [...m.values()];
  }, [withStatus]);

  // Pristup vozača (lični kod za aplikaciju)
  const opDrivers = useMemo(() => drivers.filter(d => d.status === "active" && isOperativni(d)).sort((a, b) => a.full_name.localeCompare(b.full_name)), [drivers, isOperativni]);
  const setDriverCode = async (id: string) => {
    try { await updateDriver(id, { portal_code: newDriverCode() }); toast.success("Kod vozača napravljen"); }
    catch { /* toast u updateDriver */ }
  };
  const driverShare = (d: { full_name: string; portal_code?: string | null }) =>
    `VIP Vozač — tvoja aplikacija za skeniranje vaučera. Otvori ovaj link na telefonu i dodaj ga na početni ekran: ${driverPortalUrl(d.portal_code!)}`;

  const s = { active: stat("active"), redeemed: stat("redeemed"), paid: stat("paid") };
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold">Digitalni vaučeri</h1>
          <p className="text-muted-foreground text-sm">Stranka dobija link sa QR kodom · vozač skenira u aplikaciji „VIP Vozač“ · isplata kroz obračun u Kasi</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={load} disabled={loading}><RefreshCw className="h-4 w-4 mr-2" />Osveži</Button>
          <Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4 mr-2" />Novi vaučeri</Button>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {([["Aktivni (kod stranaka)", s.active, "text-green-600"], ["Iskorišćeni — čekaju isplatu", s.redeemed, "text-amber-600"], ["Isplaćeni vozačima", s.paid, "text-blue-600"]] as const).map(([t, v, c]) => (
          <Card key={t}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{t}</p><p className={`text-2xl font-display font-bold ${c}`}>{fmtRsd(v.sum)}</p><p className="text-xs text-muted-foreground">{v.n} kom.</p></CardContent></Card>
        ))}
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Ukupno izdato</p><p className="text-2xl font-display font-bold">{fmtRsd(list.reduce((a, v) => a + Number(v.amount), 0))}</p><p className="text-xs text-muted-foreground">{list.length} kom.</p></CardContent></Card>
      </div>

      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">Vaučeri</TabsTrigger>
          <TabsTrigger value="camp">Po kampanji</TabsTrigger>
          <TabsTrigger value="drivers">Aplikacija za vozače</TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input placeholder="Pretraga: kod, stranka, vozač" value={q} onChange={e => setQ(e.target.value)} className="w-60" />
            <Select value={statusF} onValueChange={v => setStatusF(v as any)}>
              <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Svi statusi</SelectItem>
                {(["active", "redeemed", "paid", "expired", "cancelled"] as VoucherStatus[]).map(k => <SelectItem key={k} value={k}>{STATUS_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={campF} onValueChange={setCampF}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Sve kampanje</SelectItem>{campaigns.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {loading ? <div className="py-12 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></div> : (
            <ReportTable title="Digitalni vaučeri" fileName="digitalni-vauceri" rowKey={r => r.id} rows={filtered} cols={cols} defaultSort="created"
              empty="Još nema vaučera — klikni „Novi vaučeri“" maxHeight={640} />
          )}
        </TabsContent>

        <TabsContent value="camp" className="mt-4">
          <ReportTable title="Po kampanji" fileName="vauceri-kampanje" rowKey={r => r.id} rows={byCampaign} defaultSort="sum"
            cols={[
              { key: "c", label: "Kampanja", value: r => r.c },
              { key: "n", label: "Izdato kom.", value: r => r.n, num: true, sum: true },
              { key: "sum", label: "Izdato RSD", value: r => r.sum, money: true, sum: true },
              { key: "used", label: "Iskorišćeno kom.", value: r => r.used, num: true, sum: true },
              { key: "pct", label: "Iskorišćenost %", value: r => r.n ? Math.round(r.used / r.n * 100) : 0, num: true },
              { key: "usedSum", label: "Iskorišćeno RSD", value: r => r.usedSum, money: true, sum: true },
              { key: "paidSum", label: "Isplaćeno vozačima", value: r => r.paidSum, money: true, sum: true },
            ]} />
        </TabsContent>

        <TabsContent value="drivers" className="mt-4 space-y-3">
          <Card><CardContent className="p-4 text-sm space-y-1">
            <p className="font-semibold">Kako vozač dobija aplikaciju</p>
            <p className="text-muted-foreground">1. Klikni <strong>Napravi kod</strong> kod vozača. 2. Pošalji mu link na WhatsApp. 3. Vozač otvori link na telefonu i izabere „Dodaj na početni ekran“ / „Instaliraj“. Posle toga otvara „VIP Vozač“ kao aplikaciju i skenira vaučere. Vozač vidi samo svoje vaučere.</p>
          </CardContent></Card>
          <Card><CardContent className="p-0">
            <ul className="divide-y">
              {opDrivers.map(d => {
                const code = d.portal_code ?? null;
                const kb = vehicles.find(v => v.id === operativeVehicleId(d))?.taxi_license_number;
                return (
                  <li key={d.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div><p className="font-medium">{d.full_name}</p><p className="text-xs text-muted-foreground">{kb ? `KB ${kb}` : ""}{d.phone ? ` · ${d.phone}` : ""}</p></div>
                    <div className="flex items-center gap-1.5">
                      {code ? (
                        <>
                          <span className="font-mono text-xs bg-muted rounded px-2 py-1">{code}</span>
                          <Button size="icon" variant="ghost" className="h-8 w-8" title="Kopiraj link" onClick={() => copy(driverPortalUrl(code))}><Copy className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8" title="Pošalji vozaču na WhatsApp" onClick={() => window.open(whatsappUrl(driverShare({ full_name: d.full_name, portal_code: code }), d.phone), "_blank")}><MessageCircle className="h-4 w-4" /></Button>
                          <Button size="sm" variant="outline" className="h-8" title="Novi kod (stari prestaje da važi)" onClick={() => setDriverCode(d.id)}><KeyRound className="h-3.5 w-3.5 mr-1" />Novi kod</Button>
                        </>
                      ) : <Button size="sm" variant="outline" className="h-8" onClick={() => setDriverCode(d.id)}><KeyRound className="h-3.5 w-3.5 mr-1" />Napravi kod</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent></Card>
        </TabsContent>
      </Tabs>

      <NewVouchersDialog open={newOpen} onClose={() => setNewOpen(false)} campaigns={campaigns}
        onCreated={l => { setNewOpen(false); setCreated(l); load(); }} />
      <CreatedDialog list={created} onClose={() => setCreated([])} onQr={setQrFor} />
      <QrDialog v={qrFor} onClose={() => setQrFor(null)} />
      <Dialog open={!!cancelFor} onOpenChange={o => { if (!o) setCancelFor(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Poništi vaučer {cancelFor?.code}?</DialogTitle><DialogDescription>Link prestaje da važi i vozač ga više ne može skenirati.</DialogDescription></DialogHeader>
          <DialogFooter><Button variant="outline" onClick={() => setCancelFor(null)}>Ne</Button><Button variant="destructive" onClick={doCancel}>Poništi</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
