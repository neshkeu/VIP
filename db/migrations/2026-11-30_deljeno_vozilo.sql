-- Deljeno vozilo: dva (ili više) operativna vozača se smenjuju po danima (npr. 1371).
--  * vehicle_drivers.weekdays = plan dana vozača (0=Ned, 1=Pon … 6=Sub)
--  * vehicle_day_driver       = ručno prebačen / zaključan dan (ko je stvarno vozio)
-- Svaki dan vozila pripada jednom vozaču → renta se nikad ne naplati dvaput.
-- Bezbedno za ponovno pokretanje.

ALTER TABLE public.vehicle_drivers ADD COLUMN IF NOT EXISTS weekdays smallint[];

CREATE TABLE IF NOT EXISTS public.vehicle_day_driver (
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  date       date NOT NULL,
  driver_id  uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  set_by     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vehicle_id, date)
);
CREATE INDEX IF NOT EXISTS vehicle_day_driver_driver_idx ON public.vehicle_day_driver(driver_id);

-- Pristup kao kod ostalih tabela aplikacije (zajednički PIN, aplikacija radi kao anon)
ALTER TABLE public.vehicle_day_driver ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow all" ON public.vehicle_day_driver;
CREATE POLICY "allow all" ON public.vehicle_day_driver FOR ALL TO public USING (true) WITH CHECK (true);
