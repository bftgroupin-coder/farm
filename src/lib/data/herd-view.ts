import "server-only";
import { STAGE_TONE } from "@/components/calf-section";
import { milkText, shedNames } from "@/components/cow-page";
import { listCows, listVaccinations } from "@/lib/data/cows";
import { ageFrom, todayISO } from "@/lib/dates";
import { CALF_STAGE_LABEL, cowPrice, cowStatus, currentPregnancy, OPEN_CALF_STAGES } from "@/lib/farm";
import type { HerdView } from "@/lib/queries/cows";

/** The herd list as the Cows page and /api/cows serve it: every cow, with status and age worked out for today. */
export async function herdView(): Promise<HerdView> {
  const [cows, vaccinations] = await Promise.all([listCows(), listVaccinations()]);
  const today = todayISO();
  return {
    rows: cows.map((cow) => {
      const stage = currentPregnancy(cow)?.stage;
      return {
        id: cow.id,
        tag: cow.tag,
        name: cow.name,
        breed: cow.breed,
        shed: cow.shed,
        age: ageFrom(cow.birthDate, today),
        status: cowStatus(cow, vaccinations, today),
        calf: stage && OPEN_CALF_STAGES.includes(stage) ? { label: CALF_STAGE_LABEL[stage], tone: STAGE_TONE[stage] } : null,
        milk: milkText(cow),
        price: cowPrice(cow) ?? null,
      };
    }),
    sheds: shedNames(cows),
    milking: cows.filter((c) => c.lactation === "Milking").length,
    dry: cows.filter((c) => c.lactation === "Dry").length,
  };
}
