import { useDriverRoles } from "@/hooks/useDriverRoles";
import { useApp } from "@/context/AppContext";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Loader2, CheckCircle2, Clock, CreditCard, Pencil, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { StatCard } from "@/components/StatCard";
import { DriverCombobox } from "@/components/DriverCombobox";
import { CardImportDialog } from "@/components/CardImportDialog";
import { fmtD, todayISO } from "@/lib/date";

function fmt(n: number) { return n.toLocaleString("sr-RS") + " RSD"; }

// ─── UNPAID GROUPED BY DRIVER ───────────────────────────────
function CardsUnpaidGrouped({ unpaid, drivers, onEdit, onDelete }: {
  unpaid: any[]; drivers: any[];
  onEdit: (r: any) => void;
  onDelete: (r: any) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const byDriver: Record<string, any[]> = {};
  for (const r of unpaid) {
    const k = r.driver_id ?? "none";
    (byDriver[k] ||= []).push(r);
  }
  const groups = Object.entries(byDriver)
    .map(([driverId, ents]) => {
      const driver = drivers.find(d => d.id === driverId);
      // FIFO: sortiraj po datumu ASC (starije prvo)
      const sortedEnts = [...ents].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      const available = sortedEnts.reduce((s, e) => s + (e.net_amount - (e.paid_amount || 0)), 0);
      return { driverId, driver, ents: sortedEnts, available, count: sortedEnts.length };
    })
    .sort((a, b) => (a.driver?.full_name ?? "—").localeCompare(b.driver?.full_name ?? "—"));

  if (groups.length === 0)
    return <Card><CardContent className="py-10 text-center text-muted-foreground">Nema neisplaćenih izvoda</CardContent></Card>;

  return (
    <div className="space-y-2">
      {groups.map(g => {
        const isOpen = expanded[g.driverId] ?? false;
        return (
          <Card key={g.driverId} className="overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 hover:bg-muted/30 cursor-pointer border-l-4 border-l-orange-400"
              onClick={() => setExpanded(prev => ({...prev, [g.driverId]: !isOpen}))}>
              <div className="flex items-center gap-2">
                {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground"/> : <ChevronRight className="h-4 w-4 text-muted-foreground"/>}
                <span className="font-semibold text-sm">{g.driver?.full_name ?? "— (bez vozača)"}</span>
                <Badge variant="secondary" className="text-xs">{g.count} {g.count === 1 ? "izvod" : "izvoda"}</Badge>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Raspoloživo</p>
                <p className="font-bold text-sm text-orange-600">{fmt(g.available)}</p>
              </div>
            </div>
            {isOpen && (
              <div className="border-t overflow-x-auto">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Kartica</TableHead>
                    <TableHead>Datum</TableHead>
                    <TableHead>Iznos</TableHead>
                    <TableHead>Provizija</TableHead>
                    <TableHead>Za uplatu</TableHead>
                    <TableHead>Raspoloživo</TableHead>
                    <TableHead className="text-right">Akcije</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {g.ents.map(r => {
                      const paid = r.paid_amount || 0;
                      const remaining = r.net_amount - paid;
                      return (
                        <TableRow key={r.id}>
                          <TableCell>
                            {r.card_type && r.card_type !== "—"
                              ? <Badge variant="outline" className="text-xs">{r.card_type}</Badge>
                              : <span className="text-muted-foreground text-xs">—</span>}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{fmtD(r.date)}</TableCell>
                          <TableCell>{fmt(r.gross_amount)}</TableCell>
                          <TableCell className="text-red-500">−{fmt(r.deduction_amount)} ({r.deduction_pct}%)</TableCell>
                          <TableCell className="font-bold text-muted-foreground">{fmt(r.net_amount)}</TableCell>
                          <TableCell className={`font-bold ${remaining <= 0 ? "text-gray-400" : "text-green-600"}`}>
                            {fmt(remaining)}
                            {paid > 0 && <span className="text-[10px] text-blue-600 ml-1">(isplaćeno {fmt(paid)})</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-0.5">
                              <Button size="icon" variant="ghost" className="h-8 w-8" title="Uredi" onClick={() => onEdit(r)}><Pencil className="h-4 w-4"/></Button>
                              <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" title="Obriši" onClick={() => onDelete(r)}><Trash2 className="h-4 w-4"/></Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

const CardsPage = () => {
  const { drivers, vehicles, displayName } = useApp();
  const { isOperativni, operativeVehicleId } = useDriverRoles();
  const { cardReports: reports, addCard: addReport, updateCard, deleteCard, loading } = useApp();

  const PAYMENT_METHODS = [
    { value: "kartica",    label: "Kartica" },
    { value: "terminal1",  label: "Terminal 1" },
    { value: "terminal2",  label: "Terminal 2" },
    { value: "aplikacija", label: "Aplikacija" },
  ];

  const todayStr = todayISO();
  type TxRow = { gross: string; provizija: string; date: string };
  const newRow = (date = todayStr): TxRow => ({ gross: "", provizija: "", date });

  const [addOpen, setAddOpen]     = useState(false);
  const [driverId, setDriverId]   = useState("none");
  const [vehicleId, setVehicleId] = useState("none");
  const [cardType, setCardType]   = useState("");
  const [paymentMethod, setPaymentMethod] = useState("kartica");
  const [rows, setRows]           = useState<TxRow[]>([newRow()]);
  const [notes, setNotes]         = useState("");
  const [saving, setSaving]       = useState(false);


  // Edit state
  const [editId, setEditId]       = useState<string | null>(null);
  const [editGross, setEditGross] = useState("");
  const [editProv, setEditProv]   = useState("");
  const [editDate, setEditDate]   = useState("");
  const [editNotes, setEditNotes] = useState("");

  const reset = () => {
    setDriverId("none"); setVehicleId("none"); setCardType(""); setPaymentMethod("kartica");
    setRows([newRow()]); setNotes("");
  };

  // Validni redovi (imaju iznos i proviziju) + zbirni pregled
  const validRows = rows.filter(r => r.gross !== "" && r.provizija !== "");
  const sumGross = validRows.reduce((s, r) => s + (Number(r.gross) || 0), 0);
  const sumProv  = validRows.reduce((s, r) => s + (Number(r.provizija) || 0), 0);
  const sumNet   = sumGross - sumProv;

  const unpaid = reports.filter(r => !r.paid_out);
  const paid   = reports.filter(r => r.paid_out);
  const totalNet = unpaid.reduce((s, r) => s + r.net_amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-display font-bold">Kartice</h1>
          <p className="text-muted-foreground text-sm">POS izvodi — uvezi PDF izvode iz banke ili unesi ručno</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <CardImportDialog />
        <Dialog open={addOpen} onOpenChange={v => { setAddOpen(v); if (!v) reset(); }}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Novi izvod</Button></DialogTrigger>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Unesi kartica izvod</DialogTitle>
              <DialogDescription>Unesi iznos transakcije i proviziju — za uplatu se računa automatski</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-3">
              <div className="grid gap-1.5">
                <Label>Vozač</Label>
                <DriverCombobox
                  value={driverId === "none" ? "" : driverId}
                  onChange={v => {
                    setDriverId(v);
                    const d = drivers.find(dr => dr.id === v);
                    const veh = vehicles.find(ve => ve.id === (d ? operativeVehicleId(d) : null));
                    if (veh) setVehicleId(veh.id);
                  }}
                  options={drivers
                    .filter(d => isOperativni(d) && d.status === "active")
                    .sort((a, b) => a.full_name.localeCompare(b.full_name))
                    .map(d => {
                      const veh = vehicles.find(v => v.id === operativeVehicleId(d));
                      return { value: d.id, label: d.full_name, sublabel: veh ? `${veh.brand} ${veh.model} (${veh.taxi_license_number || "?"})` : "bez vozila" };
                    })}
                />
              </div>
              {/* Način plaćanja + tip kartice — važe za ceo izvod */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Način plaćanja</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Tip kartice (opciono)</Label>
                  <Input placeholder="Visa, Master..." value={cardType} onChange={e => setCardType(e.target.value)} />
                </div>
              </div>

              {/* Transakcije — više redova (jedan izvod može pokriti više dana) */}
              <div className="grid gap-1.5">
                <Label>Transakcije sa izvoda</Label>
                <div className="space-y-2">
                  {rows.map((r, i) => {
                    const g = Number(r.gross) || 0;
                    const p = Number(r.provizija) || 0;
                    return (
                      <div key={i} className="rounded-lg border p-2.5 space-y-2 bg-muted/20">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground">Transakcija {i + 1}</span>
                          {rows.length > 1 && (
                            <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive hover:text-destructive" title="Ukloni"
                              onClick={() => setRows(rows.filter((_, idx) => idx !== i))}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="grid gap-1">
                            <Label className="text-xs">Iznos (RSD)</Label>
                            <Input type="number" placeholder="3000" value={r.gross}
                              onChange={e => setRows(rows.map((x, idx) => idx === i ? { ...x, gross: e.target.value } : x))} />
                          </div>
                          <div className="grid gap-1">
                            <Label className="text-xs">Provizija (RSD)</Label>
                            <Input type="number" step="0.01" placeholder="45" value={r.provizija}
                              onChange={e => setRows(rows.map((x, idx) => idx === i ? { ...x, provizija: e.target.value } : x))} />
                          </div>
                          <div className="grid gap-1">
                            <Label className="text-xs">Datum</Label>
                            <Input type="date" value={r.date}
                              onChange={e => setRows(rows.map((x, idx) => idx === i ? { ...x, date: e.target.value } : x))} />
                          </div>
                        </div>
                        {g > 0 && (
                          <p className="text-xs text-muted-foreground">
                            Za uplatu: <span className="font-semibold text-green-600">{fmt(g - p)}</span>
                            <span className="ml-1">({((p / g) * 100).toFixed(2)}%)</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                <Button type="button" variant="outline" size="sm" className="mt-1"
                  onClick={() => setRows([...rows, newRow(rows[rows.length - 1]?.date ?? todayStr)])}>
                  <Plus className="h-4 w-4 mr-1" />Dodaj transakciju
                </Button>
              </div>

              {validRows.length > 0 && (
                <div className="rounded-lg bg-muted/40 p-3 grid grid-cols-3 gap-2 text-center text-sm">
                  <div><p className="text-xs text-muted-foreground">Ukupno ({validRows.length})</p><p className="font-semibold">{fmt(sumGross)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Provizija</p><p className="font-semibold text-red-500">−{fmt(sumProv)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Za uplatu</p><p className="font-bold text-green-600">{fmt(sumNet)}</p></div>
                </div>
              )}
              <div className="grid gap-1.5"><Label>Napomena</Label><Input value={notes} onChange={e => setNotes(e.target.value)} /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAddOpen(false)}>Otkazi</Button>
              <Button
                disabled={driverId === "none" || validRows.length === 0 || saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const paymentLabel = PAYMENT_METHODS.find(m => m.value === paymentMethod)?.label ?? paymentMethod;
                    const combinedType = cardType ? `${paymentLabel} · ${cardType}` : paymentLabel;
                    for (const r of validRows) {
                      const g = Number(r.gross) || 0;
                      const p = Number(r.provizija) || 0;
                      const pct = g > 0 ? Number(((p / g) * 100).toFixed(2)) : 0;
                      await addReport({
                        driver_id: driverId,
                        vehicle_id: vehicleId === "none" ? null : vehicleId,
                        card_type: combinedType,
                        gross_amount: g,
                        deduction_pct: pct,
                        deduction_amount: p,
                        net_amount: g - p,
                        date: r.date,
                        period_from: r.date,
                        period_to: r.date,
                        paid_out: false,
                        received_by: "",
                        notes,
                      });
                    }
                    toast.success(validRows.length > 1 ? `${validRows.length} transakcije unete` : "Kartica izvod unesen");
                    setAddOpen(false);
                    reset();
                  } catch (e) {
                    toast.error("Greška: " + (e instanceof Error ? e.message : String(e)));
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Sačuvaj
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Za isplatu" value={fmt(totalNet)} icon={CreditCard} />
        <StatCard title="Neisplaćenih" value={unpaid.length} icon={Clock} />
        <StatCard title="Isplaćenih" value={paid.length} icon={CheckCircle2} />
      </div>

      {/* Edit dialog */}
      <Dialog open={editId !== null} onOpenChange={v => { if (!v) setEditId(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Uredi izvod</DialogTitle>
            <DialogDescription>Ispravi iznos, proviziju ili datum</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Iznos transakcije (RSD)</Label>
                <Input type="number" value={editGross} onChange={e => setEditGross(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Provizija (RSD)</Label>
                <Input type="number" step="0.01" value={editProv} onChange={e => setEditProv(e.target.value)} />
              </div>
            </div>
            {Number(editGross) > 0 && (
              <div className="rounded-lg bg-muted/40 p-3 grid grid-cols-3 gap-2 text-center text-sm">
                <div><p className="text-xs text-muted-foreground">Iznos</p><p className="font-semibold">{fmt(Number(editGross))}</p></div>
                <div><p className="text-xs text-muted-foreground">Provizija</p><p className="font-semibold text-red-500">−{fmt(Number(editProv) || 0)}</p></div>
                <div><p className="text-xs text-muted-foreground">Za uplatu</p><p className="font-bold text-green-600">{fmt(Number(editGross) - (Number(editProv) || 0))}</p></div>
              </div>
            )}
            <div className="grid gap-1.5"><Label>Datum</Label><Input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>Napomena</Label><Input value={editNotes} onChange={e => setEditNotes(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditId(null)}>Otkazi</Button>
            <Button
              disabled={!editGross || !editProv || saving}
              onClick={async () => {
                if (!editId) return;
                setSaving(true);
                try {
                  const g = Number(editGross);
                  const p = Number(editProv);
                  const pct = g > 0 ? Number(((p / g) * 100).toFixed(2)) : 0;
                  await updateCard(editId, {
                    gross_amount: g,
                    deduction_amount: p,
                    deduction_pct: pct,
                    net_amount: g - p,
                    date: editDate,
                    period_from: editDate,
                    period_to: editDate,
                    notes: editNotes,
                  });
                  toast.success("Izvod ažuriran");
                  setEditId(null);
                } catch (e) {
                  toast.error("Greška: " + (e instanceof Error ? e.message : String(e)));
                } finally { setSaving(false); }
              }}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Sačuvaj
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {loading ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <Tabs defaultValue="unpaid">
          <TabsList>
            <TabsTrigger value="unpaid">Za isplatu <Badge variant="destructive" className="ml-2 text-xs">{unpaid.length}</Badge></TabsTrigger>
            <TabsTrigger value="paid">Isplaćeno</TabsTrigger>
          </TabsList>

          {/* NEISPLAĆENO — grupisano po vozaču */}
          <TabsContent value="unpaid" className="mt-4">
            <CardsUnpaidGrouped
              unpaid={unpaid}
              drivers={drivers}
              onEdit={(r) => {
                setEditId(r.id);
                setEditGross(String(r.gross_amount));
                setEditProv(String(r.deduction_amount));
                setEditDate(r.date);
                setEditNotes(r.notes ?? "");
              }}
              onDelete={async (r) => {
                if (!confirm(`Obrisati izvod od ${fmt(r.gross_amount)} (${fmtD(r.date)})?`)) return;
                try { await deleteCard(r.id); toast.success("Obrisano"); }
                catch (e) { toast.error("Greška: " + (e instanceof Error ? e.message : String(e))); }
              }}
            />
          </TabsContent>

          {/* ISPLAĆENO — flat tabela (istorija) */}
          <TabsContent value="paid" className="mt-4">
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vozač</TableHead>
                      <TableHead>Kartica</TableHead>
                      <TableHead>Datum</TableHead>
                      <TableHead>Iznos</TableHead>
                      <TableHead>Provizija</TableHead>
                      <TableHead>Za uplatu</TableHead>
                      <TableHead>Osnov</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paid.length === 0
                      ? <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">Nema podataka</TableCell></TableRow>
                      : paid.map(r => {
                          const driver = drivers.find(d => d.id === r.driver_id);
                          const basis = r.payment_basis;
                          const basisStyle = basis === "u kešu" ? "bg-orange-50 text-orange-700 border-orange-200"
                                           : basis === "kroz obračun" ? "bg-blue-50 text-blue-700 border-blue-200"
                                           : basis === "kombinovano" ? "bg-purple-50 text-purple-700 border-purple-200"
                                           : "bg-gray-50 text-gray-500 border-gray-200";
                          return (
                            <TableRow key={r.id}>
                              <TableCell className="font-medium">{driver?.full_name ?? "—"}</TableCell>
                              <TableCell>
                                {r.card_type && r.card_type !== "—"
                                  ? <Badge variant="outline" className="text-xs">{r.card_type}</Badge>
                                  : <span className="text-muted-foreground text-xs">—</span>}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">{fmtD(r.date)}</TableCell>
                              <TableCell>{fmt(r.gross_amount)}</TableCell>
                              <TableCell className="text-red-500">−{fmt(r.deduction_amount)} ({r.deduction_pct}%)</TableCell>
                              <TableCell className="font-bold text-green-600">{fmt(r.net_amount)}</TableCell>
                              <TableCell><Badge variant="outline" className={`text-xs ${basisStyle}`}>{basis ?? "—"}</Badge></TableCell>
                              <TableCell><Badge variant="default" className="text-xs">Isplaćeno — {r.received_by}</Badge></TableCell>
                            </TableRow>
                          );
                        })
                    }
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};

export default CardsPage;
