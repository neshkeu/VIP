import { useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/context/AppContext";
import { useDriverRoles } from "@/hooks/useDriverRoles";
import { extractPdfLines, parseStatementLines, guessDriver, type CardStatement, type CardTx } from "@/lib/cardStatement";
import { DriverCombobox } from "@/components/DriverCombobox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { AlertTriangle, CheckCircle2, FileUp, Loader2, Smartphone, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { fmtD } from "@/lib/date";

const fmt = (n: number) => n.toLocaleString("sr-RS", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " RSD";
const txKey = (t: { locCode: string; date: string; card: string; auth: string; gross: number }) =>
  `${t.locCode}|${t.date}|${t.card}|${t.auth}|${Number(t.gross).toFixed(2)}`;

interface LocRow { code: string; label: string; kind: "app" | "terminal"; brands: Set<string>; txs: (CardTx & { brand: string; statementDate: string | null })[] }

export function CardImportDialog() {
  const { drivers, displayName, refetchAll } = useApp();
  const { operativeVehicleId } = useDriverRoles();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState<(CardStatement & { error?: string })[]>([]);
  const [driverFor, setDriverFor] = useState<Record<string, string>>({});
  const [dups, setDups] = useState<Set<string>>(new Set());
  const [excelEnd, setExcelEnd] = useState<string | null>(null);
  const [includeOld, setIncludeOld] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => { setFiles([]); setDriverFor({}); setDups(new Set()); setIncludeOld(false); };

  // Sva prodajna mesta iz svih izvoda (Master + Visa, aplikacija + terminal)
  const locs = useMemo(() => {
    const m = new Map<string, LocRow>();
    for (const f of files) for (const l of f.locations) {
      const row = m.get(l.code) ?? { code: l.code, label: l.label, kind: l.kind, brands: new Set<string>(), txs: [] };
      row.brands.add(f.brand);
      row.txs.push(...l.txs.map(t => ({ ...t, brand: f.brand, statementDate: f.statementDate })));
      m.set(l.code, row);
    }
    return [...m.values()].sort((a, b) => a.kind === b.kind ? a.label.localeCompare(b.label, "sr", { numeric: true }) : a.kind === "terminal" ? -1 : 1);
  }, [files]);

  const isOld = (t: CardTx) => !!excelEnd && t.date <= excelEnd;
  const seen = new Set<string>();
  const status = (t: CardTx): "dup" | "old" | "new" => {
    const k = txKey(t);
    if (dups.has(k) || seen.has(k)) return "dup";
    seen.add(k);
    return isOld(t) && !includeOld ? "old" : "new";
  };
  const plan = locs.map(l => {
    const st = l.txs.map(t => ({ t, s: status(t) }));
    const fresh = st.filter(x => x.s === "new").map(x => x.t);
    return { ...l, fresh, dupN: st.filter(x => x.s === "dup").length, oldN: st.filter(x => x.s === "old").length };
  });
  const toImport = plan.flatMap(l => (driverFor[l.code] ? l.fresh : []));
  const missingDriver = plan.filter(l => l.fresh.length > 0 && !driverFor[l.code]);
  const sum = toImport.reduce((a, t) => ({ g: a.g + t.gross, f: a.f + t.fee, n: a.n + t.net }), { g: 0, f: 0, n: 0 });
  const problems = files.flatMap(f => [...(f.error ? [f.error] : []), ...f.problems].map(p => `${f.fileName}: ${p}`));

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      const parsed: (CardStatement & { error?: string })[] = [...files];
      for (const file of Array.from(list)) {
        if (parsed.some(p => p.fileName === file.name)) continue;
        try {
          const lines = await extractPdfLines(await file.arrayBuffer());
          parsed.push(parseStatementLines(lines, file.name));
        } catch (e) {
          parsed.push({ fileName: file.name, statementDate: null, brand: "", locations: [], txs: [], total: null, problems: [], error: "Ne mogu da pročitam PDF (" + (e instanceof Error ? e.message : String(e)) + ")" });
        }
      }
      setFiles(parsed);

      const codes = [...new Set(parsed.flatMap(p => p.locations.map(l => l.code)))];
      const dates = parsed.flatMap(p => p.txs.map(t => t.date)).sort();
      const [mapRes, exRes, xlRes] = await Promise.all([
        codes.length ? supabase.from("card_merchant_map").select("location_code, driver_id").in("location_code", codes) : Promise.resolve({ data: [] as { location_code: string; driver_id: string | null }[] }),
        codes.length && dates.length
          ? supabase.from("card_reports").select("location_code, date, card_mask, auth_code, gross_amount").in("location_code", codes).gte("date", dates[0]).lte("date", dates[dates.length - 1])
          : Promise.resolve({ data: [] as any[] }),
        supabase.from("cash_entries").select("date").eq("type", "kartica").eq("received_by", "Excel uvoz").order("date", { ascending: false }).limit(1),
      ]);
      setExcelEnd(xlRes.data?.[0]?.date ?? null);
      setDups(new Set((exRes.data ?? []).map((r: any) => txKey({ locCode: r.location_code, date: r.date, card: r.card_mask, auth: r.auth_code, gross: r.gross_amount }))));
      const saved = Object.fromEntries((mapRes.data ?? []).filter(r => r.driver_id).map(r => [r.location_code, r.driver_id as string]));
      setDriverFor(prev => {
        const next = { ...prev };
        for (const p of parsed) for (const l of p.locations) {
          if (next[l.code]) continue;
          if (saved[l.code]) next[l.code] = saved[l.code];
          else if (l.kind === "app") { const g = guessDriver(l.label, drivers); if (g) next[l.code] = g.id; }
        }
        return next;
      });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      // 1) Zapamti vozača za svako prodajno mesto (sledeći put se popuni samo)
      const mapRows = locs.filter(l => driverFor[l.code]).map(l => ({
        location_code: l.code, label: l.label, kind: l.kind, driver_id: driverFor[l.code], updated_by: displayName, updated_at: new Date().toISOString(),
      }));
      if (mapRows.length) {
        const { error } = await supabase.from("card_merchant_map").upsert(mapRows, { onConflict: "location_code" });
        if (error) throw error;
      }
      // 2) Transakcije → izvodi kartica (neisplaćeni; isplaćuju se kroz obračun u Kasi)
      const rows = plan.flatMap(l => {
        const drvId = driverFor[l.code];
        if (!drvId) return [];
        const drv = drivers.find(d => d.id === drvId);
        const vehId = drv ? operativeVehicleId(drv) : null;
        return l.fresh.map(t => ({
          driver_id: drvId, vehicle_id: vehId ?? null,
          card_type: `${l.kind === "app" ? "Aplikacija" : `Terminal ${l.label}`} · ${t.brand}`,
          gross_amount: t.gross, deduction_amount: t.fee,
          deduction_pct: t.gross > 0 ? Number(((t.fee / t.gross) * 100).toFixed(2)) : 0,
          net_amount: t.net, date: t.date, period_from: t.date, period_to: t.date,
          paid_out: false, received_by: displayName,
          notes: `Izvod ${t.statementDate ? fmtD(t.statementDate) : ""} · ${l.label}`.trim(),
          brand: t.brand, location_code: l.code, location_label: l.label, card_mask: t.card, auth_code: t.auth, statement_date: t.statementDate,
        }));
      });
      if (rows.length) {
        const { error } = await supabase.from("card_reports").insert(rows);
        if (error) throw error;
      }
      await refetchAll();
      toast.success(`Uvezeno ${rows.length} ${rows.length === 1 ? "transakcija" : "transakcija"}`);
      setOpen(false); reset();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String((e as any)?.message ?? e);
      toast.error(msg.includes("card_reports_tx_key") ? "Neke transakcije su već uvezene — otvori uvoz ponovo." : "Greška: " + msg);
    } finally { setSaving(false); }
  };

  const driverOptions = drivers
    .filter(d => d.status === "active")
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
    .map(d => ({ value: d.id, label: d.full_name }));

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline"><FileUp className="mr-2 h-4 w-4" />Uvezi izvode (PDF)</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Uvoz izvoda za kartice</DialogTitle>
          <DialogDescription>Izaberi sve PDF izvode iz banke za dan (Master, Visa, aplikacija, terminal) — odjednom.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <label
            className="flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-5 text-sm text-muted-foreground cursor-pointer hover:bg-muted/40"
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileUp className="h-5 w-5" />}
            <span>{busy ? "Čitam izvode…" : "Klikni ili prevuci PDF izvode ovde (može više odjednom)"}</span>
            <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={e => handleFiles(e.target.files)} />
          </label>

          {files.length > 0 && (
            <div className="rounded-lg border divide-y text-sm">
              {files.map(f => (
                <div key={f.fileName} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span className="truncate text-xs">{f.fileName}</span>
                  <span className="flex items-center gap-2 shrink-0 text-xs">
                    {f.brand && <Badge variant="outline">{f.brand}</Badge>}
                    {f.statementDate && <span className="text-muted-foreground">{fmtD(f.statementDate)}</span>}
                    <span>{f.txs.length} trans.</span>
                    {f.total && <span className="font-medium">{fmt(f.total.gross)}</span>}
                    {f.error || f.problems.length ? <AlertTriangle className="h-4 w-4 text-red-500" /> : <CheckCircle2 className="h-4 w-4 text-green-600" />}
                  </span>
                </div>
              ))}
            </div>
          )}

          {problems.length > 0 && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700 space-y-0.5">
              <p className="font-semibold">Proveri ove izvode ručno:</p>
              {problems.map((p, i) => <p key={i}>• {p}</p>)}
            </div>
          )}

          {plan.some(l => l.oldN > 0) && excelEnd && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>Kartice zaključno sa <strong>{fmtD(excelEnd)}</strong> su već unete iz Excel-a, pa su transakcije do tog dana preskočene (inače bi bile duplo).</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={includeOld} onCheckedChange={v => setIncludeOld(!!v)} />
                  Ipak uvezi i njih
                </label>
              </div>
            </div>
          )}

          {plan.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase">Prodajna mesta → vozač</p>
              {plan.map(l => {
                const g = l.fresh.reduce((s, t) => s + t.gross, 0);
                return (
                  <div key={l.code} className={`rounded-lg border p-2.5 ${l.fresh.length && !driverFor[l.code] ? "border-orange-300 bg-orange-50/50" : ""}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      {l.kind === "app" ? <Smartphone className="h-4 w-4 text-sky-600" /> : <CreditCard className="h-4 w-4 text-violet-600" />}
                      <span className="font-medium text-sm">{l.label}</span>
                      <Badge variant="outline" className="text-[10px]">{l.kind === "app" ? "aplikacija" : "terminal"}</Badge>
                      {[...l.brands].map(b => <Badge key={b} variant="secondary" className="text-[10px]">{b}</Badge>)}
                      <span className="ml-auto text-xs text-muted-foreground">
                        {l.fresh.length} nov{l.fresh.length === 1 ? "a" : "ih"} · <strong className="text-foreground">{fmt(g)}</strong>
                        {l.dupN > 0 && <span className="ml-1 text-gray-500">· {l.dupN} već uvezeno</span>}
                        {l.oldN > 0 && <span className="ml-1 text-amber-700">· {l.oldN} iz Excel-a</span>}
                      </span>
                    </div>
                    <div className="mt-2">
                      <DriverCombobox
                        value={driverFor[l.code] ?? ""}
                        onChange={v => setDriverFor(prev => ({ ...prev, [l.code]: v }))}
                        placeholder={l.kind === "terminal" ? "Kod kog vozača je ovaj terminal?" : "Izaberi vozača"}
                        options={driverOptions}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {plan.length > 0 && (
            <div className="rounded-lg bg-muted/40 p-3 grid grid-cols-3 gap-2 text-center text-sm">
              <div><p className="text-xs text-muted-foreground">Za uvoz ({toImport.length})</p><p className="font-semibold">{fmt(sum.g)}</p></div>
              <div><p className="text-xs text-muted-foreground">Provizija</p><p className="font-semibold text-red-500">−{fmt(sum.f)}</p></div>
              <div><p className="text-xs text-muted-foreground">Vozačima</p><p className="font-bold text-green-600">{fmt(sum.n)}</p></div>
            </div>
          )}
          {missingDriver.length > 0 && (
            <p className="text-xs text-orange-700">Bez vozača (neće biti uvezeno dok ga ne izabereš): {missingDriver.map(l => l.label).join(", ")}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Otkaži</Button>
          <Button disabled={saving || busy || toImport.length === 0} onClick={save}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Uvezi {toImport.length > 0 ? toImport.length : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
