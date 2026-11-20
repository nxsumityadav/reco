import { Loading03Icon, Location01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Combobox, type ComboOption } from "@/components/combobox";
import { Icon } from "@/components/icon";
import { Label } from "@/components/ui/label";
import { errorText, native } from "@/lib/native";
import { loadPlaces, nearestCity, type IndiaPlaces } from "@/lib/places";

/**
 * State, then city: the city opens once a state is picked. "Use my location" asks macOS once and
 * fills both from the nearest city.
 */
export function PlacePicker({
  state,
  city,
  onChange,
  onPin,
}: {
  state: string;
  city: string;
  onChange: (next: { state: string; city: string }) => void;
  /** "Use my location" found the PIN code too. */
  onPin?: (pin: string) => void;
}) {
  const [data, setData] = useState<IndiaPlaces | null>(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    void loadPlaces().then(setData);
  }, []);

  const states = useMemo<ComboOption[]>(() => (data?.states ?? []).map((s) => ({ value: s.name })), [data]);
  const cities = useMemo<ComboOption[]>(() => {
    if (!data) return [];
    const inState = data.states.find((s) => s.name === state);
    if (inState) return inState.cities.map(([name]) => ({ value: name }));
    return data.states.flatMap((s) => s.cities.map(([name]) => ({ value: name, hint: s.name })));
  }, [data, state]);

  const locate = async () => {
    setLocating(true);
    try {
      const [lat, lon, pin] = await native.locate();
      const places = data ?? (await loadPlaces());
      const near = nearestCity(places, lat, lon);
      if (!near || near.km > 120) throw new Error("Your location doesn't look like it's in India. Pick your state and city instead.");
      onChange({ state: near.state, city: near.city });
      if (pin && onPin) onPin(pin);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="pp-state" className="text-[13px]">State</Label>
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-primary transition-opacity hover:opacity-80 disabled:opacity-60"
          >
            <Icon icon={locating ? Loading03Icon : Location01Icon} className={locating ? "size-3.5 animate-spin" : "size-3.5"} />
            {locating ? "Finding you" : "Use my location"}
          </button>
        </div>
        <Combobox
          id="pp-state"
          value={state}
          options={states}
          placeholder={data ? "Search states" : "Loading…"}
          disabled={!data}
          onChange={(v) => onChange({ state: v, city: v === state ? city : "" })}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pp-city" className="text-[13px]">City</Label>
        <Combobox
          id="pp-city"
          value={city}
          options={cities}
          allowCustom
          placeholder={state ? `Search cities in ${state}` : "Pick a state first"}
          disabled={!data || !state}
          onChange={(v, o) => onChange({ state: o?.hint ?? state, city: v })}
        />
      </div>
    </div>
  );
}
