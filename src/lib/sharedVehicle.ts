import { supabase } from "@/lib/supabase";
import type { VehicleDriver } from "@/hooks/useVehicleDrivers";

// Deljeno vozilo: dva (ili više) operativna vozača se smenjuju po danima.
// Svaki dan vozila pripada JEDNOM vozaču — po planu (weekdays na vezi), osim ako je
// u obračunu ručno prebačen (vehicle_day_driver). Renta se tako nikad ne naplati dvaput.

export const WEEKDAYS_SR = ["Ned", "Pon", "Uto", "Sre", "Čet", "Pet", "Sub"];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];   // prikaz od ponedeljka

export const isSharedVehicle = (links: VehicleDriver[], vehicleId: string | null | undefined) =>
  !!vehicleId && links.filter(l => l.vehicle_id === vehicleId && l.role === "operativni").length >= 2
  && links.some(l => l.vehicle_id === vehicleId && l.role === "operativni" && (l.weekdays?.length ?? 0) > 0);

// Čiji je dan: ručno prebačen → taj vozač; inače po planu; ako niko nema taj dan u planu → null
export function ownerOfDay(links: VehicleDriver[], vehicleId: string, date: string, overrides: Record<string, string>): string | null {
  if (overrides[date]) return overrides[date];
  const dow = new Date(date + "T00:00:00").getDay();
  return links.find(l => l.vehicle_id === vehicleId && l.role === "operativni" && l.weekdays?.includes(dow))?.driver_id ?? null;
}

export async function loadDayOwners(vehicleId: string): Promise<Record<string, string>> {
  const { data } = await supabase.from("vehicle_day_driver").select("date, driver_id").eq("vehicle_id", vehicleId);
  return Object.fromEntries((data ?? []).map((r: { date: string; driver_id: string }) => [r.date, r.driver_id]));
}

export async function setDayOwner(vehicleId: string, date: string, driverId: string, by: string) {
  const { error } = await supabase.from("vehicle_day_driver")
    .upsert({ vehicle_id: vehicleId, date, driver_id: driverId, set_by: by }, { onConflict: "vehicle_id,date" });
  if (error) throw error;
}
