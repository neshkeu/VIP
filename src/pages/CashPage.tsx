import { useDriverRoles } from "@/hooks/useDriverRoles";
import { useApp } from "@/context/AppContext";
import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useCash } from "@/hooks/useCash";
import { useObracun } from "@/hooks/useObracun";
import { useCalendar } from "@/hooks/useCalendar";
import { useMembership } from "@/hooks/useMembership";
import { useFuelPdv } from "@/hooks/useFuelPdv";
import { useObracuni } from "@/hooks/useObracuni";
import { ClanarinaKalendar } from "@/components/ClanarinaKalendar";
import { useDebts, applyDebtPayment, revertDebtPaymentForCashEntry, adjustDebtPaymentForCashEntry } from "@/hooks/useDebts";
import { useAssignments } from "@/hooks/useAssignments";
import { useVehicleDrivers } from "@/hooks/useVehicleDrivers";
import { isSharedVehicle, ownerOfDay, loadDayOwners, setDayOwner } from "@/lib/sharedVehicle";
import { useDeposits } from "@/hooks/useDeposits";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowDownLeft, ArrowUpRight, Plus, CheckCircle2, Clock, ChevronDown, ChevronUp, AlertCircle, Loader2, RotateCcw, Check, Wrench, PartyPopper, X, Sun, Eye, Printer, Share2, Download, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import html2canvas from "html2canvas";
import { motion, AnimatePresence } from "framer-motion";
import { StatCard } from "@/components/StatCard";
import { DriverCombobox } from "@/components/DriverCombobox";
import { fmtD, fmtRange, todayISO, localISO } from "@/lib/date";
import { TROSAK_KAT, PRIHOD_KAT } from "@/lib/cashCategories";
import type { DigitalVoucher } from "@/lib/vouchers";

const MONTHS_SR = ["Januar","Februar","Mart","April","Maj","Jun","Jul","Avgust","Septembar","Oktobar","Novembar","Decembar"];
const DAYS_SR   = ["Ned","Pon","Uto","Sri","Čet","Pet","Sub"];
function fmt(n: number) { return n.toLocaleString("sr-RS") + " RSD"; }
function fmtDate(d: string) {
  const dt = new Date(d + "T00:00:00");
  return `${DAYS_SR[dt.getDay()]}, ${fmtD(d)}`;
}
function isObracunDay(date: string) {
  const dow = new Date(date + "T00:00:00").getDay();
  return dow === 1 || dow === 3 || dow === 5;
}
function getDatesInRange(from: string, to: string): string[] {
  const dates: string[] = [];
  const start = new Date(from + "T00:00:00");
  const end   = new Date(to   + "T00:00:00");
  if (start > end) return [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate()+1))
    dates.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`);
  return dates;
}
function getDow(y:number,m:number,d:number){return new Date(y,m-1,d).getDay();}
function getDateStr(y:number,m:number,d:number){return `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;}
function getDaysInMonth(y:number,m:number){return new Date(y,m,0).getDate();}
// Broj sedmica u periodu (svaka pon kao start sedmice)
function countWeeks(from: string, to: string): number {
  const dates = getDatesInRange(from, to);
  return dates.filter(d => new Date(d+"T00:00:00").getDay() === 1).length;
}

// Izvor plaćanja svake obaveze (varijanta A): keš / yandex / kartica
type Izvor = "kes" | "yandex" | "kartica";
const IZVOR_META: Record<Izvor, { label: string; short: string }> = {
  kes:     { label: "💵 Keš",    short: "Keš" },
  yandex:  { label: "Yandex",    short: "Yandex" },
  kartica: { label: "Kartica",   short: "Kartica" },
};

const CASH_TYPE_LABELS: Record<string,string> = {
  renta:"Renta",clanarina:"Članarina",pos_naknada:"POS naknada",
  komunalni:"Komunalni",doprinosi:"Doprinosi",dugovanje:"Uplata dugovanja",
  likvidnost_in:"Likvidnost — ulaz",yandex:"Yandex isplata",
  kartica:"Kartica isplata",neoplanta:"Neoplanta isplata",vaučer:"Vaučer",vaučer_mb:"Vaučer (MB)",pdv_gorivo:"PDV gorivo",
  likvidnost_out:"Iz kase u banku / vlasniku",depozit:"Depozit vozača",kasa_depozit:"Depozit u kasi",
  vaučer_isplata:"Isplata vaučera",bankarska_naknada:"Bankarska naknada",zaokruzivanje:"Zaokruživanje",
  trosak:"Trošak firme",ostali_prihod:"Ostali prihod",aplikacija:"Aplikacija",uskladjivanje:"Usklađivanje (Excel)",pozajmica:"Pozajmica vozaču",
};
const CASH_TYPE_COLORS: Record<string,string> = {
  renta:"text-green-700",clanarina:"text-green-700",pos_naknada:"text-green-700",
  komunalni:"text-green-700",doprinosi:"text-green-700",dugovanje:"text-blue-700",
  likvidnost_in:"text-purple-700",yandex:"text-orange-700",kartica:"text-orange-700",neoplanta:"text-emerald-700",
  vaučer:"text-red-700",vaučer_mb:"text-red-700",pdv_gorivo:"text-red-700",likvidnost_out:"text-red-700",depozit:"text-blue-700",kasa_depozit:"text-purple-700",
  vaučer_isplata:"text-red-700",bankarska_naknada:"text-green-700",zaokruzivanje:"text-gray-500",
  trosak:"text-red-700",ostali_prihod:"text-green-700",aplikacija:"text-green-700",uskladjivanje:"text-gray-500",pozajmica:"text-blue-700",
};

// ─── MINI KALENDAR ───────────────────────────────────────────
function KalendarPregled({ driverId, cal, year, month }: { driverId: string; cal: any; year: number; month: number }) {
  const daysInMonth = getDaysInMonth(year, month);
  const days = Array.from({length: daysInMonth}, (_,i) => i+1);
  function isSundayFreeLocal(sundayDate: string): boolean {
    const sun = new Date(sundayDate + "T00:00:00");
    if (isNaN(sun.getTime())) return false;
    for (let i = 1; i <= 6; i++) {
      const d = new Date(sun); d.setDate(sun.getDate() - i);
      const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
      const entry = cal.entries?.find((e:any) => e.driver_id === driverId && e.date === ds);
      if (!entry || entry.status === "nije_radio") return false;
    }
    return true;
  }
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {["Ned","Pon","Uto","Sri","Čet","Pet","Sub"].map(d => (
          <div key={d} className="text-xs text-muted-foreground font-medium py-0.5">{d}</div>
        ))}
        {Array.from({length: getDow(year, month, 1)}, (_,i) => <div key={`e${i}`}/>)}
        {days.map(day => {
          const dow = getDow(year, month, day);
          const dateStr = getDateStr(year, month, day);
          const status = cal.getStatus(driverId, dateStr);
          const isSun = dow === 0;
          const sunFree = isSun ? isSundayFreeLocal(dateStr) : false;
          return (
            <div key={day} className={`rounded text-xs py-1 font-medium ${
              isSun && sunFree  ? "bg-green-100 text-green-700" :
              isSun && !sunFree ? "bg-amber-50 text-amber-500" :
              status === "izmireno"   ? "bg-green-100 text-green-700" :
              status === "neizmireno" ? "bg-red-100 text-red-600" :
              status === "nije_radio" ? "bg-gray-100 text-gray-400" :
              "text-gray-300"
            }`}>{day}</div>
          );
        })}
      </div>
      <div className="flex gap-2 text-xs flex-wrap">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-green-100 inline-block"/>Izmireno</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-red-100 inline-block"/>Neizmireno</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-amber-50 border border-amber-200 inline-block"/>Ned. naplaćuje</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-gray-100 inline-block"/>Nije radio</span>
      </div>
    </div>
  );
}

// ─── VAUČER REDOVI (više apoena) ──────────────────────────────
function VaucerLinesEditor({ lines, setLines, defaultAmt }: {
  lines: { count: string; amt: string }[];
  setLines: (l: { count: string; amt: string }[]) => void;
  defaultAmt: string;
}) {
  const update = (i: number, key: "count" | "amt", val: string) =>
    setLines(lines.map((l, idx) => idx === i ? { ...l, [key]: val } : l));
  const add = () => setLines([...lines, { count: "", amt: defaultAmt }]);
  const remove = (i: number) => setLines(lines.length > 1 ? lines.filter((_, idx) => idx !== i) : lines);
  const total = lines.reduce((s, l) => s + (Number(l.count) || 0) * (Number(l.amt) || 0), 0);
  return (
    <div className="space-y-2">
      {lines.map((l, i) => (
        <div key={i} className="flex items-end gap-1.5">
          <div className="grid gap-1 flex-1">
            {i === 0 && <Label className="text-[10px] text-muted-foreground">Broj</Label>}
            <Input type="number" className="h-8 text-sm" placeholder="0" value={l.count} onChange={e => update(i, "count", e.target.value)} />
          </div>
          <span className="pb-2 text-muted-foreground text-sm">×</span>
          <div className="grid gap-1 flex-1">
            {i === 0 && <Label className="text-[10px] text-muted-foreground">Iznos</Label>}
            <Input type="number" className="h-8 text-sm" placeholder={defaultAmt} value={l.amt} onChange={e => update(i, "amt", e.target.value)} />
          </div>
          <div className="pb-2 w-20 text-right text-xs font-medium">{fmt((Number(l.count) || 0) * (Number(l.amt) || 0))}</div>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => remove(i)} disabled={lines.length <= 1}><X className="h-4 w-4" /></Button>
        </div>
      ))}
      <div className="flex items-center justify-between pt-0.5">
        <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={add}><Plus className="h-3.5 w-3.5 mr-1" />Dodaj apoen</Button>
        <span className="text-xs font-semibold">Ukupno: {fmt(total)}</span>
      </div>
    </div>
  );
}

// ─── RASPODELA IZVORA PO OBAVEZAMA ────────────────────────────
function SourceObligAllocator({ label, dotColor, borderColor, bgColor, avail, obligItems, alloc, setAlloc, cash, setCash, total, stay, note }: {
  label: string; dotColor: string; borderColor: string; bgColor: string;
  avail: number;
  obligItems: { key: string; label: string; amt: number }[];
  alloc: { oblig: string; amt: string }[];
  setAlloc: (l: { oblig: string; amt: string }[]) => void;
  cash: string; setCash: (v: string) => void;
  total: number; stay: number; note?: React.ReactNode;
}) {
  const used = new Set(alloc.map(l => l.oblig).filter(Boolean));
  const addLine = () => {
    const next = obligItems.find(o => !used.has(o.key));
    setAlloc([...alloc, { oblig: next?.key ?? "", amt: "" }]);
  };
  const upd = (i: number, k: "oblig" | "amt", v: string) => setAlloc(alloc.map((l, idx) => idx === i ? { ...l, [k]: v } : l));
  const rm = (i: number) => setAlloc(alloc.filter((_, idx) => idx !== i));
  return (
    <div className={`rounded-lg border ${borderColor} ${bgColor} p-2.5 space-y-1.5`}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${dotColor}`} />{label}</span>
        <span className="text-xs text-muted-foreground">dostupno <strong className="text-foreground">{fmt(avail)}</strong>{note}</span>
      </div>
      <Label className="text-[10px] text-red-700 font-semibold">Za obaveze</Label>
      {alloc.length === 0 && <p className="text-[11px] text-muted-foreground">Klikni „Dodaj obavezu" da raspodeliš (renta, članarina, kazna…)</p>}
      {alloc.map((l, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <Select value={l.oblig} onValueChange={v => upd(i, "oblig", v)}>
            <SelectTrigger className="h-8 text-xs flex-1"><SelectValue placeholder="obaveza" /></SelectTrigger>
            <SelectContent>
              {obligItems.map(o => <SelectItem key={o.key} value={o.key} className="text-xs">{o.label} ({fmt(o.amt)})</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="number" className="h-8 w-24 text-sm text-right" placeholder="0" value={l.amt} onChange={e => upd(i, "amt", e.target.value)} />
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => rm(i)}><X className="h-4 w-4" /></Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={addLine} disabled={obligItems.length === 0}><Plus className="h-3.5 w-3.5 mr-1" />Dodaj obavezu</Button>
      <div className="grid gap-1 pt-1">
        <Label className="text-[10px] text-emerald-700 font-semibold">U keš vozaču</Label>
        <Input type="number" className="h-8 text-sm text-right" placeholder="0" value={cash} onChange={e => setCash(e.target.value)} />
      </div>
      {total > 0 && <div className="text-[11px] text-muted-foreground">Uzeto ukupno: <strong className="text-foreground">{fmt(total)}</strong></div>}
      <p className="text-xs text-blue-600">Ostaje na saldu: <strong>{fmt(Math.max(stay, 0))}</strong></p>
    </div>
  );
}

// ─── CHECKBOX RED ─────────────────────────────────────────────
function CheckRow({ label, sublabel, amount, enabled, onToggle, children }: {
  label: string; sublabel?: string; amount?: number;
  enabled: boolean; onToggle: () => void; children?: React.ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-3 space-y-2 transition-colors ${enabled ? "border-green-300 bg-green-50/30" : "border-gray-200"}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 cursor-pointer" onClick={onToggle}>
          <div className={`h-5 w-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${enabled ? "bg-green-500 border-green-500" : "border-gray-300"}`}>
            {enabled && <Check className="h-3 w-3 text-white"/>}
          </div>
          <div>
            <span className="text-sm font-medium">{label}</span>
            {sublabel && <p className="text-xs text-muted-foreground">{sublabel}</p>}
          </div>
        </div>
        {enabled && amount !== undefined && <span className="text-sm font-bold text-green-600">{fmt(amount)}</span>}
      </div>
      {enabled && children}
    </div>
  );
}

// ─── IZBOR IZVORA (keš / yandex / kartica) za jednu obavezu ────
function SrcToggle({ value, onChange }: { value: Izvor; onChange: (v: Izvor) => void }) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-xs text-muted-foreground mr-1">Plaća iz:</span>
      {(Object.keys(IZVOR_META) as Izvor[]).map(k => (
        <button type="button" key={k} onClick={() => onChange(k)}
          className={`px-2 py-0.5 rounded text-xs border transition-colors ${
            value === k ? "bg-primary text-primary-foreground border-primary font-medium"
                        : "bg-background border-gray-300 text-muted-foreground hover:bg-muted"}`}>
          {IZVOR_META[k].short}
        </button>
      ))}
    </div>
  );
}

// ─── OBRACUN VOZACA DIALOG ────────────────────────────────────
function ObracunVozacDialog({ onAdd, currentUser, obracunDate }: {
  onAdd: (e: any) => Promise<any>; currentUser: string; obracunDate: string;
}) {
  const { drivers, vehicles } = useApp();
  const { isOperativni, operativeVehicleId } = useDriverRoles();
  const { yandexReports, cardReports, neoplantaRides, updateYandex, updateCard, updateNeoplanta } = useApp();
  // "Danas" u obračunu = izabrani obračunski dan (može i unazad, npr. 16.11. kad se unosi naknadno)
  const today = obracunDate || todayISO();
  const curMonthStr = today.slice(0,7);

  const [open, setOpen]         = useState(false);
  const [driverId, setDriverId] = useState("none");
  const [saving, setSaving]     = useState(false);
  const [calYear, setCalYear]   = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth()+1);
  // Kalendar u obračunu prati mesec obračunskog dana (naknadni unos → taj mesec)
  useEffect(() => {
    if (!obracunDate) return;
    setCalYear(Number(obracunDate.slice(0,4))); setCalMonth(Number(obracunDate.slice(5,7)));
  }, [obracunDate]);

  // RENTA
  const [rentaEnabled, setRentaEnabled] = useState(false);
  const [rentaFrom, setRentaFrom]       = useState(today);
  const [rentaTo, setRentaTo]           = useState(today);

  // ČLANARINA
  const [clanEnabled, setClanEnabled]   = useState(false);
  const [clanFrom, setClanFrom]         = useState(today);
  const [clanTo, setClanTo]             = useState(today);
  const [clanAmt, setClanAmt]           = useState("");

  // POS
  const [posEnabled, setPosEnabled]     = useState(false);
  const [posAmt, setPosAmt]             = useState("");
  // Aplikacija (naknada za aplikaciju) i CNG (gorivo uzeto na firmu — vozač donese slip i vrati novac)
  const [appEnabled, setAppEnabled]     = useState(false);
  const [appAmt, setAppAmt]             = useState("");
  const [cngEnabled, setCngEnabled]     = useState(false);
  const [cngAmt, setCngAmt]             = useState("");

  // PDV GORIVA
  const [pdvEnabled, setPdvEnabled]     = useState(false);
  const [pdvAmt, setPdvAmt]             = useState("");

  // DUGOVANJA (izbor + delimični iznos)
  const [selectedDebts, setSelectedDebts] = useState<Set<string>>(new Set());
  const [debtAmounts, setDebtAmounts]     = useState<Record<string,string>>({});

  // YANDEX + KARTICE — parcijalni iznosi
  const [selectedYandex, setSelectedYandex] = useState<Set<string>>(new Set());
  const [yandexAmounts, setYandexAmounts]   = useState<Record<string,string>>({});
  const [selectedCards, setSelectedCards]   = useState<Set<string>>(new Set());
  const [cardAmounts, setCardAmounts]       = useState<Record<string,string>>({});
  // VAUČERI - dva tipa: naši i MB. Svaki može imati više apoena (redova).
  type VLine = { count: string; amt: string };
  const [vaucerEnabled, setVaucerEnabled]       = useState(false);
  const [vaucerLines, setVaucerLines]           = useState<VLine[]>([{ count: "", amt: "400" }]);
  const [vaucerMbEnabled, setVaucerMbEnabled]   = useState(false);
  const [vaucerMbLines, setVaucerMbLines]       = useState<VLine[]>([{ count: "", amt: "200" }]);
  // DIGITALNI VAUČERI (QR) — vozač ih je skenirao u svojoj aplikaciji; čekaju isplatu
  const [digVouchers, setDigVouchers]           = useState<DigitalVoucher[]>([]);
  const [digSel, setDigSel]                     = useState<Set<string>>(new Set());

  // DEPOZIT — prebaci deo isplate na račun vozača
  const [depositEnabled, setDepositEnabled]     = useState(false);
  const [depositAmt, setDepositAmt]             = useState("");

  // KEŠ UPLATA — vozač donosi gotovinu za rentu/članarinu (ne dira Yandex)
  const [keshEnabled, setKeshEnabled]           = useState(false);
  const [keshAmt, setKeshAmt]                   = useState("");

  // Ručni izbor broja dana/sedmica za popunjavanje
  const [rentaDaysPick, setRentaDaysPick]       = useState("");
  const [clanWeeksPick, setClanWeeksPick]       = useState("");

  // RASPODELA PO IZVORIMA — koliko uzimam iz svakog (slobodna kombinacija)
  // Po izvoru: raspodela na konkretne obaveze (renta/članarina/kazna) + deo u keš vozaču
  type AllocLine = { oblig: string; amt: string };
  const [yanAlloc, setYanAlloc] = useState<AllocLine[]>([]);
  const [yanCash,  setYanCash]  = useState("");
  const [karAlloc, setKarAlloc] = useState<AllocLine[]>([]);
  const [karCash,  setKarCash]  = useState("");
  const [neoAlloc, setNeoAlloc] = useState<AllocLine[]>([]);
  const [neoCash,  setNeoCash]  = useState("");

  const driver = drivers.find(d => d.id === driverId);
  const cal    = useCalendar(calYear, calMonth);
  const membership = useMembership(driverId);
  const fuelPdv = useFuelPdv(driverId, curMonthStr);
  const { debts, refetch: refetchDebts } = useDebts();
  const { getByDriver: getDriverAssignments } = useAssignments();
  const { links: vdLinks } = useVehicleDrivers();
  const { saveObracun } = useObracuni();
  const { balanceFor, addTransaction: addDeposit } = useDeposits();

  // Posljednji izmireni dan
  const [lastPaidDate, setLastPaidDate] = useState<string|null>(null);
  const [lastClanDate, setLastClanDate] = useState<string|null>(null);
  useEffect(() => {
    if (driverId === "none") { setLastPaidDate(null); setLastClanDate(null); return; }
    supabase.from("calendar_entries").select("date").eq("driver_id", driverId).eq("status","izmireno")
      .order("date", { ascending: false }).limit(1)
      .then(({ data }) => {
        const last = data?.[0]?.date ?? null;
        setLastPaidDate(last);
        // Auto-postavi "Od" na dan posle poslednje plaćene rente
        if (last) {
          const nxt = new Date(last + "T00:00:00");
          nxt.setDate(nxt.getDate() + 1);
          const iso = `${nxt.getFullYear()}-${String(nxt.getMonth()+1).padStart(2,"0")}-${String(nxt.getDate()).padStart(2,"0")}`;
          setRentaFrom(iso);
          setRentaTo(iso);
        }
      });
    supabase.from("membership_entries").select("date_to").eq("driver_id", driverId)
      .order("date_to", { ascending: false }).limit(1)
      .then(({ data }) => setLastClanDate(data?.[0]?.date_to ?? null));
  }, [driverId]);

  // Digitalni vaučeri koje je vozač skenirao, a još nisu isplaćeni (svi štiklirani)
  useEffect(() => {
    setDigVouchers([]); setDigSel(new Set());
    if (driverId === "none" || !driverId) return;
    supabase.from("digital_vouchers").select("*").eq("redeemed_by", driverId).eq("status", "redeemed")
      .order("redeemed_at", { ascending: true })
      .then(({ data }) => {
        const list = (data ?? []) as DigitalVoucher[];
        setDigVouchers(list); setDigSel(new Set(list.map(v => v.id)));
      });
  }, [driverId]);

  // Auto-popuni POS i clan iznos
  useEffect(() => {
    if (!driver) return;
    if (!posAmt) setPosAmt(String(driver.pos_monthly_fee));
    const amt = driver.driver_type === "renta" ? driver.weekly_membership : driver.weekly_membership_own;
    if (!clanAmt) setClanAmt(String(amt));
  }, [driver]);

  // Izračuni prihoda (bez rente i clanarine jer ih automatski popunjavamo)
  const posTotal   = posEnabled ? (Number(posAmt) || 0) : 0;
  const appTotal   = appEnabled ? (Number(appAmt) || 0) : 0;
  const cngTotal   = cngEnabled ? (Number(cngAmt) || 0) : 0;
  const extraTotal = appTotal + cngTotal;
  const pdvMax     = Math.min(Number(pdvAmt) || 0, fuelPdv.remaining);
  const pdvTotal   = pdvEnabled ? pdvMax : 0;
  const openDebts  = debts.filter(d => d.driver_id === driverId && d.status !== "closed");
  const totalOpenDebt = openDebts.reduce((s,d) => s + (d.amount - d.paid_amount), 0);
  const selectedDebtsList = openDebts.filter(d => selectedDebts.has(d.id));
  const debtTotal  = selectedDebtsList.reduce((s,d) => {
    const remaining = d.amount - d.paid_amount;
    const custom = Number(debtAmounts[d.id]);
    return s + (custom > 0 && custom <= remaining ? custom : remaining);
  }, 0);
  // Preostali (neisplaćeni) iznos izvoda — uzima u obzir "sačuvaj na saldo" iz ranijeg obračuna
  const yRemain = (r: typeof yandexReports[number]) => r.net_amount - (r.paid_amount || 0);
  const cRemain = (r: typeof cardReports[number]) => r.net_amount - (r.paid_amount || 0);
  // AUTO: svi neisplaćeni izvodi za vozača ulaze u pool (bez ručnog izbora)
  const driverYandex = yandexReports.filter(r => r.driver_id === driverId && !r.paid_out);
  const yandexSelected = driverYandex;
  const yandexNet  = yandexSelected.reduce((s,r) => s + yRemain(r), 0);
  const driverCards = cardReports.filter(r => r.driver_id === driverId && !r.paid_out);
  const cardSelected = driverCards;
  const cardNet    = cardSelected.reduce((s,r) => s + cRemain(r), 0);
  const nRemain = (r: typeof neoplantaRides[number]) => r.amount - (r.paid_amount || 0);
  const driverNeoplanta = neoplantaRides.filter(r => r.driver_id === driverId && !r.paid_out);
  const neoplantaSelected = driverNeoplanta;
  const neoplantaNet = neoplantaSelected.reduce((s,r) => s + nRemain(r), 0);
  const vLineSum = (lines: VLine[]) => lines.reduce((s, l) => s + (Number(l.count) || 0) * (Number(l.amt) || 0), 0);
  const vLineDesc = (lines: VLine[]) => lines.filter(l => Number(l.count) > 0 && Number(l.amt) > 0).map(l => `${l.count}×${fmt(Number(l.amt))}`).join(" + ");
  const vaucerTotal   = vaucerEnabled   ? vLineSum(vaucerLines)   : 0;
  const vaucerMbTotal = vaucerMbEnabled ? vLineSum(vaucerMbLines) : 0;
  const digSelected   = digVouchers.filter(v => digSel.has(v.id));
  const digTotal      = digSelected.reduce((s, v) => s + Number(v.amount), 0);
  const keshTotal     = Number(keshAmt) || 0;

  const totalPrihodi = yandexNet + cardNet + neoplantaNet + pdvTotal + vaucerTotal + digTotal + vaucerMbTotal + keshTotal;
  const weeklyAmt = driver ? (driver.driver_type === "renta" ? driver.weekly_membership : driver.weekly_membership_own) : 0;
  // Napomena: automatsko postavljanje perioda rente/članarine je uklonjeno —
  // sada korisnik dobija PREDLOG ("možeš još N dana") i sam bira (vidi fillRentaDays).

  // Izračuni za rente i clanarine (ručno ili auto)
  // NEDELJA: za RENTA vozače besplatna (osim "radi"); za VLASTITO VOZILO se plaća kao normalan dan.
  const rentaDates  = driver && rentaEnabled && rentaFrom && rentaTo ? getDatesInRange(rentaFrom, rentaTo) : [];
  const ownVehicle  = (driver?.pays_sunday ?? false) || driver?.driver_type === "vlastito_vozilo";
  // Posebna cena nedelje (npr. 4600 radnim danom, 1000 nedeljom) — tada se nedelja uvek naplaćuje po toj ceni
  const sundayRate  = ownVehicle ? 0 : (driver?.sunday_rate ?? 0);
  // Cena rente po danu. Renta "živi" na vozaču (popust se menja na vozaču).
  //  - ZATVOREN period (stari auto) → istorijska cena (snapshot na dodeli)
  //  - TEKUĆI/otvoreni period → trenutna cena vozača (važi i popust)
  // Vozilo služi samo kao default koji se prepiše na vozača pri dodeli.
  const driverAssignments = driverId ? getDriverAssignments(driverId) : [];
  // Vozilo na kom vozač trenutno radi: prvo OPERATIVNA veza, pa bilo koja veza, pa staro polje.
  const driverVehId =
    vdLinks.find(l => l.driver_id === driverId && l.role === "operativni")?.vehicle_id
    ?? vdLinks.find(l => l.driver_id === driverId)?.vehicle_id
    ?? driver?.vehicle_id;
  const driverVehRate = vehicles.find(v => v.id === driverVehId)?.daily_rate ?? 0;
  // DELJENO VOZILO (npr. 1371): vozači se smenjuju po danima. Dan pripada jednom vozaču —
  // po planu (Komunalni broj → Vozi: Pon/Uto…) ili ručno prebačen ovde u obračunu.
  // Tuđi dan se ne naplaćuje ovom vozaču → renta nikad dvaput.
  const shared = isSharedVehicle(vdLinks, driverVehId);
  const [dayOwners, setDayOwners] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!shared || !driverVehId) { setDayOwners({}); return; }
    loadDayOwners(driverVehId).then(setDayOwners).catch(() => setDayOwners({}));
  }, [shared, driverVehId]);
  const dayOwner = (d: string): string | null => (shared && driverVehId ? ownerOfDay(vdLinks, driverVehId, d, dayOwners) : null);
  const notMine = (d: string) => { const o = dayOwner(d); return !!o && o !== driverId; };
  const sharedPartners = shared && driverVehId
    ? vdLinks.filter(l => l.vehicle_id === driverVehId && l.role === "operativni" && l.driver_id !== driverId)
        .map(l => drivers.find(x => x.id === l.driver_id)).filter(Boolean) as typeof drivers
    : [];
  const driverName = (id: string | null) => drivers.find(x => x.id === id)?.full_name ?? "drugi vozač";
  // Na deljenom vozilu renta kreće od početka tekućeg perioda na tom vozilu
  // (stari "plaćeno do" sa prethodnog vozila ne povlači dane od pre dolaska).
  const sharedStart = shared && driverVehId
    ? driverAssignments.find(a => a.vehicle_id === driverVehId && !a.date_to)?.date_from ?? null : null;
  useEffect(() => {
    if (!sharedStart || (lastPaidDate && lastPaidDate >= sharedStart)) return;
    setRentaFrom(sharedStart); setRentaTo(sharedStart);
  }, [sharedStart, lastPaidDate]);
  const moveDay = async (date: string, toDriver: string) => {
    if (!driverVehId) return;
    try {
      await setDayOwner(driverVehId, date, toDriver, currentUser);
      setDayOwners(prev => ({ ...prev, [date]: toDriver }));
    } catch (e: any) { toast.error("Greška: " + (e?.message ?? e)); }
  };
  // Efektivna dnevna renta vozača: njegova cena (popust) ako je upisana, inače sa vozila
  const effRate = (driver?.daily_rate ?? 0) || driverVehRate;
  const rateForDay = (dateStr: string): number => {
    if (sundayRate > 0 && new Date(dateStr+"T00:00:00").getDay() === 0) return sundayRate;
    const a = driverAssignments.find(x => x.date_from <= dateStr && (!x.date_to || dateStr < x.date_to));
    if (a && a.date_to && (a.daily_rate ?? 0) > 0) return a.daily_rate;   // zatvoren period → snapshot
    // Tekući/otvoreni period: vozačeva cena (popust) ako postoji, inače renta sa vozila
    return (driver?.daily_rate ?? 0) || driverVehRate || (a?.daily_rate ?? 0);
  };
  const dayWeight = (d: string): number => {
    const dow = new Date(d+"T00:00:00").getDay();
    if (shared) {
      // Deljeno vozilo: tuđi dan = 0; svoj dan (i nedelja) se plaća kao radni dan
      if (notMine(d)) return 0;
      const off = cal.getOffStatus(driverId, d);
      return off === "pola" ? 0.5 : off ? 0 : 1;
    }
    if (dow === 0 && !ownVehicle && sundayRate > 0) {
      const off = cal.getOffStatus(driverId, d);
      return off === "pola" ? 0.5 : off ? 0 : 1;
    }
    if (dow === 0 && !ownVehicle) {
      const sun = cal.getSundayStatus(driverId, d);
      return sun === "radi" ? 1 : 0;
    }
    const off = cal.getOffStatus(driverId, d);
    if (off === "pola") return 0.5;
    if (off) return 0; // nije_radio, servis, praznik
    return 1;
  };
  const workDays   = rentaDates.reduce((sum, d) => sum + dayWeight(d), 0);
  const rentaTotal = driver ? Math.round(rentaDates.reduce((sum, d) => sum + dayWeight(d) * rateForDay(d), 0)) : 0;
  // Da li period prelazi preko promene vozila (različite cene u opsegu)?
  const rentaRates = rentaDates.filter(d => dayWeight(d) > 0).map(rateForDay);
  const rentaMultiRate = new Set(rentaRates).size > 1;
  const clanWeeks   = clanEnabled && clanFrom && clanTo ? countWeeks(clanFrom, clanTo) : 0;
  const clanTotal   = clanEnabled ? Math.round(clanWeeks * (Number(clanAmt) || 0)) : 0;

  // Bonus nedjelja se ukida — nedelja je sada normalan dan koji korisnik ručno markira "nije_radio" ako je vozač ne plaća.
  const bonusSunday: string | null = null;

  // SALDO
  const totalDuguje  = rentaTotal + clanTotal + posTotal + extraTotal + debtTotal;
  const saldo        = totalPrihodi - totalDuguje;

  // ─── RASPODELA PO IZVORIMA (slobodna kombinacija) ─────────────
  // 3% odbitak (negativni yandex izvod) je obaveza koja "jede" yandex
  const yandexOdbiciList  = yandexSelected.filter(r => r.notes?.startsWith("3% odbitak"));
  const yandexRedovniList = yandexSelected.filter(r => !r.notes?.startsWith("3% odbitak"));
  const yandexRedovniSum  = yandexRedovniList.reduce((s, r) => s + yRemain(r), 0);
  const yandexOdbiciSum   = yandexOdbiciList.reduce((s, r) => s + Math.abs(r.net_amount), 0);

  // OBAVEZE — šta vozač duguje (renta + članarina + POS + dug)
  const obligTotal = rentaTotal + clanTotal + posTotal + extraTotal + debtTotal;

  // Lista pojedinačnih obaveza (za raspodelu po izvoru: "dodaj obavezu")
  const obligItems = [
    ...(rentaEnabled && rentaTotal > 0 ? [{ key: "renta", label: "Renta", amt: rentaTotal }] : []),
    ...(clanEnabled && clanTotal > 0 ? [{ key: "clanarina", label: "Članarina", amt: clanTotal }] : []),
    ...(posEnabled && posTotal > 0 ? [{ key: "pos", label: "POS naknada", amt: posTotal }] : []),
    ...(appEnabled && appTotal > 0 ? [{ key: "app", label: "Aplikacija", amt: appTotal }] : []),
    ...(cngEnabled && cngTotal > 0 ? [{ key: "cng", label: "CNG gorivo", amt: cngTotal }] : []),
    ...selectedDebtsList.map(d => {
      const remaining = d.amount - d.paid_amount;
      const custom = Number(debtAmounts[d.id]);
      const willPay = custom > 0 && custom <= remaining ? custom : remaining;
      return { key: `debt:${d.id}`, label: `Dug: ${d.description || d.type}`, amt: willPay };
    }),
  ];
  const obligLabel = (key: string) => obligItems.find(o => o.key === key)?.label ?? key;
  const allocDesc = (lines: AllocLine[], cash: string) => {
    const parts = lines.filter(l => l.oblig && Number(l.amt) > 0).map(l => `${obligLabel(l.oblig)} ${fmt(Number(l.amt))}`);
    const c = Number(cash) || 0;
    if (c > 0) parts.push(`u keš ${fmt(c)}`);
    return parts.join(", ");
  };

  // DOSTUPNO po izvoru
  const kesTake  = Number(keshAmt) || 0;                              // koliko keša vozač doneo
  const yanAvail = Math.max(0, yandexRedovniSum - yandexOdbiciSum);   // yandex umanjen za 3% odbitak
  const karAvail = cardNet;
  const neoAvail = neoplantaNet;
  // Raspodela po izvoru: cover = zbir alokacija na obaveze, cash = u keš; total ≤ avail
  const allocSum = (lines: AllocLine[]) => lines.reduce((s, l) => s + (Number(l.amt) || 0), 0);
  const clampSource = (lines: AllocLine[], cash: string, avail: number) => {
    const c = Math.max(0, Math.min(allocSum(lines), avail));
    const k = Math.max(0, Math.min(Number(cash) || 0, avail - c));
    return { cover: c, cash: k, total: c + k };
  };
  const yanS = clampSource(yanAlloc, yanCash, yanAvail);
  const karS = clampSource(karAlloc, karCash, karAvail);
  const neoS = clampSource(neoAlloc, neoCash, neoAvail);
  const yanTakeNum = yanS.total;
  const karTakeNum = karS.total;
  const neoTakeNum = neoS.total;

  // Vaučeri i PDV goriva su prihod vozača — kao yandex/kartica automatski pokrivaju obaveze,
  // a ako ostane surplus → ide u isplatu u keš.
  const takenTotal = kesTake + yanTakeNum + karTakeNum + neoTakeNum + vaucerTotal + digTotal + vaucerMbTotal + pdvTotal;
  const roundTo10  = (n: number) => Math.round(n / 10) * 10;
  const yanStay    = yanAvail - yanTakeNum;               // ostaje na yandex saldu
  const karStay    = karAvail - karTakeNum;               // ostaje na kartica saldu
  const neoStay    = neoAvail - neoTakeNum;               // ostaje na neoplanta saldu

  // POKRIĆE PO OBAVEZI = ručna raspodela (yandex/kartica/neoplanta "dodaj obavezu")
  // + automatsko dopunjavanje iz keša/vaučera/PDV (prioritet renta → članarina → POS → dugovi).
  const coveredByOblig: Record<string, number> = {};
  const addManual = (lines: AllocLine[]) => {
    for (const l of lines) {
      const amt = Number(l.amt) || 0;
      if (!l.oblig || amt <= 0) continue;
      coveredByOblig[l.oblig] = (coveredByOblig[l.oblig] ?? 0) + amt;
    }
  };
  addManual(yanAlloc); addManual(karAlloc); addManual(neoAlloc);
  // Auto-dopuna iz keša + vaučera + PDV (novac koji nije ručno raspodeljen)
  let autoBudget = kesTake + vaucerTotal + digTotal + vaucerMbTotal + pdvTotal;
  for (const item of obligItems) {
    const already = Math.min(coveredByOblig[item.key] ?? 0, item.amt);
    coveredByOblig[item.key] = already;
    const need = Math.max(0, item.amt - already);
    const add = Math.min(autoBudget, need);
    coveredByOblig[item.key] = already + add;
    autoBudget -= add;
  }
  // Clamp: nijedna obaveza ne može biti pokrivena preko svog iznosa
  for (const item of obligItems) coveredByOblig[item.key] = Math.min(coveredByOblig[item.key] ?? 0, item.amt);

  const coverAlloc = {
    renta: coveredByOblig["renta"] ?? 0,
    clan:  coveredByOblig["clanarina"] ?? 0,
    pos:   coveredByOblig["pos"] ?? 0,
    app:   coveredByOblig["app"] ?? 0,
    cng:   coveredByOblig["cng"] ?? 0,
    debts: Object.fromEntries(selectedDebtsList.map(d => [d.id, coveredByOblig[`debt:${d.id}`] ?? 0])) as Record<string, number>,
  };
  const totalCovered = obligItems.reduce((s, o) => s + (coveredByOblig[o.key] ?? 0), 0);

  // Keš vozaču i manjak su NEZAVISNI (ručna raspodela može dati keš a ostaviti obavezu u dug)
  const cashToDriver  = Math.max(0, takenTotal - totalCovered);
  const surplus       = takenTotal - obligTotal;          // za boju/progres
  const surplusRounded = roundTo10(cashToDriver);
  const roundAdjust   = surplusRounded - cashToDriver;    // +: firma daje više; −: firma zadržava
  const isplataVozacu = surplusRounded;
  const manjak        = Math.max(0, obligTotal - totalCovered);

  const cashRatio = takenTotal > 0 ? Math.max(0, cashToDriver) / takenTotal : 0;
  // Vaučeri/PDV (i keš donet) pokrivaju obaveze KOJE NISU već pokrivene novčanim izvorima
  // (Yandex/kartica/neoplanta — ručno raspoređeni). Ono što od njih NIJE trebalo za obaveze
  // ide vozaču u keš. Npr. ako Yandex pokrije sve obaveze → vaučeri i PDV idu u keš.
  const autoPoolTotal    = kesTake + vaucerTotal + digTotal + vaucerMbTotal + pdvTotal;
  const autoPoolLeftover = Math.max(0, autoBudget);                 // deo koji NIJE trebao za obaveze → keš
  const poolCashRatio    = autoPoolTotal > 0 ? autoPoolLeftover / autoPoolTotal : 0;
  const splitLabel = (amt: number): string => {
    if (amt <= 0) return "";
    if (poolCashRatio >= 0.999) return `u keš vozaču`;   // obaveze već pokrivene → ide vozaču
    if (poolCashRatio <= 0.001) return `na obaveze`;      // sve trebalo za obaveze
    const cash  = Math.round(amt * poolCashRatio);
    const oblig = amt - cash;
    return `${fmt(oblig)} na obaveze, ${fmt(cash)} u keš`;
  };

  // PREDLOG za rentu — koliko dana pokriva raspoloživi novac (bez rente)
  const availableForRenta = totalPrihodi - clanTotal - posTotal - extraTotal - debtTotal;
  const maxRentaDays = driver && effRate > 0 ? Math.max(0, Math.floor(availableForRenta / effRate)) : 0;

  // Popuni N dana rente. Sidro:
  //  - Ako je korisnik izabrao "Od" (rentaFrom nije danas), koristi to.
  //  - Inače kreni od dana posle poslednje plaćene rente.
  //  - Inače od danas.
  // Nedelja je otključana i računa se kao svaki drugi dan.
  const fillRentaDays = (n: number) => {
    if (!driver || n <= 0) return;
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    let start: Date;
    if (rentaFrom && rentaFrom !== today) {
      start = new Date(rentaFrom + "T00:00:00");
    } else if (sharedStart && (!lastPaidDate || lastPaidDate < sharedStart)) {
      start = new Date(sharedStart + "T00:00:00");
    } else if (lastPaidDate) {
      start = new Date(lastPaidDate + "T00:00:00");
      start.setDate(start.getDate() + 1);
    } else {
      start = new Date();
    }
    const end = new Date(start);
    if (shared) {
      // N SVOJIH dana — preskoči dane drugog vozača
      let cnt = notMine(iso(start)) ? 0 : 1;
      let guard = 0;
      while (cnt < n && guard++ < 400) { end.setDate(end.getDate() + 1); if (!notMine(iso(end))) cnt++; }
    } else end.setDate(start.getDate() + n - 1);
    setRentaFrom(iso(start));
    setRentaTo(iso(end));
    setRentaEnabled(true);
  };

  // PREDLOG za članarinu — koliko sedmica pokriva ostatak novca (posle rente)
  const availableForClan = totalPrihodi - rentaTotal - posTotal - extraTotal - debtTotal;
  const maxClanWeeks = weeklyAmt > 0 ? Math.max(0, Math.floor(availableForClan / weeklyAmt)) : 0;

  // Popuni N sedmica članarine počev od naredne sedmice posle poslednje
  const fillClanWeeks = (n: number) => {
    if (!driver || n <= 0) return;
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    // Sidro: ako je korisnik izabrao datum "Od" (clanFrom) i nije današnji, koristi njega;
    // inače kreni od naredne sedmice posle poslednje plaćene, inače od danas.
    const userAnchored = clanFrom && clanFrom !== today;
    let start: Date;
    if (userAnchored) {
      start = new Date(clanFrom + "T00:00:00");
    } else {
      start = lastClanDate ? new Date(lastClanDate + "T00:00:00") : new Date();
      if (lastClanDate) start.setDate(start.getDate() + 1);
    }
    // Ako je start negde usred nedelje, pomeri se na ponedeljak TE nedelje (backward)
    while (start.getDay() !== 1) start.setDate(start.getDate() - 1);
    const end = new Date(start);
    end.setDate(start.getDate() + (n * 7) - 1);
    setClanFrom(iso(start));
    setClanTo(iso(end));
    setClanEnabled(true);
  };

  // Koliko dana rente/sedmica clanarine pokriva pozitivni saldo
  const saldioDana    = driver && saldo > 0 && effRate > 0 ? Math.floor(saldo / effRate) : 0;
  const saldioSedmica = driver && saldo > 0 && weeklyAmt > 0 ? Math.floor(saldo / weeklyAmt) : 0;

  // Resetuj sva polja unosa (bez driverId) — poziva se pri promeni vozača
  const resetEntryFields = () => {
    setRentaEnabled(true); setRentaFrom(today); setRentaTo(today);
    setClanEnabled(false); setClanFrom(today); setClanTo(today); setClanAmt("");
    setPosEnabled(false); setPosAmt(""); setPdvEnabled(false); setPdvAmt("");
    setAppEnabled(false); setAppAmt(""); setCngEnabled(false); setCngAmt("");
    setSelectedDebts(new Set()); setDebtAmounts({});
    setSelectedYandex(new Set()); setYandexAmounts({});
    setSelectedCards(new Set()); setCardAmounts({});
    setVaucerEnabled(false); setVaucerLines([{ count: "", amt: "400" }]);
    setVaucerMbEnabled(false); setVaucerMbLines([{ count: "", amt: "200" }]);
    setDepositEnabled(false); setDepositAmt("");
    setKeshEnabled(false); setKeshAmt("");
    setRentaDaysPick(""); setClanWeeksPick("");
    setYanAlloc([]); setYanCash(""); setKarAlloc([]); setKarCash(""); setNeoAlloc([]); setNeoCash("");
  };

  const reset = () => {
    setDriverId("none");
    resetEntryFields();
  };

  const changeDriver = (v: string) => {
    setDriverId(v);
    resetEntryFields();
  };

  const handleSave = async () => {
    if (!driver) return;
    setSaving(true);
    try {
      const saveDate = obracunDate || today;
      const stavke: any[] = [];

      // 1. Renta — beleži se samo pokriveni deo (promet); nepokriveno → dug
      if (rentaEnabled && workDays > 0 && coverAlloc.renta > 0) {
        const rentaFull = coverAlloc.renta >= rentaTotal - 0.01;
        await onAdd({ type:"renta", direction:"in", driver_id:driverId, amount:coverAlloc.renta, date:saveDate,
          description:`Renta ${fmtD(rentaFrom)} — ${fmtD(rentaTo)} (${workDays} ${workDays===1?"dan":"dana"})${rentaFull?"":" — delimično"}`, received_by:currentUser, notes:"" });
        if (rentaFull) {
          for (const d of rentaDates) {
            if (notMine(d)) continue;   // dan drugog vozača na deljenom vozilu
            // zaključaj čiji je dan (da kasnija promena plana ne pomeri plaćene dane)
            if (shared && driverVehId && dayOwners[d] !== driverId) await setDayOwner(driverVehId, d, driverId, currentUser);
            const off = cal.getOffStatus(driverId, d);
            if (off === "nije_radio" || off === "servis" || off === "praznik") continue;
            // Iznos dana = težina dana × cena (besplatna nedelja = 0 → bez iznosa, samo "izmireno")
            const amt = Math.round(dayWeight(d) * rateForDay(d));
            if (amt > 0) await cal.saveAmount(driverId, d, "renta", amt, currentUser);
            await cal.saveStatus(driverId, d, "izmireno", currentUser);
          }
        }
      }

      // 2. Članarina — pokriveni deo
      if (clanEnabled && coverAlloc.clan > 0) {
        const clanFull = coverAlloc.clan >= clanTotal - 0.01;
        await onAdd({ type:"clanarina", direction:"in", driver_id:driverId, amount:coverAlloc.clan, date:saveDate,
          description:`Članarina ${fmtD(clanFrom)} — ${fmtD(clanTo)} (${clanWeeks} sed.)${clanFull?"":" — delimično"}`, received_by:currentUser, notes:"" });
        if (clanFull) await membership.addEntry({ driver_id:driverId, date_from:clanFrom, date_to:clanTo, amount:clanTotal, evidenced_by:currentUser });
      }

      // 3. POS — pokriveni deo
      if (posEnabled && coverAlloc.pos > 0)
        await onAdd({ type:"pos_naknada", direction:"in", driver_id:driverId, amount:coverAlloc.pos, date:saveDate,
          description:`POS naknada${coverAlloc.pos >= posTotal - 0.01 ? "" : " — delimično"}`, received_by:currentUser, notes:"" });

      // 3b. Aplikacija i CNG — pokriveni deo
      if (appEnabled && coverAlloc.app > 0)
        await onAdd({ type:"aplikacija", direction:"in", driver_id:driverId, amount:coverAlloc.app, date:saveDate,
          description:`Aplikacija${coverAlloc.app >= appTotal - 0.01 ? "" : " — delimično"}`, received_by:currentUser, notes:"" });
      if (cngEnabled && coverAlloc.cng > 0)
        await onAdd({ type:"ostali_prihod", category:"cng", direction:"in", driver_id:driverId, amount:coverAlloc.cng, date:saveDate,
          description:`CNG gorivo (slip)${coverAlloc.cng >= cngTotal - 0.01 ? "" : " — delimično"}`, received_by:currentUser, notes:"" });

      // 4. PDV goriva — izlaz (isplata vozaču)
      if (pdvEnabled && pdvTotal > 0) {
        await onAdd({ type:"pdv_gorivo", direction:"out", driver_id:driverId, amount:pdvTotal, date:saveDate,
          description:`PDV goriva (limit ${fmt(fuelPdv.PDV_MONTHLY_LIMIT)}/mj) · ${splitLabel(pdvTotal)}`, received_by:currentUser, notes:"" });
        await supabase.from("fuel_pdv_entries").insert({ driver_id:driverId, date:saveDate, amount:pdvTotal, evidenced_by:currentUser });
      }

      // 5. Dugovanja — uplata (samo pokriveni deo; nepokriveno ostaje otvoreno)
      for (const debt of selectedDebtsList) {
        const amt = coverAlloc.debts[debt.id] ?? 0;
        if (amt <= 0) continue;
        const remaining = debt.amount - debt.paid_amount;
        await onAdd({ type:"dugovanje", direction:"in", driver_id:driverId, amount:amt, date:saveDate,
          description:`Uplata dugovanja: ${debt.description}${amt < remaining ? " (delimično)" : ""}`,
          received_by:currentUser, notes:`debt:${debt.id}` });   // veza ka dugu (za brisanje/ispravku)
        // Plaćeno se računa iz SVEŽEG stanja u bazi (ne iz prikaza) — nema dvostruke uplate.
        await applyDebtPayment(debt.id, amt);
        // Evidencija u debt_payments (za istoriju)
        await supabase.from("debt_payments").insert({
          debt_id: debt.id, driver_id: driverId,
          amount: amt, date: saveDate, received_by: currentUser, notes: "Uplata kroz kasu",
        });
      }

      // 6. Vaučeri (naši)
      if (vaucerEnabled && vaucerTotal > 0) {
        const stavka = { type:"vaučer", direction:"out", driver_id:driverId, amount:vaucerTotal, date:saveDate,
          description:`Vaučeri (naši): ${vLineDesc(vaucerLines)} · ${splitLabel(vaucerTotal)}`, received_by:currentUser, notes:"" };
        await onAdd({...stavka});
        stavke.push({ type:stavka.type, direction:stavka.direction, amount:stavka.amount, description:stavka.description });
      }
      // 6a. Digitalni vaučeri (QR) — isplata vozaču, vaučeri prelaze u "isplaćen"
      if (digTotal > 0) {
        const stavka = { type:"vaučer", direction:"out", driver_id:driverId, amount:digTotal, date:saveDate,
          description:`Digitalni vaučeri: ${digSelected.map(v => v.code).join(", ")} · ${splitLabel(digTotal)}`, received_by:currentUser, notes:"digitalni" };
        const saved = await onAdd({...stavka});
        stavke.push({ type:stavka.type, direction:stavka.direction, amount:stavka.amount, description:stavka.description });
        const { error: dvErr } = await supabase.from("digital_vouchers")
          .update({ status:"paid", paid_at:new Date().toISOString(), paid_cash_entry_id:saved?.id ?? null })
          .in("id", digSelected.map(v => v.id)).eq("status", "redeemed");
        if (dvErr) toast.error("Digitalni vaučeri nisu označeni kao isplaćeni: " + dvErr.message);
      }
      // 6b. MB Vaučeri
      if (vaucerMbEnabled && vaucerMbTotal > 0) {
        const stavka = { type:"vaučer_mb", direction:"out", driver_id:driverId, amount:vaucerMbTotal, date:saveDate,
          description:`Vaučeri (MB): ${vLineDesc(vaucerMbLines)} · ${splitLabel(vaucerMbTotal)}`, received_by:currentUser, notes:"" };
        await onAdd({...stavka});
        stavke.push({ type:stavka.type, direction:stavka.direction, amount:stavka.amount, description:stavka.description });
      }

      // OSNOV isplate — određuje kako je novac iskorišćen na ovom obračunu:
      //   "u kešu"        → sve što je uzeto iz izvora ide vozaču u keš (nema obaveza)
      //   "kroz obračun"  → sve pokriva obaveze (renta/članarina/POS/dug)
      //   "kombinovano"   → deo pokriva obaveze, deo ide u keš
      const basisFor = (): string => {
        if (obligTotal <= 0.01) return "u kešu";
        if (surplus <= 0.01) return "kroz obračun";
        return "kombinovano";
      };
      const paymentBasis = basisFor();

      // 7. Yandex — potroši izvode FIFO (starije prvo) za: uzeti iznos + 3% odbitak.
      //    Ostatak ostaje na saldu (izvod neisplaćen) za sledeći put.
      let poolYandex = yanTakeNum + yandexOdbiciSum;
      const yandexFifo = [...yandexRedovniList].sort((a, b) => (a.period_from ?? a.date).localeCompare(b.period_from ?? b.date));
      for (const r of yandexFifo) {
        if (poolYandex <= 0.01) break;
        const eff = yRemain(r);
        const already = r.paid_amount || 0;
        const room = Math.max(eff, 0);
        const take = Math.min(poolYandex, room);
        if (take <= 0) continue;
        poolYandex -= take;
        const newPaid = already + take;
        const fully = newPaid >= r.net_amount - 0.01;
        await updateYandex(r.id, { paid_amount: newPaid, paid_out: fully, received_by: currentUser, payment_basis: fully ? paymentBasis : r.payment_basis });
      }
      // 3% odbici — evidentiraj kao izmirene (odbitak sa yandexa, nije keš izlaz)
      for (const r of yandexOdbiciList) {
        await updateYandex(r.id, { paid_out: true, received_by: currentUser, payment_basis: "kroz obračun" });
      }
      // Realni izlaz iz yandexa (novac koji radi na obračunu) = yanTakeNum
      if (yanTakeNum > 0) {
        const parts = allocDesc(yanAlloc, yanCash);
        const desc = `Yandex — uzeto ${fmt(yanTakeNum)}${parts?` · ${parts}`:""}${yanStay>0?` · ostaje ${fmt(yanStay)} na saldu`:""}`;
        await onAdd({ type:"yandex", direction:"out", driver_id:driverId, amount:yanTakeNum, date:saveDate,
          description:desc, received_by:currentUser, notes:"" });
        stavke.push({ type:"yandex", direction:"out", amount:yanTakeNum, description:desc });
      }

      // 8. Kartice — FIFO (starije prvo) za karTakeNum, ostatak na saldu
      let poolKartica = karTakeNum;
      const cardsFifo = [...cardSelected].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      for (const r of cardsFifo) {
        if (poolKartica <= 0.01) break;
        const eff = cRemain(r);
        const already = r.paid_amount || 0;
        const take = Math.min(poolKartica, Math.max(eff, 0));
        if (take <= 0) continue;
        poolKartica -= take;
        const newPaid = already + take;
        const fully = newPaid >= r.net_amount - 0.01;
        await updateCard(r.id, { paid_amount: newPaid, paid_out: fully, received_by: currentUser, payment_basis: fully ? paymentBasis : r.payment_basis });
      }
      if (karTakeNum > 0) {
        const parts = allocDesc(karAlloc, karCash);
        const desc = `Kartica — uzeto ${fmt(karTakeNum)}${parts?` · ${parts}`:""}${karStay>0?` · ostaje ${fmt(karStay)} na saldu`:""}`;
        await onAdd({ type:"kartica", direction:"out", driver_id:driverId, amount:karTakeNum, date:saveDate,
          description:desc, received_by:currentUser, notes:"" });
        stavke.push({ type:"kartica", direction:"out", amount:karTakeNum, description:desc });
      }

      // 8c. Neoplanta — FIFO (starije prvo) za neoTakeNum, ostatak na saldu
      let poolNeo = neoTakeNum;
      const neoFifo = [...neoplantaSelected].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      for (const r of neoFifo) {
        if (poolNeo <= 0.01) break;
        const eff = nRemain(r);
        const already = r.paid_amount || 0;
        const take = Math.min(poolNeo, Math.max(eff, 0));
        if (take <= 0) continue;
        poolNeo -= take;
        const newPaid = already + take;
        const fully = newPaid >= r.amount - 0.01;
        await updateNeoplanta(r.id, { paid_amount: newPaid, paid_out: fully, received_by: currentUser, payment_basis: fully ? paymentBasis : r.payment_basis });
      }
      if (neoTakeNum > 0) {
        const parts = allocDesc(neoAlloc, neoCash);
        const desc = `Neoplanta — uzeto ${fmt(neoTakeNum)}${parts?` · ${parts}`:""}${neoStay>0?` · ostaje ${fmt(neoStay)} na saldu`:""}`;
        await onAdd({ type:"neoplanta", direction:"out", driver_id:driverId, amount:neoTakeNum, date:saveDate,
          description:desc, received_by:currentUser, notes:"" });
        stavke.push({ type:"neoplanta", direction:"out", amount:neoTakeNum, description:desc });
      }

      // 8b. Depozit — prebaci deo isplate na račun vozača
      if (depositEnabled && Number(depositAmt) > 0) {
        const dep = Number(depositAmt);
        await addDeposit({
          driver_id: driverId, amount: dep, date: saveDate,
          description: `Uplata na depozit iz obračuna ${fmtD(saveDate)}`, created_by: currentUser,
        });
        // Novac ostaje u firmi (vozač ne uzima keš) → dolazi kao ulaz u kasu
        await onAdd({ type:"depozit", direction:"in", driver_id:driverId, amount:dep, date:saveDate,
          description:"Prebačeno na depozit vozača", received_by:currentUser, notes:"" });
        stavke.push({ type:"depozit", direction:"in", amount:dep, description:"Prebačeno na depozit vozača" });
      }

      // 8d. Zaokruživanje — razlika do najbližih 10 RSD kroz kasu (da se fizički keš poklopi)
      if (Math.abs(roundAdjust) >= 0.01) {
        const dir = roundAdjust > 0 ? "out" : "in"; // >0 firma daje više; <0 firma zadržava
        await onAdd({ type:"zaokruzivanje", direction:dir, driver_id:driverId, amount:Math.abs(roundAdjust), date:saveDate,
          description:"Zaokruživanje na 10 RSD", received_by:currentUser, notes:"" });
        stavke.push({ type:"zaokruzivanje", direction:dir, amount:Math.abs(roundAdjust), description:"Zaokruživanje" });
      }

      // 9. Sačuvaj obračun
      // Vaučeri i PDV su već umanjili dug (netObligTotal) — ne dodaju se u isplatu u kes
      const isplataUKes = isplataVozacu;
      await saveObracun({
        driver_id: driverId, date: saveDate,
        total_duguje: totalDuguje, total_prima: totalPrihodi, saldo: isplataUKes,
        evidenced_by: currentUser, notes: "",
        stavke
      });

      // 10. Nepokrivene TEKUĆE obaveze (renta/članarina/POS) → novi dug.
      //     Nepokriveni delovi izabranih starih dugova već ostaju otvoreni (gore), ne dupliramo.
      const manjakNonDebt = roundTo10(
        (rentaEnabled ? rentaTotal - coverAlloc.renta : 0) +
        (clanEnabled  ? clanTotal  - coverAlloc.clan  : 0) +
        (posEnabled   ? posTotal   - coverAlloc.pos   : 0) +
        (appEnabled   ? appTotal   - coverAlloc.app   : 0) +
        (cngEnabled   ? cngTotal   - coverAlloc.cng   : 0)
      );
      if (manjakNonDebt > 0.01) {
        await supabase.from("driver_debts").insert({
          driver_id: driverId, type:"ostalo", amount: manjakNonDebt, paid_amount:0,
          date: saveDate, status:"open",
          description: `Nepokrivena obaveza sa obračuna ${fmtD(saveDate)}`,
          created_by: currentUser
        });
        toast.success(`Obračun završen — nepokriveno ${fmt(manjakNonDebt)} prebačeno u dug`);
      } else if (isplataUKes > 0) {
        toast.success(`Obračun završen — isplati vozaču ${fmt(isplataUKes)}${bonusSunday?" + nedjelja 🎉":""}`);
      } else {
        toast.success(`Obračun završen — vozač na nuli`);
      }

      setOpen(false); reset();
    } catch (e: any) { toast.error("Greška: " + e.message); }
    finally {
      setSaving(false);
      // Osveži dugove (plaćeni/novi iz manjka) — da sledeći obračun vidi tačno stanje
      refetchDebts();
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (v) refetchDebts(); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button><Plus className="mr-2 h-4 w-4"/>Novi obračun</Button>
      </DialogTrigger>
      <DialogContent className="!max-w-5xl w-[92vw] max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Obračun vozača</DialogTitle>
          <DialogDescription>{obracunDate ? `Obračunski dan: ${fmtDate(obracunDate)}` : `Evidentira: ${currentUser}`}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Vozač */}
          <div className="grid gap-2">
            <Label>Vozač</Label>
            <DriverCombobox
              value={driverId === "none" ? "" : driverId}
              onChange={changeDriver}
              options={drivers
                .filter(d => isOperativni(d) && d.status === "active")
                .sort((a, b) => a.full_name.localeCompare(b.full_name))
                .map(d => {
                  const vehId = operativeVehicleId(d);
                  const veh = vehicles.find(v => v.id === vehId);
                  return {
                    value: d.id,
                    label: d.full_name,
                    sublabel: veh ? `${veh.brand} ${veh.model} (${veh.taxi_license_number || "?"})` : "bez vozila",
                  };
                })}
            />
          </div>

          {driver && (
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">

              {/* LIJEVA KOLONA */}
              <div className="space-y-3">

                {/* Info */}
                <div className="rounded-lg bg-muted/30 px-3 py-2 text-xs space-y-1">
                  <div className="flex justify-between"><span className="text-muted-foreground">Dnevna renta:</span><strong>{fmt(effRate)}</strong></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Članarina:</span><strong>{fmt(driver.driver_type==="renta"?driver.weekly_membership:driver.weekly_membership_own)}/sed.</strong></div>
                  {lastPaidDate && <div className="flex justify-between"><span className="text-muted-foreground">Posljednja renta:</span><strong>{fmtDate(lastPaidDate)}</strong></div>}
                  {lastClanDate && <div className="flex justify-between"><span className="text-muted-foreground">Posljednja članarina:</span><strong>{fmtDate(lastClanDate)}</strong></div>}
                </div>

                {/* Banner ako vozac ima otvorena dugovanja */}
                {totalOpenDebt > 0 && (
                  <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-red-600" />
                      <span className="font-semibold text-red-700">
                        Otvorena dugovanja: {openDebts.length} ({fmt(totalOpenDebt)})
                      </span>
                    </div>
                    <span className="text-red-600 text-[10px]">↓ vidi ispod</span>
                  </div>
                )}

                <p className="text-xs font-bold text-green-700 uppercase">Duguje vozač</p>

                {/* RENTA */}
                <CheckRow label="Renta" enabled={rentaEnabled} onToggle={() => setRentaEnabled(!rentaEnabled)}
                  amount={rentaTotal}
                  sublabel={workDays > 0 ? (rentaMultiRate ? `${workDays} ${workDays===1?"dan":"dana"} · više cena (promena vozila)` : `${workDays} ${workDays===1?"dan":"dana"} × ${fmt(rentaRates[0] ?? effRate)}`) : undefined}>
                  {rentaMultiRate && (
                    <p className="text-[11px] text-amber-600">⚠ Period prelazi preko promene vozila — renta se računa po ceni koja važi za svaki dan.</p>
                  )}
                  {/* KALENDAR — vizualni pregled istorije plaćanja */}
                  <div className="rounded-lg border p-3 space-y-2 bg-muted/20">
                    <div className="flex items-center justify-between">
                      <button type="button" onClick={() => { if(calMonth===1){setCalMonth(12);setCalYear(y=>y-1);}else setCalMonth(m=>m-1); }}
                        className="h-7 w-7 rounded hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground font-bold text-lg">‹</button>
                      <span className="text-xs font-semibold">{MONTHS_SR[calMonth-1]} {calYear}</span>
                      <button type="button" onClick={() => { if(calMonth===12){setCalMonth(1);setCalYear(y=>y+1);}else setCalMonth(m=>m+1); }}
                        className="h-7 w-7 rounded hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground font-bold text-lg">›</button>
                    </div>
                    <KalendarPregled driverId={driverId} cal={cal} year={calYear} month={calMonth}/>
                  </div>

                  {/* PREDLOG na osnovu raspoloživog novca */}
                  {maxRentaDays > 0 && (
                    <div className="rounded-md bg-blue-50 border border-blue-200 p-2 flex items-center justify-between gap-2">
                      <span className="text-xs text-blue-700">
                        💡 Sa raspoloživim novcem ({fmt(Math.max(availableForRenta,0))}) možeš <strong>{maxRentaDays}</strong> {maxRentaDays===1?"dan":"dana"} rente
                      </span>
                      <Button size="sm" variant="outline" className="h-7 text-xs whitespace-nowrap" onClick={() => fillRentaDays(maxRentaDays)}>
                        Popuni {maxRentaDays}
                      </Button>
                    </div>
                  )}
                  {/* Ručni izbor broja dana */}
                  <div className="flex items-center gap-2">
                    <Label className="text-xs whitespace-nowrap">Broj dana:</Label>
                    <Input type="number" className="h-7 w-20 text-sm" placeholder="npr. 5" value={rentaDaysPick} onChange={e=>setRentaDaysPick(e.target.value)}
                      onKeyDown={e=>{ if(e.key==="Enter" && Number(rentaDaysPick)>0){ fillRentaDays(Number(rentaDaysPick)); } }}/>
                    <Button size="sm" variant="secondary" className="h-7 text-xs" disabled={!(Number(rentaDaysPick)>0)} onClick={()=>fillRentaDays(Number(rentaDaysPick))}>
                      Popuni
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="grid gap-1"><Label className="text-xs">Od</Label><Input type="date" value={rentaFrom} onChange={e=>setRentaFrom(e.target.value)}/></div>
                    <div className="grid gap-1"><Label className="text-xs">Do</Label><Input type="date" value={rentaTo} onChange={e=>setRentaTo(e.target.value)}/></div>
                  </div>
                  {rentaDates.length > 0 && (
                    <>
                      <p className="text-xs text-muted-foreground mt-1">Klik na dan da označiš: pola rente / nije radio / servis / praznik</p>
                      {shared && (
                        <p className="text-[11px] text-sky-700 bg-sky-50 border border-sky-200 rounded px-2 py-1 mt-1">
                          Deljeno vozilo sa: <strong>{sharedPartners.map(p => p.full_name).join(", ")}</strong>. Sivi dani pripadaju drugom vozaču i ne naplaćuju se.
                          Ako je dan vozio neko drugi — klikni dan i prebaci ga.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1 mt-1">
                        {rentaDates.map(date => {
                          const dow = new Date(date+"T00:00:00").getDay();
                          const isSun = dow === 0 && !ownVehicle && !shared;
                          const foreign = notMine(date);
                          const existing = cal.getStatus(driverId, date);
                          const off = cal.getOffStatus(driverId, date);
                          const sun = cal.getSundayStatus(driverId, date);
                          const canEdit = existing !== "izmireno";
                          const setOff = (v: "nije_radio"|"servis"|"praznik"|"pola"|null) => {
                            cal.saveOffStatus(driverId, date, v).catch(e => toast.error("Greška: " + e.message));
                          };
                          const setSun = (v: "radi"|"slobodan") => {
                            cal.saveSundayStatus(driverId, date, v).catch(e => toast.error("Greška: " + e.message));
                          };
                          const sunWorks = isSun && sun === "radi";
                          const label = foreign ? `vozi ${driverName(dayOwner(date)).split(" ")[0]}` : isSun
                            ? (sunWorks ? "Radi" : "Besplatno")
                            : (off === "nije_radio" ? "Nije radio"
                              : off === "servis" ? "Servis"
                              : off === "praznik" ? "Praznik"
                              : off === "pola" ? "½ rente" : "");
                          const cls = foreign ? "bg-gray-50 text-gray-400 border border-dashed border-gray-300"
                            : isSun
                            ? (sunWorks
                                ? "bg-emerald-100 text-emerald-700 border border-emerald-300"
                                : "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100")
                            : off === "nije_radio" ? "bg-red-100 text-red-700 border border-red-300 line-through"
                            : off === "servis" ? "bg-amber-100 text-amber-700 border border-amber-300 line-through"
                            : off === "praznik" ? "bg-purple-100 text-purple-700 border border-purple-300 line-through"
                            : off === "pola" ? "bg-blue-100 text-blue-700 border border-blue-300"
                            : existing === "izmireno" ? "bg-gray-100 text-gray-400 line-through"
                            : "bg-primary/10 text-primary hover:bg-primary/20";
                          const pillContent = (
                            <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors ${cls} ${canEdit ? "cursor-pointer" : "cursor-default"}`}>
                              {date.slice(8)}. {DAYS_SR[dow]}
                              {label && <span className="text-[10px] opacity-70">· {label}</span>}
                            </span>
                          );
                          if (!canEdit && !foreign) return <span key={date}>{pillContent}</span>;
                          if (foreign) return (
                            <Popover key={date}>
                              <PopoverTrigger asChild><button type="button">{pillContent}</button></PopoverTrigger>
                              <PopoverContent className="w-60 p-1" align="start">
                                <div className="px-2 py-1.5 text-xs text-muted-foreground border-b mb-1">
                                  {new Date(date+"T00:00:00").toLocaleDateString("sr-RS", { weekday:"long", day:"numeric", month:"long" })} · vozi {driverName(dayOwner(date))}
                                </div>
                                <button type="button" onClick={() => moveDay(date, driverId)}
                                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent">
                                  <RotateCcw className="h-3.5 w-3.5 text-primary" />Ovaj dan vozio {driver?.full_name}
                                </button>
                              </PopoverContent>
                            </Popover>
                          );
                          return (
                            <Popover key={date}>
                              <PopoverTrigger asChild>
                                <button type="button">{pillContent}</button>
                              </PopoverTrigger>
                              <PopoverContent className="w-52 p-1" align="start">
                                <div className="px-2 py-1.5 text-xs text-muted-foreground border-b mb-1">
                                  {new Date(date+"T00:00:00").toLocaleDateString("sr-RS", { weekday:"long", day:"numeric", month:"long" })}
                                </div>
                                {isSun ? (
                                  <>
                                    <button type="button" onClick={() => setSun("slobodan")}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${!sunWorks ? "bg-amber-50" : ""}`}>
                                      <span className="h-3.5 w-3.5 flex items-center justify-center text-xs text-amber-700">🎉</span>Besplatno (default) {!sunWorks && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                    <button type="button" onClick={() => setSun("radi")}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${sunWorks ? "bg-emerald-50" : ""}`}>
                                      <Sun className="h-3.5 w-3.5 text-emerald-600" />Radi (naplaćuje se) {sunWorks && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button type="button" onClick={() => setOff(null)}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${!off ? "bg-primary/10" : ""}`}>
                                      <Sun className="h-3.5 w-3.5 text-primary" />Cela renta {!off && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                    <button type="button" onClick={() => setOff("pola")}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${off === "pola" ? "bg-blue-50" : ""}`}>
                                      <span className="h-3.5 w-3.5 flex items-center justify-center text-xs text-blue-600 font-bold">½</span>Pola rente {off === "pola" && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                    <button type="button" onClick={() => setOff("nije_radio")}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${off === "nije_radio" ? "bg-red-50" : ""}`}>
                                      <X className="h-3.5 w-3.5 text-red-600" />Nije radio (ne plaća) {off === "nije_radio" && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                    <button type="button" onClick={() => setOff("servis")}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${off === "servis" ? "bg-amber-50" : ""}`}>
                                      <Wrench className="h-3.5 w-3.5 text-amber-600" />Servis {off === "servis" && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                    <button type="button" onClick={() => setOff("praznik")}
                                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent ${off === "praznik" ? "bg-purple-50" : ""}`}>
                                      <PartyPopper className="h-3.5 w-3.5 text-purple-600" />Praznik {off === "praznik" && <Check className="h-3.5 w-3.5 ml-auto" />}
                                    </button>
                                  </>
                                )}
                                {shared && sharedPartners.map(p => (
                                  <button key={p.id} type="button" onClick={() => moveDay(date, p.id)}
                                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent border-t mt-1">
                                    <RotateCcw className="h-3.5 w-3.5 text-sky-600" />Ovaj dan vozio {p.full_name}
                                  </button>
                                ))}
                              </PopoverContent>
                            </Popover>
                          );
                        })}
                      </div>
                    </>
                  )}
                </CheckRow>

                {/* ČLANARINA */}
                <CheckRow label="Članarina" enabled={clanEnabled} onToggle={() => setClanEnabled(!clanEnabled)}
                  amount={clanTotal}
                  sublabel={clanWeeks > 0 ? `${clanWeeks} sedmice × ${fmt(Number(clanAmt))}` : undefined}>
                  {/* PREDLOG za članarinu + brzi izbor */}
                  {maxClanWeeks > 0 && (
                    <div className="rounded-md bg-blue-50 border border-blue-200 p-2 space-y-1.5">
                      <span className="text-xs text-blue-700">
                        💡 Ostatak novca pokriva <strong>{maxClanWeeks}</strong> {maxClanWeeks===1?"članarinu":"članarine"}
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {[1,2,3,4].filter(n => n <= Math.max(maxClanWeeks,4)).map(n => (
                          <Button key={n} size="sm" variant="outline" className="h-7 text-xs" onClick={()=>fillClanWeeks(n)}>
                            {n} {n===1?"članarina":"članarine"}
                          </Button>
                        ))}
                        {maxClanWeeks > 4 && (
                          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={()=>fillClanWeeks(maxClanWeeks)}>
                            Popuni {maxClanWeeks}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  {/* Ručni izbor broja sedmica */}
                  <div className="flex items-center gap-2">
                    <Label className="text-xs whitespace-nowrap">Broj sedmica:</Label>
                    <Input type="number" className="h-7 w-20 text-sm" placeholder="npr. 2" value={clanWeeksPick} onChange={e=>setClanWeeksPick(e.target.value)}
                      onKeyDown={e=>{ if(e.key==="Enter" && Number(clanWeeksPick)>0){ fillClanWeeks(Number(clanWeeksPick)); } }}/>
                    <Button size="sm" variant="secondary" className="h-7 text-xs" disabled={!(Number(clanWeeksPick)>0)} onClick={()=>fillClanWeeks(Number(clanWeeksPick))}>
                      Popuni
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="grid gap-1"><Label className="text-xs">Od</Label><Input type="date" value={clanFrom} onChange={e=>setClanFrom(e.target.value)}/></div>
                    <div className="grid gap-1"><Label className="text-xs">Do</Label><Input type="date" value={clanTo} onChange={e=>setClanTo(e.target.value)}/></div>
                  </div>
                  <div className="grid gap-1"><Label className="text-xs">Iznos/sedmici</Label><Input type="number" value={clanAmt} onChange={e=>setClanAmt(e.target.value)}/></div>
                  {/* Interaktivni kalendar članarine — klik na sedmicu bira taj period */}
                  <div className="mt-2 rounded-md border p-2 bg-muted/20">
                    <ClanarinaKalendar
                      driverId={driverId}
                      weeklyAmt={driver.driver_type==="renta"?driver.weekly_membership:driver.weekly_membership_own}
                      selectedFrom={clanFrom}
                      selectedTo={clanTo}
                      onPickMonday={(monday) => {
                        const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
                        const sunday = new Date(monday + "T00:00:00"); sunday.setDate(sunday.getDate()+6);
                        setClanFrom(monday);
                        setClanTo(iso(sunday));
                      }}
                    />
                  </div>
                </CheckRow>

                {/* POS */}
                {driver.driver_type === "renta" && (
                  <CheckRow label="POS naknada" enabled={posEnabled} onToggle={() => setPosEnabled(!posEnabled)} amount={posTotal}>
                    <Input type="number" value={posAmt} onChange={e=>setPosAmt(e.target.value)}/>
                  </CheckRow>
                )}

                {/* APLIKACIJA */}
                <CheckRow label="Aplikacija" sublabel="naknada za aplikaciju" enabled={appEnabled} onToggle={() => setAppEnabled(!appEnabled)} amount={appTotal}>
                  <Input type="number" placeholder="npr. 240" value={appAmt} onChange={e=>setAppAmt(e.target.value)}/>
                </CheckRow>

                {/* CNG */}
                <CheckRow label="CNG gorivo" sublabel="vozač donese slip i vraća novac firmi" enabled={cngEnabled} onToggle={() => setCngEnabled(!cngEnabled)} amount={cngTotal}>
                  <Input type="number" placeholder="iznos sa slipa" value={cngAmt} onChange={e=>setCngAmt(e.target.value)}/>
                </CheckRow>

                {/* DUGOVANJA */}
                {openDebts.length > 0 && (
                  <details open={selectedDebts.size > 0} className="rounded-lg border p-2 bg-red-50/20 border-red-200 space-y-2">
                    <summary className="text-xs cursor-pointer flex items-center justify-between">
                      <span className="font-semibold text-red-800">
                        Otvorena dugovanja ({openDebts.length}) — {fmt(totalOpenDebt)}
                      </span>
                      <span className="text-muted-foreground">
                        {selectedDebts.size > 0 ? `naplaćuje se ${fmt(debtTotal)}` : "klik za detalje"}
                      </span>
                    </summary>
                    <p className="text-xs text-muted-foreground italic pt-1">Ček znači „plaća sad" — iznos se skida iz izabranog izvora</p>
                    {openDebts.map(debt => {
                      const remaining = debt.amount - debt.paid_amount;
                      const sel = selectedDebts.has(debt.id);
                      const custom = Number(debtAmounts[debt.id]);
                      const willPay = sel ? (custom > 0 && custom <= remaining ? custom : remaining) : 0;
                      return (
                        <div key={debt.id} className={`rounded-lg border p-3 space-y-2 transition-colors ${sel?"border-green-300 bg-green-50/30":"border-gray-200 hover:bg-muted/20"}`}>
                          <div className="flex items-center justify-between cursor-pointer"
                            onClick={() => setSelectedDebts(prev => { const n=new Set(prev); sel?n.delete(debt.id):n.add(debt.id); return n; })}>
                            <div className="flex items-center gap-2">
                              <div className={`h-5 w-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${sel?"bg-green-500 border-green-500":"border-gray-300"}`}>
                                {sel && <Check className="h-3 w-3 text-white"/>}
                              </div>
                              <div>
                                <p className="text-sm font-medium">{debt.description}</p>
                                <p className="text-xs text-muted-foreground">
                                  {debt.type} · {fmtD(debt.date)}
                                  {debt.paid_amount > 0 && ` · plaćeno ${fmt(debt.paid_amount)} od ${fmt(debt.amount)}`}
                                </p>
                              </div>
                            </div>
                            <span className="text-sm font-bold text-red-500">{fmt(remaining)}</span>
                          </div>
                          {sel && (
                            <div className="flex items-center gap-2">
                              <Label className="text-xs whitespace-nowrap">Uplati iznos:</Label>
                              <Input type="number" className="h-7 text-sm"
                                placeholder={String(remaining)}
                                value={debtAmounts[debt.id] ?? ""}
                                onChange={e => setDebtAmounts(prev => ({...prev, [debt.id]: e.target.value}))} />
                              <span className="text-xs text-muted-foreground whitespace-nowrap">max {fmt(remaining)}</span>
                            </div>
                          )}
                          {sel && willPay > 0 && willPay < remaining && (
                            <p className="text-xs text-amber-600">↳ Ostaje {fmt(remaining - willPay)} — dug ostaje otvoren</p>
                          )}
                        </div>
                      );
                    })}
                  </details>
                )}

                <Separator/>
                <p className="text-xs font-bold text-orange-700 uppercase">Dodatne isplate vozaču</p>

                {/* PDV GORIVA */}
                <CheckRow label="PDV goriva" enabled={pdvEnabled} onToggle={() => setPdvEnabled(!pdvEnabled)}
                  amount={pdvTotal}
                  sublabel={`Iskorišćeno: ${fmt(fuelPdv.totalThisMonth)} / Ostalo: ${fmt(fuelPdv.remaining)}`}>
                  <Input type="number" value={pdvAmt} onChange={e=>setPdvAmt(e.target.value)}/>
                  {Number(pdvAmt) > fuelPdv.remaining && (
                    <p className="text-xs text-amber-600">Limit — biće odobreno samo {fmt(fuelPdv.remaining)}</p>
                  )}
                </CheckRow>

                {/* VAUČERI - naši */}
                <CheckRow label="Vaučeri (naši)" enabled={vaucerEnabled} onToggle={() => setVaucerEnabled(!vaucerEnabled)}
                  amount={vaucerTotal}
                  sublabel={vaucerEnabled && vLineDesc(vaucerLines) ? vLineDesc(vaucerLines) : undefined}>
                  <VaucerLinesEditor lines={vaucerLines} setLines={setVaucerLines} defaultAmt="400" />
                </CheckRow>

                {/* DIGITALNI VAUČERI (QR) — skenirao vozač */}
                {digVouchers.length > 0 && (
                  <CheckRow label={`Digitalni vaučeri (${digVouchers.length})`} sublabel="skenirao vozač u aplikaciji — čekaju isplatu"
                    enabled={digSel.size > 0} amount={digTotal}
                    onToggle={() => setDigSel(digSel.size > 0 ? new Set() : new Set(digVouchers.map(v => v.id)))}>
                    <div className="space-y-1">
                      {digVouchers.map(v => (
                        <label key={v.id} className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                          <span className="flex items-center gap-2">
                            <input type="checkbox" className="h-3.5 w-3.5" checked={digSel.has(v.id)}
                              onChange={() => { const n = new Set(digSel); n.has(v.id) ? n.delete(v.id) : n.add(v.id); setDigSel(n); }} />
                            <span className="font-mono">{v.code}</span>
                            <span className="text-muted-foreground">{v.redeemed_at ? fmtD(v.redeemed_at) : ""}</span>
                          </span>
                          <strong>{fmt(Number(v.amount))}</strong>
                        </label>
                      ))}
                    </div>
                  </CheckRow>
                )}

                {/* VAUČERI - MB (varijabilni apoeni) */}
                <CheckRow label="Vaučeri (MB)" enabled={vaucerMbEnabled} onToggle={() => setVaucerMbEnabled(!vaucerMbEnabled)}
                  amount={vaucerMbTotal}
                  sublabel={vaucerMbEnabled && vLineDesc(vaucerMbLines) ? vLineDesc(vaucerMbLines) : undefined}>
                  <VaucerLinesEditor lines={vaucerMbLines} setLines={setVaucerMbLines} defaultAmt="200" />
                </CheckRow>

                {/* DEPOZIT — prebaci deo isplate na račun vozača */}
                <Separator/>
                <div className="rounded-lg border p-3 space-y-2 bg-blue-50/30 border-blue-200">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={depositEnabled} onChange={() => setDepositEnabled(!depositEnabled)} className="h-4 w-4"/>
                      <span className="text-sm font-medium">💰 Prebaci na depozit vozača</span>
                    </label>
                    <span className="text-xs text-muted-foreground">Stanje: <strong>{fmt(balanceFor(driverId))}</strong></span>
                  </div>
                  {depositEnabled && (
                    <div className="space-y-1">
                      <Label className="text-xs">Iznos za depozit (RSD)</Label>
                      <Input type="number" placeholder={isplataVozacu > 0 ? String(isplataVozacu) : "0"} value={depositAmt} onChange={e=>setDepositAmt(e.target.value)}/>
                      <p className="text-xs text-muted-foreground">
                        Umesto keša — ostaje na računu vozača (npr. za novo vozilo). Novo stanje: {fmt(balanceFor(driverId) + (Number(depositAmt) || 0))}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* DESNA KOLONA — samo Odakle uzimam / rezultat */}
              <div className="space-y-4">
                {/* ODAKLE UZIMAM — slobodna raspodela + rezultat */}
                {(() => {
                  const depozit = depositEnabled ? Number(depositAmt) || 0 : 0;
                  const uKes = Math.max(isplataVozacu - depozit, 0);
                  const coverPct = obligTotal > 0 ? Math.min(100, takenTotal / obligTotal * 100) : 100;
                  const autoSources = vaucerTotal + digTotal + vaucerMbTotal + pdvTotal;

                  return (
                    <div className="rounded-lg border p-4 space-y-3 sticky top-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase">Odakle uzimam</p>
                        <span className="text-xs text-muted-foreground">Duguje: <strong className="text-red-600">{fmt(obligTotal)}</strong></span>
                      </div>

                      {autoSources > 0 && (() => {
                        const splitRow = (label: string, amt: number) => {
                          // Vaučeri/PDV: ono što NIJE trebalo za obaveze (pokrio ih drugi izvor) → keš
                          const cash = Math.round(amt * poolCashRatio);
                          const oblig = amt - cash;
                          return (
                            <div key={label} className="flex flex-wrap items-baseline justify-between text-xs gap-x-2">
                              <span className="text-purple-700">{label} <strong>+{fmt(amt)}</strong></span>
                              <span className="text-[11px] flex items-center gap-2">
                                {oblig > 0 && <span className="text-red-700">obaveze <strong>{fmt(oblig)}</strong></span>}
                                {cash > 0 && <span className="text-emerald-700">u keš <strong>{fmt(cash)}</strong></span>}
                              </span>
                            </div>
                          );
                        };
                        return (
                          <div className="rounded-md bg-purple-50 border border-purple-200 p-2 space-y-1">
                            <div className="text-xs font-semibold text-purple-800 mb-1">Automatski u obračun</div>
                            {pdvTotal>0      && splitRow("PDV goriva", pdvTotal)}
                            {vaucerTotal>0   && splitRow("Vaučeri (naši)", vaucerTotal)}
                            {digTotal>0      && splitRow("Digitalni vaučeri", digTotal)}
                            {vaucerMbTotal>0 && splitRow("Vaučeri (MB)", vaucerMbTotal)}
                          </div>
                        );
                      })()}

                      {/* KEŠ */}
                      <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-500"/>Keš (vozač doneo)</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Label className="text-xs whitespace-nowrap text-muted-foreground">Uzimam:</Label>
                          <Input type="number" className="h-8 text-sm text-right" placeholder="0" value={keshAmt} onChange={e=>setKeshAmt(e.target.value)}/>
                        </div>
                        {kesTake > 0 && (() => {
                          const cash = cashToDriver < 1 ? 0 : Math.round(kesTake * cashRatio);
                          const oblig = kesTake - cash;
                          return (
                            <div className="text-[11px] flex items-center gap-3 pt-0.5">
                              {oblig > 0 && <span className="text-red-700">→ obaveze: <strong>{fmt(oblig)}</strong></span>}
                              {cash > 0 && <span className="text-emerald-700">→ u keš: <strong>{fmt(cash)}</strong></span>}
                            </div>
                          );
                        })()}
                      </div>

                      {/* YANDEX */}
                      {yanAvail > 0 && (
                        <SourceObligAllocator
                          label="Yandex" dotColor="bg-orange-500" borderColor="border-orange-200" bgColor="bg-orange-50/40"
                          avail={yanAvail} obligItems={obligItems}
                          alloc={yanAlloc} setAlloc={setYanAlloc} cash={yanCash} setCash={setYanCash}
                          total={yanTakeNum} stay={yanStay}
                          note={yandexOdbiciSum>0 ? <span className="text-red-600"> (−3% {fmt(yandexOdbiciSum)})</span> : undefined}
                        />
                      )}

                      {/* KARTICA */}
                      {karAvail > 0 && (
                        <SourceObligAllocator
                          label="Kartica" dotColor="bg-orange-500" borderColor="border-orange-200" bgColor="bg-orange-50/40"
                          avail={karAvail} obligItems={obligItems}
                          alloc={karAlloc} setAlloc={setKarAlloc} cash={karCash} setCash={setKarCash}
                          total={karTakeNum} stay={karStay}
                        />
                      )}

                      {/* NEOPLANTA */}
                      {neoAvail > 0 && (
                        <SourceObligAllocator
                          label="Neoplanta" dotColor="bg-emerald-500" borderColor="border-emerald-200" bgColor="bg-emerald-50/40"
                          avail={neoAvail} obligItems={obligItems}
                          alloc={neoAlloc} setAlloc={setNeoAlloc} cash={neoCash} setCash={setNeoCash}
                          total={neoTakeNum} stay={neoStay}
                        />
                      )}

                      {/* POKRIĆE OBAVEZA — pregled šta je i koliko pokriveno */}
                      {obligItems.length > 0 && (
                        <div className="rounded-lg border border-red-200 bg-red-50/40 p-2.5 space-y-1">
                          <div className="text-xs font-bold uppercase text-red-800">Pokriće obaveza</div>
                          {obligItems.map(o => {
                            const cov = Math.min(coveredByOblig[o.key] ?? 0, o.amt);
                            const rem = o.amt - cov;
                            return (
                              <div key={o.key} className="flex items-center justify-between text-xs">
                                <span className="text-muted-foreground">{o.label}</span>
                                <span className="flex items-center gap-2">
                                  <span className={cov >= o.amt - 0.01 ? "text-green-700 font-medium" : "text-amber-700 font-medium"}>{fmt(cov)} / {fmt(o.amt)}</span>
                                  {rem > 0.01 && <span className="text-red-600">ostaje {fmt(rem)}</span>}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* REZULTAT */}
                      <Separator/>
                      <div className="h-2 rounded bg-muted overflow-hidden">
                        <div className={`h-full rounded transition-all ${manjak>0?"bg-red-500":surplus>0?"bg-orange-500":"bg-green-500"}`} style={{width:`${coverPct}%`}}/>
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Uzeto: <strong className="text-foreground">{fmt(takenTotal)}</strong></span>
                        <span>− Obaveze: {fmt(obligTotal)}</span>
                      </div>

                      {isplataVozacu > 0 && (
                        <div className="flex justify-between items-center text-base font-bold rounded-md px-3 py-2 bg-orange-50 text-orange-700">
                          <span>Za isplatu vozaču:</span>
                          <span>{fmt(isplataVozacu)}</span>
                        </div>
                      )}
                      {manjak > 0 && (
                        <div className="flex justify-between items-center text-base font-bold rounded-md px-3 py-2 bg-red-50 text-red-700">
                          <span>Nedostaje → dug:</span>
                          <span>{fmt(roundTo10(manjak))}</span>
                        </div>
                      )}
                      {isplataVozacu <= 0 && manjak <= 0 && (
                        <div className="flex justify-between items-center text-base font-bold rounded-md px-3 py-2 bg-green-50 text-green-700">
                          <span>Izmireno:</span><span>{fmt(0)}</span>
                        </div>
                      )}
                      {Math.abs(roundAdjust) >= 0.01 && isplataVozacu > 0 && (
                        <p className="text-[11px] text-muted-foreground text-right">isplata zaokružena sa {fmt(cashToDriver)} ({roundAdjust>0?"+":"−"}{fmt(Math.abs(roundAdjust))})</p>
                      )}

                      {depozit > 0 && (
                        <div className="flex justify-between text-xs text-blue-700"><span>💰 Na depozit</span><span>−{fmt(depozit)}</span></div>
                      )}

                      <div className="flex justify-between items-center text-sm font-bold border-t pt-2">
                        <span>Ukupno u keš vozaču:</span>
                        <span className="text-orange-600">{fmt(uKes)}</span>
                      </div>

                      {manjak > 0 && (
                        <p className="text-xs text-amber-600">Uzmi više iz nekog izvora ili se {fmt(manjak)} prenosi kao dugovanje.</p>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>Otkazi</Button>
          <div className="flex gap-2 ml-auto">
            {driver && (totalDuguje > 0 || totalPrihodi > 0) && (
              <Button variant="outline" onClick={() => {
                const content = `
VIP TAXI — Obračun vozača
==========================
Vozač: ${driver.full_name}
Datum: ${fmtD(obracunDate || today)}
Evidentirao: ${currentUser}

DUGUJE (obaveze): ${fmt(obligTotal)}
${rentaEnabled && rentaTotal > 0 ? `  Renta (${workDays} dana): ${fmt(rentaTotal)}` : ""}
${clanEnabled && clanTotal > 0 ? `  Članarina (${clanWeeks} sed.): ${fmt(clanTotal)}` : ""}
${posEnabled && posTotal > 0 ? `  POS naknada: ${fmt(posTotal)}` : ""}
${appEnabled && appTotal > 0 ? `  Aplikacija: ${fmt(appTotal)}` : ""}
${cngEnabled && cngTotal > 0 ? `  CNG gorivo: ${fmt(cngTotal)}` : ""}
${debtTotal > 0 ? `  Dugovanja: ${fmt(debtTotal)}` : ""}

UZETO IZ IZVORA: ${fmt(takenTotal)}
${kesTake > 0 ? `  Keš (doneo): ${fmt(kesTake)}` : ""}
${yanTakeNum > 0 ? `  Yandex: ${fmt(yanTakeNum)} (ostaje ${fmt(Math.max(yanStay,0))} na saldu)` : ""}
${karTakeNum > 0 ? `  Kartica: ${fmt(karTakeNum)} (ostaje ${fmt(Math.max(karStay,0))} na saldu)` : ""}
${neoTakeNum > 0 ? `  Neoplanta: ${fmt(neoTakeNum)} (ostaje ${fmt(Math.max(neoStay,0))} na saldu)` : ""}
${pdvEnabled && pdvTotal > 0 ? `  PDV goriva: ${fmt(pdvTotal)}` : ""}
${vaucerEnabled && vaucerTotal > 0 ? `  Vaučeri (naši): ${vLineDesc(vaucerLines)} = ${fmt(vaucerTotal)}` : ""}
${digTotal > 0 ? `  Digitalni vaučeri: ${digSelected.map(v => v.code).join(", ")} = ${fmt(digTotal)}` : ""}
${vaucerMbEnabled && vaucerMbTotal > 0 ? `  Vaučeri (MB): ${vLineDesc(vaucerMbLines)} = ${fmt(vaucerMbTotal)}` : ""}

==========================
${manjak > 0 ? `NEDOSTAJE (dug): ${fmt(manjak)}` : `ZA ISPLATU VOZAČU: ${fmt(isplataVozacu)}`}
                `.trim();
                const blob = new Blob([content], { type: "text/plain" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url; a.download = `obracun-${driver.full_name.replace(" ","-")}-${obracunDate||today}.txt`;
                a.click(); URL.revokeObjectURL(url);
              }}>📄 Preuzmi</Button>
            )}
            <Button disabled={!driver || saving} onClick={handleSave}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}Sačuvaj obračun
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── PREGLED RAČUNA (pregled → štampa / podeli / preuzmi) ─────
function ReceiptPreview({ open, onClose, title, bodyHtml }: {
  open: boolean; onClose: () => void; title: string; bodyHtml: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const fileBase = title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "racun";

  const render = async (): Promise<Blob | null> => {
    if (!ref.current) return null;
    const canvas = await html2canvas(ref.current, { scale: 2, backgroundColor: "#ffffff" });
    return await new Promise(res => canvas.toBlob(b => res(b), "image/png"));
  };

  const share = async () => {
    setBusy(true);
    try {
      const blob = await render();
      if (!blob) throw new Error("Greška pri generisanju slike");
      const file = new File([blob], `${fileBase}.png`, { type: "image/png" });
      const nav = navigator as any;
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = `${fileBase}.png`; a.click();
        URL.revokeObjectURL(url);
        toast.success("Slika preuzeta — možeš je poslati");
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") toast.error("Greška: " + (e?.message ?? e));
    } finally { setBusy(false); }
  };

  const download = async () => {
    setBusy(true);
    try {
      const blob = await render();
      if (!blob) throw new Error("Greška");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${fileBase}.png`; a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { toast.error("Greška: " + (e?.message ?? e)); }
    finally { setBusy(false); }
  };

  const print = () => {
    const w = window.open("", "_blank", "width=420,height=640");
    if (!w) { toast.error("Dozvoli pop-up da bi štampao"); return; }
    w.document.write(`<html><head><title>${title}</title></head><body style="margin:0">${bodyHtml}</body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 150);
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pregled računa</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] overflow-auto rounded-lg border bg-neutral-100 p-3">
          <div ref={ref} dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        </div>
        <DialogFooter className="flex-row flex-wrap gap-2 sm:justify-between">
          <Button variant="outline" size="sm" onClick={print} disabled={busy}><Printer className="h-4 w-4 mr-1.5"/>Štampaj</Button>
          <Button variant="outline" size="sm" onClick={download} disabled={busy}><Download className="h-4 w-4 mr-1.5"/>Preuzmi</Button>
          <Button size="sm" onClick={share} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-1.5"/> : <Share2 className="h-4 w-4 mr-1.5"/>}Podeli</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── OBRACUN KARTICA ──────────────────────────────────────────
function ObracunCard({ date, entries, carry, obracun, onDeleteEntry, onUpdateEntry }: { date: string; entries: any[]; carry?: number; obracun: any; onDeleteEntry?: (id: string) => Promise<void>; onUpdateEntry?: (id: string, u: any) => Promise<any> }) {
  const { drivers, displayName } = useApp();
  const [expanded,setExpanded]=useState(false);
  const [closeOpen,setCloseOpen]=useState(false);
  const [stornoOpen,setStornoOpen]=useState(false);
  const [stornoReason,setStornoReason]=useState("");
  const [saving,setSaving]=useState(false);
  const [openDriverId,setOpenDriverId]=useState<string|null>(null);
  const [preview,setPreview]=useState<{title:string;html:string}|null>(null);
  const [delEntry,setDelEntry]=useState<any|null>(null);
  const [editEntry,setEditEntry]=useState<any|null>(null);
  const [editAmt,setEditAmt]=useState("");
  const [editDesc,setEditDesc]=useState("");
  const total_in =entries.filter(e=>e.direction==="in").reduce((s,e)=>s+e.amount,0);
  const total_out=entries.filter(e=>e.direction==="out").reduce((s,e)=>s+e.amount,0);
  const confirmed  =obracun?.isConfirmed(date)??false;
  const confirmedBy=obracun?.getConfirmedBy(date)??"";
  const stornoLogs =obracun?.getStornoLogs(date)??[];

  // Grupiši unose po vozaču
  const byDriver = entries.reduce((acc:Record<string,any[]>, e:any)=>{
    const key = e.driver_id ?? "none";
    if(!acc[key]) acc[key]=[];
    acc[key].push(e);
    return acc;
  }, {});
  const driverGroups = Object.entries(byDriver).map(([driverId, ents])=>{
    const driver = driverId!=="none" ? drivers.find((d:any)=>d.id===driverId) : null;
    const inSum  = (ents as any[]).filter(e=>e.direction==="in").reduce((s,e)=>s+e.amount,0);   // vozač PLAĆA firmi (renta, članarina...)
    const outSum = (ents as any[]).filter(e=>e.direction==="out").reduce((s,e)=>s+e.amount,0);  // vozač PRIMA (yandex, kartice...)
    // Iz perspektive vozača: prima ono što izlazi iz kase, plaća ono što ulazi
    return { driverId, driver, ents: ents as any[], inSum, outSum, saldo: outSum-inSum };
  }).sort((a,b)=>(a.driver?.full_name??"—").localeCompare(b.driver?.full_name??"—"));

  // Račun — inline stilovi (html2canvas-friendly), širi A4-friendly format
  const receiptWrap = (inner: string, subtitle: string) =>
    `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:14px;color:#111;background:#fff;padding:26px 30px;max-width:700px;width:100%;margin:0 auto;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #111;padding-bottom:10px;margin-bottom:16px">
        <div style="font-weight:800;font-size:24px;letter-spacing:1px">VIP PLUS TAXI</div>
        <div style="text-align:right;font-size:12px;color:#555">${subtitle}${confirmed?' · <span style="color:#080;font-weight:700">ZATVOREN</span>':""}</div>
      </div>
      ${inner}
      <div style="text-align:center;color:#999;font-size:11px;margin-top:18px;border-top:1px solid #ddd;padding-top:8px">
        ${confirmed?`Zatvorio: ${confirmedBy}`:"Nije zatvoren"} · ${new Date().toLocaleString("sr-RS")}
      </div>
    </div>`;

  const entryRow = (e: any) =>
    `<tr>
      <td style="padding:5px 0;border-bottom:1px solid #f0f0f0;vertical-align:top">
        <strong>${CASH_TYPE_LABELS[e.type]??e.type}</strong>${e.description?`<span style="color:#888;font-size:12px"> · ${e.description}</span>`:""}
      </td>
      <td style="padding:5px 0;border-bottom:1px solid #f0f0f0;text-align:right;white-space:nowrap;font-weight:600;color:${e.direction==="in"?"#0a0":"#c00"}">${e.direction==="in"?"+":"−"}${fmt(e.amount)}</td>
    </tr>`;

  const driverSection = (g: typeof driverGroups[0]) =>
    `<div style="margin-bottom:16px">
      <div style="font-weight:700;font-size:16px;background:#f4f4f5;padding:5px 8px;border-radius:4px">${g.driver?.full_name ?? "— (bez vozača)"}</div>
      <table style="width:100%;border-collapse:collapse;margin-top:2px">${g.ents.map(entryRow).join("")}</table>
      <div style="text-align:right;font-size:13px;margin-top:4px;color:${g.saldo>=0?"#c60":"#080"}">
        ${g.saldo>=0?"Prima":"Plaća"}: <strong>${fmt(Math.abs(g.saldo))}</strong>
      </div>
    </div>`;

  const buildDriverReceipt=(g:typeof driverGroups[0])=>
    receiptWrap(driverSection(g), fmtDate(date));

  const buildObracunReceipt=()=>{
    const sections = driverGroups.map(driverSection).join("");
    return receiptWrap(`${sections}
      <table style="width:100%;border-collapse:collapse;border-top:2px solid #111;margin-top:4px">
        <tr><td style="padding-top:8px">Ukupan ulaz</td><td style="padding-top:8px;text-align:right;color:#0a0;font-weight:600">+${fmt(total_in)}</td></tr>
        <tr><td>Ukupan izlaz</td><td style="text-align:right;color:#c00;font-weight:600">−${fmt(total_out)}</td></tr>
        <tr><td style="font-weight:800;font-size:17px;padding-top:4px">BILANS</td><td style="font-weight:800;font-size:17px;text-align:right;padding-top:4px">${fmt(total_in-total_out)}</td></tr>
        ${carry!=null?`<tr><td style="padding-top:8px;color:#555">Preneto (stanje pre ovog dana)</td><td style="padding-top:8px;text-align:right;color:#555">${fmt(carry)}</td></tr>
        <tr><td style="font-weight:800">STANJE KASE</td><td style="font-weight:800;text-align:right">${fmt(carry+total_in-total_out)}</td></tr>`:""}
      </table>`, `Obračun · ${fmtDate(date)}`);
  };
  return (
    <motion.div layout initial={{opacity:0,y:6}} animate={{opacity:1,y:0}}>
      <Card className={`overflow-hidden border-l-4 ${confirmed?"border-l-green-500":"border-l-amber-400"}`}>
        <div className="py-3 px-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {confirmed?<CheckCircle2 className="h-5 w-5 text-green-500"/>:<Clock className="h-5 w-5 text-amber-500"/>}
              <div>
                <p className="font-semibold text-sm">{fmtDate(date)}</p>
                <p className="text-xs text-muted-foreground">{confirmed?`Zatvoren — ${confirmedBy}`:"Nije zatvoren"}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <div className="text-right hidden sm:block"><p className="text-xs text-muted-foreground">Ulaz</p><p className="font-semibold text-green-600">+{fmt(total_in)}</p></div>
              <div className="text-right hidden sm:block"><p className="text-xs text-muted-foreground">Izlaz</p><p className="font-semibold text-red-500">−{fmt(total_out)}</p></div>
              <div className="text-right"><p className="text-xs text-muted-foreground">Bilans</p><p className="font-bold">{fmt(total_in-total_out)}</p></div>
              {carry!=null&&<div className="text-right hidden md:block border-l pl-3"><p className="text-xs text-muted-foreground" title={`Preneto: ${fmt(carry)}`}>Stanje kase</p><p className="font-bold text-blue-700">{fmt(carry+total_in-total_out)}</p></div>}
              <button onClick={()=>setExpanded(!expanded)} className="text-muted-foreground hover:text-foreground ml-1">{expanded?<ChevronUp className="h-4 w-4"/>:<ChevronDown className="h-4 w-4"/>}</button>
            </div>
          </div>
        </div>
        <AnimatePresence>
          {expanded&&(
            <motion.div initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} className="overflow-hidden">
              <Separator/>
              {entries.length===0?<p className="text-center text-muted-foreground text-sm py-4">Nema unosa</p>:(
                <div className="divide-y">
                  {driverGroups.map(g=>{
                    const isOpen = openDriverId===g.driverId;
                    return (
                      <div key={g.driverId}>
                        <div className="flex items-center justify-between px-4 py-2.5 hover:bg-muted/30 cursor-pointer"
                          onClick={()=>setOpenDriverId(isOpen?null:g.driverId)}>
                          <div className="flex items-center gap-2">
                            {isOpen?<ChevronUp className="h-4 w-4 text-muted-foreground"/>:<ChevronDown className="h-4 w-4 text-muted-foreground"/>}
                            <span className="font-medium text-sm">{g.driver?.full_name ?? "— (bez vozača)"}</span>
                            <Badge variant="secondary" className="text-xs">{g.ents.length} {g.ents.length===1?"stavka":"stavke"}</Badge>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={`font-bold text-sm ${g.saldo>=0?"text-orange-600":"text-green-600"}`}>
                              {g.saldo>=0?"prima ":"plaća "}{fmt(Math.abs(g.saldo))}
                            </span>
                            <button onClick={(e)=>{e.stopPropagation();setPreview({title:`${g.driver?.full_name??"Obračun"} — ${fmtDate(date)}`,html:buildDriverReceipt(g)});}}
                              className="text-muted-foreground hover:text-primary" title="Pregled računa za ovog vozača"><Eye className="h-4 w-4"/></button>
                          </div>
                        </div>
                        <AnimatePresence>
                          {isOpen && (
                            <motion.div initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} className="overflow-hidden">
                              <div className="bg-muted/10 px-4 pb-2">
                                <Table>
                                  <TableBody>
                                    {g.ents.map(e=>(
                                      <TableRow key={e.id}>
                                        <TableCell className="py-1.5"><Badge variant="outline" className={`text-xs ${CASH_TYPE_COLORS[e.type]??""}`}>{CASH_TYPE_LABELS[e.type]??e.type}</Badge></TableCell>
                                        <TableCell className="py-1.5 text-xs text-muted-foreground">{e.description}</TableCell>
                                        <TableCell className="py-1.5 text-right"><span className={`font-bold text-sm ${e.direction==="in"?"text-green-600":"text-red-500"}`}>{e.direction==="in"?"+":"−"}{fmt(e.amount)}</span></TableCell>
                                        {!confirmed && (onDeleteEntry||onUpdateEntry) && (
                                          <TableCell className="py-1.5 text-right whitespace-nowrap">
                                            {onUpdateEntry && <button onClick={()=>{setEditEntry(e);setEditAmt(String(e.amount));setEditDesc(e.description||"");}} className="text-muted-foreground hover:text-primary mr-1" title="Ispravi stavku"><Pencil className="h-3.5 w-3.5"/></button>}
                                            {onDeleteEntry && <button onClick={()=>setDelEntry(e)} className="text-muted-foreground hover:text-destructive" title="Obriši stavku"><Trash2 className="h-3.5 w-3.5"/></button>}
                                          </TableCell>
                                        )}
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="p-3 border-t flex items-center justify-between gap-3 flex-wrap">
                {!confirmed?(
                  <div className="flex items-center gap-2 flex-wrap w-full">
                    <div className="flex items-center gap-2 text-sm text-amber-700 flex-1"><AlertCircle className="h-4 w-4 flex-shrink-0"/><span>Nije zatvoren — bilans: <strong>{fmt(total_in-total_out)}</strong></span></div>
                    <Button size="sm" variant="outline" onClick={()=>setPreview({title:`Obračun ${fmtDate(date)}`,html:buildObracunReceipt()})}><Eye className="h-4 w-4 mr-1.5"/>Pregled</Button>
                    <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
                      <DialogTrigger asChild><Button size="sm"><CheckCircle2 className="mr-1.5 h-3.5 w-3.5"/>Zatvori obračun</Button></DialogTrigger>
                      <DialogContent className="max-w-sm">
                        <DialogHeader><DialogTitle>Zatvori obračun</DialogTitle><DialogDescription>{fmtDate(date)} — bilans: {fmt(total_in-total_out)}</DialogDescription></DialogHeader>
                        <p className="py-3 text-sm">Zatvara: <strong>{displayName}</strong></p>
                        <DialogFooter>
                          <Button variant="outline" onClick={()=>setCloseOpen(false)}>Otkazi</Button>
                          <Button disabled={saving} onClick={async()=>{
                            setSaving(true);
                            try{await obracun.closeObracun(date,displayName,total_in,total_out);toast.success("Obračun zatvoren");setCloseOpen(false);}
                            catch(e:any){toast.error("Greška: "+e.message);}finally{setSaving(false);}
                          }}>{saving&&<Loader2 className="h-4 w-4 animate-spin mr-2"/>}Zatvori</Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                ):(
                  <div className="flex items-center justify-between w-full gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-sm text-green-700"><CheckCircle2 className="h-4 w-4"/><span>Zatvoren — <strong>{confirmedBy}</strong></span></div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={()=>setPreview({title:`Obračun ${fmtDate(date)}`,html:buildObracunReceipt()})}><Eye className="h-4 w-4 mr-1.5"/>Pregled</Button>
                      <Dialog open={stornoOpen} onOpenChange={v=>{setStornoOpen(v);if(!v)setStornoReason("");}}>
                        <DialogTrigger asChild>
                          <Button size="sm" variant="outline" className="text-destructive border-destructive/30 hover:bg-destructive/10">
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5"/>Storniraj
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-sm">
                          <DialogHeader>
                            <DialogTitle>Storniraj obračun</DialogTitle>
                            <DialogDescription>{fmtDate(date)} — obavezno unesi razlog (ostaje trag)</DialogDescription>
                          </DialogHeader>
                          <div className="py-3 space-y-2">
                            <Label className="text-xs">Razlog storniranja *</Label>
                            <Input value={stornoReason} onChange={e=>setStornoReason(e.target.value)} placeholder="npr. pogrešan iznos rente"/>
                            <p className="text-xs text-muted-foreground">Storno radi: <strong>{displayName}</strong></p>
                          </div>
                          <DialogFooter>
                            <Button variant="outline" onClick={()=>setStornoOpen(false)}>Otkazi</Button>
                            <Button variant="destructive" disabled={!stornoReason||saving} onClick={async()=>{
                              setSaving(true);
                              try{await obracun.stornoObracun(date,stornoReason,displayName);toast.success("Obračun storniran — možeš da menjaš unose");setStornoOpen(false);setStornoReason("");}
                              catch(e:any){toast.error("Greška: "+e.message);}finally{setSaving(false);}
                            }}>{saving&&<Loader2 className="h-4 w-4 animate-spin mr-2"/>}Storniraj</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </div>
                )}
              </div>
              {stornoLogs.length>0&&(
                <div className="px-4 pb-3 space-y-1">
                  <p className="text-xs font-semibold text-muted-foreground uppercase">Istorija storna</p>
                  {stornoLogs.map(l=>(
                    <div key={l.id} className="flex items-center gap-2 text-xs text-muted-foreground rounded bg-amber-50 border border-amber-200 px-2 py-1">
                      <RotateCcw className="h-3 w-3 text-amber-600 flex-shrink-0"/>
                      <span className="font-medium">{l.storno_by}</span>
                      <span>·</span>
                      <span>{l.reason}</span>
                      <span className="ml-auto opacity-60">{new Date(l.created_at).toLocaleString("sr-RS")}</span>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
      {preview && <ReceiptPreview open={!!preview} onClose={()=>setPreview(null)} title={preview.title} bodyHtml={preview.html}/>}

      {/* Brisanje pojedinačne stavke (korekcija po vozaču) */}
      <Dialog open={!!delEntry} onOpenChange={v=>{if(!v)setDelEntry(null);}}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Obriši stavku</DialogTitle>
            <DialogDescription>
              {delEntry && <>Obrisati <strong>{CASH_TYPE_LABELS[delEntry.type]??delEntry.type}</strong> ({delEntry.direction==="in"?"+":"−"}{fmt(delEntry.amount)})?</>}
            </DialogDescription>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">Briše se ova stavka iz kase. Ako je „Uplata dugovanja", iznos se automatski vraća na dug. Za yandex/karticu/neoplantu ručno proveri saldo izvoda.</p>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setDelEntry(null)}>Otkazi</Button>
            <Button variant="destructive" disabled={saving} onClick={async()=>{
              if(!delEntry||!onDeleteEntry)return; setSaving(true);
              try{await onDeleteEntry(delEntry.id);toast.success("Stavka obrisana");setDelEntry(null);}
              catch(e:any){toast.error("Greška: "+e.message);}finally{setSaving(false);}
            }}>{saving&&<Loader2 className="h-4 w-4 animate-spin mr-2"/>}Obriši</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ispravka pojedinačne stavke */}
      <Dialog open={!!editEntry} onOpenChange={v=>{if(!v)setEditEntry(null);}}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Ispravi stavku</DialogTitle>
            <DialogDescription>{editEntry && (CASH_TYPE_LABELS[editEntry.type]??editEntry.type)}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="grid gap-1.5"><Label>Iznos (RSD)</Label><Input type="number" value={editAmt} onChange={e=>setEditAmt(e.target.value)}/></div>
            <div className="grid gap-1.5"><Label>Opis</Label><Input value={editDesc} onChange={e=>setEditDesc(e.target.value)}/></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={()=>setEditEntry(null)}>Otkazi</Button>
            <Button disabled={saving||!(Number(editAmt)>0)} onClick={async()=>{
              if(!editEntry||!onUpdateEntry)return; setSaving(true);
              try{await onUpdateEntry(editEntry.id,{amount:Number(editAmt),description:editDesc});toast.success("Stavka ispravljena");setEditEntry(null);}
              catch(e:any){toast.error("Greška: "+e.message);}finally{setSaving(false);}
            }}>{saving&&<Loader2 className="h-4 w-4 animate-spin mr-2"/>}Sačuvaj</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}

// ─── DEPOZIT U KASU (likvidnost) ─────────────────────────────
function KasaDepozitDialog({ onAdd, currentUser, defaultDate }: {
  onAdd: (e: any) => Promise<void>; currentUser: string; defaultDate: string;
}) {
  const [open, setOpen]     = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate]     = useState(defaultDate);
  const [note, setNote]     = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setDate(defaultDate); }, [open, defaultDate]);

  const save = async () => {
    if (!(Number(amount) > 0)) { toast.error("Unesi iznos"); return; }
    setSaving(true);
    try {
      await onAdd({
        type: "kasa_depozit", direction: "in", driver_id: null,
        amount: Number(amount), date,
        description: note || "Depozit u kasi", received_by: currentUser, notes: "",
      });
      toast.success(`Depozit u kasi: ${fmt(Number(amount))}`);
      setOpen(false); setAmount(""); setNote("");
    } catch (e: any) {
      toast.error("Greška: " + e.message);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline"><Plus className="mr-2 h-4 w-4"/>Depozit u kasi</Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Depozit u kasi</DialogTitle>
          <DialogDescription>Ubaci novac u kasu (likvidnost) za isplate</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5"><Label>Iznos (RSD)</Label><Input type="number" placeholder="0" value={amount} onChange={e=>setAmount(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") save(); }}/></div>
          <div className="grid gap-1.5"><Label>Datum</Label><Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
          <div className="grid gap-1.5"><Label>Napomena</Label><Input placeholder="npr. iz sefa, od gazde..." value={note} onChange={e=>setNote(e.target.value)}/></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={()=>setOpen(false)}>Otkazi</Button>
          <Button disabled={!(Number(amount)>0)||saving} onClick={save}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}Sačuvaj
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── ISPLATA VAUČERA (spolja) ─────────────────────────────────
// Neko spolja (gazda MB, vozač iz drugog udruženja) donese NAŠE vaučere → isplaćujemo keš.
function IsplataVauceraDialog({ onAdd, currentUser, defaultDate }: {
  onAdd: (e: any) => Promise<void>; currentUser: string; defaultDate: string;
}) {
  const [open, setOpen]   = useState(false);
  const [ko, setKo]       = useState("");
  const [date, setDate]   = useState(defaultDate);
  const [lines, setLines] = useState<{ count: string; amt: string }[]>([{ count: "", amt: "" }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setDate(defaultDate); }, [open, defaultDate]);
  const total = lines.reduce((s, l) => s + (Number(l.count) || 0) * (Number(l.amt) || 0), 0);
  const desc  = lines.filter(l => Number(l.count) > 0 && Number(l.amt) > 0).map(l => `${l.count}×${fmt(Number(l.amt))}`).join(" + ");

  const save = async () => {
    if (!(total > 0)) { toast.error("Unesi vaučere"); return; }
    if (!ko.trim())   { toast.error("Unesi ko donosi vaučere"); return; }
    setSaving(true);
    try {
      await onAdd({
        type: "vaučer_isplata", direction: "out", driver_id: null,
        amount: total, date,
        description: `Isplata vaučera — ${ko.trim()}: ${desc}`, received_by: currentUser, notes: "",
      });
      toast.success(`Isplaćeno za vaučere: ${fmt(total)}`);
      setOpen(false); setKo(""); setLines([{ count: "", amt: "" }]);
    } catch (e: any) {
      toast.error("Greška: " + e.message);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) { setKo(""); setLines([{ count: "", amt: "" }]); } }}>
      <DialogTrigger asChild>
        <Button variant="outline"><Plus className="mr-2 h-4 w-4"/>Isplata vaučera</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Isplata vaučera (spolja)</DialogTitle>
          <DialogDescription>Neko donese NAŠE vaučere, mi mu isplaćujemo keš iz kase</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5"><Label>Ko donosi</Label><Input placeholder="npr. MB taxi — Marko / vozač X" value={ko} onChange={e=>setKo(e.target.value)}/></div>
          <div className="grid gap-1.5"><Label>Datum</Label><Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
          <div className="grid gap-1.5">
            <Label>Vaučeri (apoeni)</Label>
            <VaucerLinesEditor lines={lines} setLines={setLines} defaultAmt="" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={()=>setOpen(false)}>Otkazi</Button>
          <Button disabled={!(total>0)||!ko.trim()||saving} onClick={save}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}Isplati {total>0?fmt(total):""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── BANKARSKA NAKNADA ────────────────────────────────────────
// Vozač donese novac da pokrije bankarske usluge (POS/aplikacija). Ulaz u kasu, NE drži se za vozača.
function BankarskaNaknadaDialog({ onAdd, currentUser, defaultDate }: {
  onAdd: (e: any) => Promise<void>; currentUser: string; defaultDate: string;
}) {
  const { drivers } = useApp();
  const [open, setOpen]       = useState(false);
  const [driverId, setDriverId] = useState<string>("");
  const [amount, setAmount]   = useState("");
  const [date, setDate]       = useState(defaultDate);
  const [note, setNote]       = useState("");
  const [saving, setSaving]   = useState(false);

  useEffect(() => { if (open) setDate(defaultDate); }, [open, defaultDate]);

  const save = async () => {
    if (!(Number(amount) > 0)) { toast.error("Unesi iznos"); return; }
    const d = drivers.find((x: any) => x.id === driverId);
    setSaving(true);
    try {
      await onAdd({
        type: "bankarska_naknada", direction: "in", driver_id: driverId || null,
        amount: Number(amount), date,
        description: `Bankarska naknada${d ? ` — ${d.full_name}` : ""}${note ? ` (${note})` : ""}`,
        received_by: currentUser, notes: "",
      });
      toast.success(`Bankarska naknada: ${fmt(Number(amount))}`);
      setOpen(false); setDriverId(""); setAmount(""); setNote("");
    } catch (e: any) {
      toast.error("Greška: " + e.message);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) { setDriverId(""); setAmount(""); setNote(""); } }}>
      <DialogTrigger asChild>
        <Button variant="outline"><Plus className="mr-2 h-4 w-4"/>Bankarska naknada</Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Bankarska naknada</DialogTitle>
          <DialogDescription>Vozač uplaćuje za bankarske usluge (POS) — ulaz u kasu. Naknada za aplikaciju se unosi u obračunu vozača.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label>Vozač (opciono)</Label>
            <DriverCombobox
              value={driverId}
              onChange={setDriverId}
              options={drivers
                .filter((d: any) => d.status === "active")
                .sort((a: any, b: any) => a.full_name.localeCompare(b.full_name))
                .map((d: any) => ({ value: d.id, label: d.full_name }))}
            />
          </div>
          <div className="grid gap-1.5"><Label>Iznos (RSD)</Label><Input type="number" placeholder="npr. 1500" value={amount} onChange={e=>setAmount(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") save(); }}/></div>
          <div className="grid gap-1.5"><Label>Datum</Label><Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
          <div className="grid gap-1.5"><Label>Napomena (opciono)</Label><Input placeholder="npr. mesečna banka / POS" value={note} onChange={e=>setNote(e.target.value)}/></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={()=>setOpen(false)}>Otkazi</Button>
          <Button disabled={!(Number(amount)>0)||saving} onClick={save}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}Sačuvaj
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── TROŠAK / OSTALI PRIHOD FIRME ─────────────────────────────
// Troškovi firme (pranje, registracija, isplata vlasniku KB, plate...) i ostali prihodi
// (refundacije, nalepnice, interne kazne...) — sa kategorijom i opciono komunalnim brojem/vozačem.
function TrosakPrihodDialog({ onAdd, currentUser, defaultDate }: {
  onAdd: (e: any) => Promise<any>; currentUser: string; defaultDate: string;
}) {
  const { drivers, vehicles } = useApp();
  const [open, setOpen]         = useState(false);
  // trosak = trošak firme, ostali_prihod = ulaz, likvidnost_out = pazar odnet u banku (nije trošak)
  const [kind, setKind]         = useState<"trosak" | "ostali_prihod" | "likvidnost_out">("trosak");
  const isPazar = kind === "likvidnost_out";
  const [category, setCategory] = useState("");
  const [vehicleId, setVehicleId] = useState("none");
  const [driverId, setDriverId] = useState("");
  const [amount, setAmount]     = useState("");
  const [date, setDate]         = useState(defaultDate);
  const [note, setNote]         = useState("");
  const [saving, setSaving]     = useState(false);
  useEffect(() => { if (open) setDate(defaultDate); }, [open, defaultDate]);
  const cats = kind === "trosak" ? TROSAK_KAT : PRIHOD_KAT;
  const reset = () => { setCategory(""); setVehicleId("none"); setDriverId(""); setAmount(""); setNote(""); };

  const save = async () => {
    if (!(Number(amount) > 0) || (!category && !isPazar) || saving) return;
    setSaving(true);
    try {
      const v = vehicles.find((x: any) => x.id === vehicleId);
      const d = drivers.find((x: any) => x.id === driverId);
      await onAdd({
        type: kind, direction: kind === "ostali_prihod" ? "in" : "out",
        driver_id: isPazar ? null : driverId || null, vehicle_id: isPazar ? null : v?.id ?? null, category: isPazar ? null : category,
        amount: Number(amount), date,
        description: isPazar ? ["Pazar uplaćen u banku", note].filter(Boolean).join(" — ")
          : [cats[category], v ? `KB ${v.taxi_license_number}` : "", d ? d.full_name : "", note].filter(Boolean).join(" — "),
        received_by: currentUser, notes: "",
      });
      toast.success(`${isPazar ? "Pazar u banku" : kind === "trosak" ? "Trošak" : "Prihod"}: ${fmt(Number(amount))}`);
      setOpen(false); reset();
    } catch (e: any) {
      toast.error("Greška: " + e.message);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        <Button variant="outline"><Plus className="mr-2 h-4 w-4"/>Trošak / prihod</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isPazar ? "Pazar u banku" : kind === "trosak" ? "Trošak firme" : "Ostali prihod"}</DialogTitle>
          <DialogDescription>{isPazar ? "Keš iz kase odnet i uplaćen u banku — smanjuje stanje kase, nije trošak firme"
            : kind === "trosak" ? "Novac izlazi iz kase (pranje, registracija, vlasnik KB, plate...)" : "Novac ulazi u kasu (refundacija, nalepnica, interna kazna...)"}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid grid-cols-3 gap-2">
            <Button type="button" size="sm" variant={kind === "trosak" ? "default" : "outline"} onClick={() => { setKind("trosak"); setCategory(""); }}>
              <ArrowUpRight className="h-4 w-4 mr-1"/>Trošak</Button>
            <Button type="button" size="sm" variant={kind === "ostali_prihod" ? "default" : "outline"} onClick={() => { setKind("ostali_prihod"); setCategory(""); }}>
              <ArrowDownLeft className="h-4 w-4 mr-1"/>Prihod</Button>
            <Button type="button" size="sm" variant={isPazar ? "default" : "outline"} onClick={() => { setKind("likvidnost_out"); setCategory(""); }}>
              <ArrowUpRight className="h-4 w-4 mr-1"/>Pazar u banku</Button>
          </div>
          {!isPazar && <>
          <div className="grid gap-1.5">
            <Label>Vrsta</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue placeholder="Izaberi vrstu..."/></SelectTrigger>
              <SelectContent>{Object.entries(cats).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Komunalni broj (opciono)</Label>
            <Select value={vehicleId} onValueChange={setVehicleId}>
              <SelectTrigger><SelectValue/></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="none">— bez komunalnog broja —</SelectItem>
                {[...vehicles].sort((a: any, b: any) => (a.taxi_license_number || "").localeCompare(b.taxi_license_number || "", "sr", { numeric: true }))
                  .map((v: any) => <SelectItem key={v.id} value={v.id}>{v.taxi_license_number || "?"} — {v.brand} {v.model}{v.owner_name ? ` (${v.owner_name})` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Vozač (opciono)</Label>
            <DriverCombobox value={driverId} onChange={setDriverId}
              options={drivers.filter((d: any) => d.status === "active").sort((a: any, b: any) => a.full_name.localeCompare(b.full_name)).map((d: any) => ({ value: d.id, label: d.full_name }))}/>
          </div>
          </>}
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5"><Label>Iznos (RSD)</Label><Input type="number" placeholder="0" value={amount} onChange={e=>setAmount(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") save(); }}/></div>
            <div className="grid gap-1.5"><Label>Datum</Label><Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></div>
          </div>
          <div className="grid gap-1.5"><Label>Opis</Label><Input placeholder={isPazar ? "npr. pazari 17.-19.11." : kind === "trosak" ? "npr. januar 500 €, 3 zateva, šlep..." : "npr. akumulator, guma..."} value={note} onChange={e=>setNote(e.target.value)}/></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={()=>setOpen(false)}>Otkazi</Button>
          <Button disabled={!(Number(amount)>0)||(!category&&!isPazar)||saving} onClick={save}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2"/>}Sačuvaj
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── GLAVNA STRANICA ─────────────────────────────────────────
const CashPage = () => {
  const today = new Date();
  const [filterMonth,setFilterMonth]=useState(`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}`);
  // Ručno izabran obračunski dan (npr. naknadni unos za 16.11.); prazno = danas
  const [pickDay,setPickDay]=useState("");
  const {entries,opening,loading,addEntry,deleteEntry,updateEntry,total_in,total_out,balance}=useCash(filterMonth);
  const obracun=useObracun(filterMonth);
  const { drivers: allDrivers, displayName }=useApp();
  const { refetch: refetchDebts } = useDebts();

  // Brisanje stavke "Uplata dugovanja" → iznos se vraća na dug (opet otvoren/delimičan)
  const handleDeleteEntry = async (id: string) => {
    const e = entries.find(x => x.id === id);
    await deleteEntry(id);
    if (e?.type === "vaučer") {
      const { data: back } = await supabase.from("digital_vouchers")
        .update({ status: "redeemed", paid_at: null, paid_cash_entry_id: null }).eq("paid_cash_entry_id", id).select("code");
      if (back?.length) toast.info(`Digitalni vaučeri vraćeni na "čeka isplatu": ${back.map(b => b.code).join(", ")}`);
    }
    if (e?.type === "dugovanje") {
      try {
        const ok = await revertDebtPaymentForCashEntry(e);
        toast[ok ? "info" : "warning"](ok ? "Uplata vraćena na dug — dug je ponovo otvoren" : "Stavka obrisana, ali vezani dug nije pronađen — proveri ga u Dugovanjima");
      } catch (err: any) { toast.error("Stavka obrisana, ali dug nije vraćen: " + err.message); }
      refetchDebts();
    }
  };
  // Ispravka iznosa stavke "Uplata dugovanja" → dug se ispravlja za razliku
  const handleUpdateEntry = async (id: string, u: any) => {
    const e = entries.find(x => x.id === id);
    const res = await updateEntry(id, u);
    if (e?.type === "dugovanje" && typeof u?.amount === "number" && u.amount !== e.amount) {
      try {
        const ok = await adjustDebtPaymentForCashEntry(e, u.amount);
        if (!ok) toast.warning("Stavka ispravljena, ali vezani dug nije pronađen — proveri ga u Dugovanjima");
      } catch (err: any) { toast.error("Stavka ispravljena, ali dug nije ispravljen: " + err.message); }
      refetchDebts();
    }
    return res;
  };

  const byDate=entries.reduce((acc,e)=>{if(!acc[e.date])acc[e.date]=[];acc[e.date].push(e);return acc;},{} as Record<string,any[]>);
  const [year,month]=filterMonth.split("-").map(Number);
  const daysInMonth=new Date(year,month,0).getDate();
  const todayStr=localISO(today);
  // Obračunski dan = SVAKI dan (ne više samo pon/sri/pet)
  const obracunDates:string[]=[];
  for(let d=1;d<=daysInMonth;d++)obracunDates.push(`${year}-${String(month).padStart(2,"0")}-${String(d).padStart(2,"0")}`);
  const firstDay=obracunDates[0], lastDay=obracunDates[obracunDates.length-1];
  // Obračunski dan: ručno izabran → taj dan; inače danas (ili zadnji dan ako gledaš drugi mesec)
  const currentObracun=(pickDay&&pickDay>=firstDay&&pickDay<=lastDay)?pickDay:(todayStr>=firstDay&&todayStr<=lastDay)?todayStr:lastDay;
  // Istorija: ostali dani meseca sa prometom ili zatvoreni (bez praznih kartica)
  const historyDates=obracunDates.filter(d=>d!==currentObracun&&((byDate[d]?.length??0)>0||(obracun?.isConfirmed(d)??false))).sort().reverse();
  const currentEntries=byDate[currentObracun]??[];
  // Stanje kase (kao "preneto" u Excelu): stanje pre meseca + sve stavke meseca pre tog dana
  const carryFor=(d:string)=>opening+entries.filter(e=>e.date<d).reduce((s,e)=>s+(e.direction==="in"?e.amount:-e.amount),0);
  const cashNow=opening+balance;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-2xl font-display font-bold">Kasa</h1><p className="text-muted-foreground text-sm">Evidencija uplata i isplata · Obračun: svaki dan</p></div>
        <div className="flex items-center gap-2 flex-wrap">
          <Input type="month" value={filterMonth} onChange={e=>{setFilterMonth(e.target.value);setPickDay("");}} className="w-40 h-9"/>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Obračunski dan</span>
            <Input type="date" value={currentObracun} max={todayStr} title="Dan za koji se unosi obračun (može i unazad)"
              onChange={e=>{const v=e.target.value; if(!v) return; setPickDay(v); if(v.slice(0,7)!==filterMonth) setFilterMonth(v.slice(0,7));}} className="w-40 h-9"/>
            {pickDay&&pickDay!==todayStr&&<Button size="sm" variant="ghost" className="h-9 px-2 text-xs" onClick={()=>{setPickDay("");setFilterMonth(todayStr.slice(0,7));}}>Danas</Button>}
          </div>
          <KasaDepozitDialog onAdd={addEntry} currentUser={displayName} defaultDate={currentObracun}/>
          <BankarskaNaknadaDialog onAdd={addEntry} currentUser={displayName} defaultDate={currentObracun}/>
          <IsplataVauceraDialog onAdd={addEntry} currentUser={displayName} defaultDate={currentObracun}/>
          <TrosakPrihodDialog onAdd={addEntry} currentUser={displayName} defaultDate={currentObracun}/>
          <ObracunVozacDialog onAdd={addEntry} currentUser={displayName} obracunDate={currentObracun}/>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Ulaz ovaj mj." value={fmt(total_in)} icon={ArrowDownLeft}/>
        <StatCard title="Izlaz ovaj mj." value={fmt(total_out)} icon={ArrowUpRight}/>
        <div className={`rounded-xl border p-4 flex flex-col gap-1 ${balance>=0?"bg-green-50 border-green-200":"bg-red-50 border-red-200"}`}>
          <p className="text-sm text-muted-foreground">Bilans ovaj mj.</p>
          <p className={`text-2xl font-bold font-display ${balance>=0?"text-green-600":"text-red-500"}`}>{balance>=0?"+":""}{fmt(balance)}</p>
        </div>
        <div className="rounded-xl border p-4 flex flex-col gap-1 bg-blue-50 border-blue-200">
          <p className="text-sm text-muted-foreground">Stanje kase</p>
          <p className={`text-2xl font-bold font-display ${cashNow>=0?"text-blue-700":"text-red-500"}`}>{fmt(cashNow)}</p>
          <p className="text-xs text-muted-foreground">preneto iz prethodnog perioda: {fmt(opening)}</p>
        </div>
      </div>
      {loading?<div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary"/></div>:(
        <Tabs defaultValue="tekuci">
          <TabsList><TabsTrigger value="tekuci">Tekući obračun</TabsTrigger><TabsTrigger value="istorija">Istorija</TabsTrigger><TabsTrigger value="sve">Svi unosi</TabsTrigger></TabsList>
          <TabsContent value="tekuci" className="mt-4 space-y-3">
            <p className="text-xs text-muted-foreground">{currentObracun===todayStr?"Današnji obračun":"Obračunski dan"}: <strong>{fmtDate(currentObracun)}</strong>{currentObracun!==todayStr&&<span className="ml-2 text-amber-700">· unos za prošli dan</span>}</p>
            <ObracunCard date={currentObracun} entries={currentEntries} carry={carryFor(currentObracun)} obracun={obracun} onDeleteEntry={handleDeleteEntry} onUpdateEntry={handleUpdateEntry}/>
          </TabsContent>
          <TabsContent value="istorija" className="mt-4 space-y-3">
            {historyDates.length===0?<Card><CardContent className="py-10 text-center text-muted-foreground">Nema zatvorenih obračuna</CardContent></Card>
              :historyDates.map(date=><ObracunCard key={date} date={date} entries={byDate[date]??[]} carry={carryFor(date)} obracun={obracun} onDeleteEntry={handleDeleteEntry} onUpdateEntry={handleUpdateEntry}/>)}
          </TabsContent>
          <TabsContent value="sve" className="mt-4">
            <Card><CardContent className="p-0">
              <Table>
                <TableHeader><TableRow><TableHead>Datum</TableHead><TableHead>Tip</TableHead><TableHead>Vozač</TableHead><TableHead>Opis</TableHead><TableHead>Iznos</TableHead><TableHead>Evidentirao</TableHead></TableRow></TableHeader>
                <TableBody>
                  {entries.length===0?<TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Nema unosa</TableCell></TableRow>
                    :entries.map(e=>{
                      const driver=e.driver_id?allDrivers.find((d:any)=>d.id===e.driver_id):null;
                      return(
                        <TableRow key={e.id}>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{fmtDate(e.date)}</TableCell>
                          <TableCell><Badge variant="outline" className={`text-xs ${CASH_TYPE_COLORS[e.type]??""}`}>{CASH_TYPE_LABELS[e.type]??e.type}</Badge></TableCell>
                          <TableCell className="text-sm font-medium">{driver?.full_name??<span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{e.description}</TableCell>
                          <TableCell><span className={`font-bold text-sm ${e.direction==="in"?"text-green-600":"text-red-500"}`}>{e.direction==="in"?"+":"−"}{fmt(e.amount)}</span></TableCell>
                          <TableCell className="text-xs text-muted-foreground">{e.received_by}</TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent></Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};
export default CashPage;
