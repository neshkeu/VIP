-- Digitalni vaučeri (QR): marketing izdaje, stranka dobija jednokratni link,
-- vozač skenira u svojoj aplikaciji (/vozac), Kasa isplaćuje kroz obračun.
-- Bezbedno za ponovno pokretanje.

CREATE TABLE IF NOT EXISTS public.digital_vouchers (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               text NOT NULL UNIQUE,                 -- kratka oznaka za ljude, npr. VIP-7K3Q9M
  token              text NOT NULL UNIQUE,                 -- tajni deo linka (32 hex)
  amount             numeric NOT NULL CHECK (amount > 0),
  campaign           text,
  recipient          text,                                 -- kome je dat (ime/telefon), opciono
  note               text,
  expires_at         date,
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active','redeemed','paid','cancelled')),
  created_by         text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  redeemed_at        timestamptz,
  redeemed_by        uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  paid_at            timestamptz,
  paid_cash_entry_id uuid,
  cancelled_at       timestamptz
);
CREATE INDEX IF NOT EXISTS digital_vouchers_status_idx ON public.digital_vouchers(status);
CREATE INDEX IF NOT EXISTS digital_vouchers_redeemed_by_idx ON public.digital_vouchers(redeemed_by);

-- Lični kod vozača za njegovu aplikaciju (link /vozac?k=KOD)
ALTER TABLE public.drivers ADD COLUMN IF NOT EXISTS portal_code text;
CREATE UNIQUE INDEX IF NOT EXISTS drivers_portal_code_key ON public.drivers(portal_code) WHERE portal_code IS NOT NULL;

-- Javni prikaz vaučera stranci (bez ličnih podataka)
CREATE OR REPLACE FUNCTION public.voucher_public(p_token text)
RETURNS TABLE(code text, amount numeric, status text, expires_at date, campaign text, redeemed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.code, v.amount,
         CASE WHEN v.status = 'active' AND v.expires_at IS NOT NULL AND v.expires_at < current_date THEN 'expired' ELSE v.status END,
         v.expires_at, v.campaign, v.redeemed_at
  FROM public.digital_vouchers v WHERE v.token = p_token;
$$;

-- Prijava vozača u njegovu aplikaciju
CREATE OR REPLACE FUNCTION public.driver_portal_login(p_code text)
RETURNS TABLE(driver_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, d.full_name FROM public.drivers d
  WHERE d.portal_code = upper(trim(p_code)) AND d.status = 'active';
$$;

-- Jednokratno iskorišćenje: samo aktivan vaučer kojem nije istekao rok, atomski (drugi put ne prolazi)
CREATE OR REPLACE FUNCTION public.voucher_redeem(p_token text, p_driver_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE drv record; v record;
BEGIN
  SELECT id, full_name INTO drv FROM public.drivers WHERE portal_code = upper(trim(p_driver_code)) AND status = 'active';
  IF drv.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'driver'); END IF;

  UPDATE public.digital_vouchers SET status = 'redeemed', redeemed_at = now(), redeemed_by = drv.id
   WHERE token = p_token AND status = 'active' AND (expires_at IS NULL OR expires_at >= current_date)
  RETURNING code, amount INTO v;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'code', v.code, 'amount', v.amount, 'driver', drv.full_name);
  END IF;

  SELECT d.code, d.amount, d.status, d.expires_at, d.redeemed_at, dr.full_name AS by_name INTO v
    FROM public.digital_vouchers d LEFT JOIN public.drivers dr ON dr.id = d.redeemed_by WHERE d.token = p_token;
  IF v.code IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;
  IF v.status = 'cancelled' THEN RETURN jsonb_build_object('ok', false, 'reason', 'cancelled', 'code', v.code); END IF;
  IF v.status IN ('redeemed', 'paid') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'used', 'code', v.code, 'redeemed_at', v.redeemed_at, 'by', v.by_name);
  END IF;
  RETURN jsonb_build_object('ok', false, 'reason', 'expired', 'code', v.code, 'expires_at', v.expires_at);
END $$;

-- Vaučeri koje je vozač skenirao (za njegovu aplikaciju)
CREATE OR REPLACE FUNCTION public.driver_vouchers(p_driver_code text)
RETURNS TABLE(code text, amount numeric, status text, redeemed_at timestamptz, paid_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.code, v.amount, v.status, v.redeemed_at, v.paid_at
  FROM public.digital_vouchers v JOIN public.drivers d ON d.id = v.redeemed_by
  WHERE d.portal_code = upper(trim(p_driver_code)) AND d.status = 'active'
    AND v.redeemed_at > now() - interval '60 days'
  ORDER BY v.redeemed_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.voucher_public(text), public.driver_portal_login(text),
  public.voucher_redeem(text, text), public.driver_vouchers(text) TO anon, authenticated;

-- Pristup kao kod ostalih tabela aplikacije (prijava je zajednički PIN, aplikacija radi kao anon).
-- Jednokratnost i dalje čuva voucher_redeem (atomski UPDATE samo aktivnog vaučera).
ALTER TABLE public.digital_vouchers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow all" ON public.digital_vouchers;
CREATE POLICY "allow all" ON public.digital_vouchers FOR ALL TO public USING (true) WITH CHECK (true);
