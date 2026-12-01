-- Uvoz bankovnih izvoda za kartice (PDF „Izvod za trgovca“).
--  * card_reports dobija podatke o transakciji (brend, prodajno mesto, kartica, autorizacija)
--    i jedinstveni ključ → isti izvod ne može da se uveze dvaput
--  * card_merchant_map pamti koje prodajno mesto (terminal „VIP 1“ ili aplikacija
--    „STAJICA-4588“) pripada kom vozaču, da se sledeći put popuni samo
-- Bezbedno za ponovno pokretanje.

ALTER TABLE public.card_reports
  ADD COLUMN IF NOT EXISTS brand          text,
  ADD COLUMN IF NOT EXISTS location_code  text,
  ADD COLUMN IF NOT EXISTS location_label text,
  ADD COLUMN IF NOT EXISTS card_mask      text,
  ADD COLUMN IF NOT EXISTS auth_code      text,
  ADD COLUMN IF NOT EXISTS statement_date date;

CREATE UNIQUE INDEX IF NOT EXISTS card_reports_tx_key
  ON public.card_reports (location_code, date, card_mask, auth_code, gross_amount)
  WHERE auth_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.card_merchant_map (
  location_code text PRIMARY KEY,           -- npr. CJRB, CKBE
  label         text NOT NULL,              -- STAJICA-4588 / VIP 1
  kind          text NOT NULL DEFAULT 'app' CHECK (kind IN ('app', 'terminal')),
  driver_id     uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  updated_by    text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.card_merchant_map ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow all" ON public.card_merchant_map;
CREATE POLICY "allow all" ON public.card_merchant_map FOR ALL TO public USING (true) WITH CHECK (true);
