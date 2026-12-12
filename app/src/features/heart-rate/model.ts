import { z } from "zod";

export const heartRateSources = ["PHONE", "WATCH", "MONITOR", "OTHER"] as const;
export type HeartRateSource = typeof heartRateSources[number];

export const heartRateForm = z.object({
  bpm: z.string()
    .trim()
    .transform(value => value.normalize("NFKC"))
    .pipe(z.string().regex(/^\d{1,3}$/))
    .transform(Number)
    .pipe(z.number().int().min(1).max(999)),
  source: z.enum(heartRateSources),
});

export type HeartRateInput = z.output<typeof heartRateForm>;
export type HeartRateRecord = HeartRateInput & { id: number; recordedAt: string };
