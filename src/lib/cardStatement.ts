// Uvoz bankovnih izvoda za kartice („Izvod za trgovca na dan …“, PDF iz banke).
// Jedan PDF = jedan brend (Master/Visa/…) i više prodajnih mesta:
//   - „VIP 1“, „VIP 3“…            → POS terminal u vozilu
//   - „STAJICA-4588“ (PREZIME+inicijal-broj) → aplikacija na telefonu vozača
// Parser radi nad redovima teksta (isto za PDF iz pregledača i za test u node-u).

export interface CardTx {
  rb: number;
  date: string;          // datum transakcije (ISO)
  terminal: string;      // šifra terminala, npr. KBCJRB01
  card: string;          // maskirana kartica 5167****52646
  auth: string;          // broj autorizacije
  gross: number; fee: number; interest: number; net: number;
  locCode: string;       // prodajno mesto, npr. CJRB
  locLabel: string;      // STAJICA-4588 / VIP 1
}

export interface CardLocation { code: string; label: string; kind: "app" | "terminal"; txs: CardTx[] }

export interface CardStatement {
  fileName: string;
  statementDate: string | null;
  brand: string;
  locations: CardLocation[];
  txs: CardTx[];
  total: { count: number | null; gross: number; fee: number; net: number } | null;
  problems: string[];
}

const AMT = "-?[\\d.,]+";
const money = (s: string): number => {
  let t = s.trim();
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (t.includes(",")) t = /,\d{2}$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, "");
  return Number(t);
};
const iso = (d: string, m: string, y: string) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

// Terminal = „VIP 1“, „VIP 12“…; sve ostalo (PREZIME+inicijal-broj) je aplikacija vozača
export const locationKind = (label: string): "app" | "terminal" => (/^VIP\s*\d+/i.test(label.trim()) ? "terminal" : "app");

export function parseStatementLines(lines: string[], fileName = ""): CardStatement {
  const st: CardStatement = { fileName, statementDate: null, brand: "", locations: [], txs: [], total: null, problems: [] };
  let loc: CardLocation | null = null;
  const txRe = new RegExp(`^(\\d+)\\s+(\\d{1,2})\\.\\s*(\\d{1,2})\\.\\s*(\\d{4})\\.?\\s+(.*)$`);
  const totalRe = new RegExp(`^UKUPNO:\\s*(?:RSD\\s+)?(${AMT})\\s+(${AMT})\\s+(${AMT})\\s+(${AMT})`);
  let count: number | null = null;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if (!st.statementDate && (m = line.match(/na dan:\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i))) { st.statementDate = iso(m[1], m[2], m[3]); continue; }
    if (!st.brand && (m = line.match(/^Brand\s+(.+)$/i))) { st.brand = m[1].trim(); continue; }
    if ((m = line.match(/^Prodajno mesto:\s*(\S+)\s*(.*)$/i))) {
      const code = m[1].trim(), label = (m[2] || m[1]).trim();
      loc = st.locations.find(l => l.code === code) ?? null;
      if (!loc) { loc = { code, label, kind: locationKind(label), txs: [] }; st.locations.push(loc); }
      continue;
    }
    if ((m = line.match(/Ukupan broj transakcija:\s*(\d+)/i))) { count = Number(m[1]); continue; }
    if ((m = line.match(totalRe))) {
      st.total = { count, gross: money(m[1]), fee: money(m[2]), net: money(m[4]) };
      continue;
    }
    if (loc && (m = line.match(txRe))) {
      const rest = m[5].split(" ");
      if (rest.length < 6) continue;
      const amts = rest.slice(-4);
      if (!amts.every(a => new RegExp(`^${AMT}$`).test(a))) continue;
      const [terminal, card, ...authParts] = rest.slice(0, -4);
      const tx: CardTx = {
        rb: Number(m[1]), date: iso(m[2], m[3], m[4]), terminal: terminal ?? "", card: card ?? "", auth: authParts.join(" "),
        gross: money(amts[0]), fee: money(amts[1]), interest: money(amts[2]), net: money(amts[3]),
        locCode: loc.code, locLabel: loc.label,
      };
      loc.txs.push(tx); st.txs.push(tx);
    }
  }
  if (st.total && st.total.count == null) st.total.count = count;

  // Kontrole — da ništa ne promakne
  if (!st.brand) st.problems.push("Nije pronađen brend kartice (Master/Visa).");
  if (st.txs.length === 0) st.problems.push("Nije pronađena nijedna transakcija.");
  const sum = st.txs.reduce((a, t) => ({ g: a.g + t.gross, f: a.f + t.fee, n: a.n + t.net }), { g: 0, f: 0, n: 0 });
  if (st.total) {
    if (st.total.count != null && st.total.count !== st.txs.length) st.problems.push(`Broj transakcija: na izvodu ${st.total.count}, pročitano ${st.txs.length}.`);
    if (Math.abs(r2(sum.g) - st.total.gross) > 0.01) st.problems.push(`Ukupan iznos: na izvodu ${st.total.gross}, pročitano ${r2(sum.g)}.`);
    if (Math.abs(r2(sum.n) - st.total.net) > 0.01) st.problems.push(`Plaćeno: na izvodu ${st.total.net}, pročitano ${r2(sum.n)}.`);
  } else if (st.txs.length) st.problems.push("Nije pronađen red UKUPNO — proveri izvod ručno.");
  for (const t of st.txs) if (Math.abs(r2(t.gross - t.fee - t.interest) - t.net) > 0.01) st.problems.push(`Red ${t.rb} (${t.locLabel}): iznos − provizija ≠ plaćeno.`);
  return st;
}

// ── Vozač iz oznake aplikacije: „STAJICA-4588“ = STAJIĆ + A(leksa) ──
export const fold = (s: string) => s.toUpperCase()
  .replace(/Đ/g, "DJ").replace(/[ĆČ]/g, "C").replace(/Š/g, "S").replace(/Ž/g, "Z")
  .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z ]/g, " ").trim();

export function guessDriver<T extends { id: string; full_name: string; status?: string }>(label: string, drivers: T[]): T | null {
  const key = fold(label.split("-")[0]).replace(/\s+/g, "");
  if (!key) return null;
  const hits = drivers.filter(d => {
    const w = fold(d.full_name).split(/\s+/).filter(Boolean);
    for (let i = 0; i < w.length; i++) for (let j = 0; j < w.length; j++)
      if (i !== j && w[i] + w[j][0] === key) return true;
    return false;
  });
  const active = hits.filter(d => d.status !== "inactive");
  const pool = active.length ? active : hits;
  return pool.length === 1 ? pool[0] : null;
}

// ── PDF → redovi teksta (pdf.js, učitava se tek kad zatreba) ──
export async function extractPdfLines(data: ArrayBuffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data }).promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    out.push(...itemsToLines(tc.items as { str: string; transform: number[] }[]));
  }
  return out;
}

export function itemsToLines(items: { str: string; transform: number[] }[]): string[] {
  const rows: { y: number; parts: { x: number; s: string }[] }[] = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5];
    let row = rows.find(r => Math.abs(r.y - y) < 2.5);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.s.trim()).join(" "));
}
