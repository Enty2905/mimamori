import { z } from "zod";

export const heartRateSources = ["PHONE", "WATCH", "MONITOR", "OTHER"] as const;
export type HeartRateSource = typeof heartRateSources[number];

const optionalInt = (min: number, max: number) =>
  z.string()
    .trim()
    .transform(value => value.normalize("NFKC"))
    .refine(v => v === "" || /^\d{1,3}$/.test(v), { message: "INVALID_BP" })
    .transform(v => (v === "" ? undefined : Number(v)))
    .refine(v => v === undefined || (Number.isInteger(v) && v >= min && v <= max), { message: "INVALID_BP" });

export const heartRateForm = z.object({
  bpm: z.string()
    .trim()
    .transform(value => value.normalize("NFKC"))
    .pipe(z.string().regex(/^\d{1,3}$/))
    .transform(Number)
    .pipe(z.number().int().min(1).max(999)),
  systolic: optionalInt(40, 300).optional(),
  diastolic: optionalInt(20, 200).optional(),
  source: z.enum(heartRateSources),
});

export type HeartRateInput = z.output<typeof heartRateForm>;
export type HeartRateRecord = HeartRateInput & { id: number; recordedAt: string };
