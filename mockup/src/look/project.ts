import type { ProjectType } from "../content/types";

/** A run under way, or one that stopped, with its share done. */
export interface Job { name: string; share: number; stopped?: boolean }
/** What a sample project holds. The shell and every screen read a count from here alone. All of it is invented. */
export interface Held {
  dates: string[];
  labels: number;
  runs: number;
  models: number;
  results: string[];
  /** How many images each date has, where a screen names it. */
  perDate?: number;
  /** What waits for a person, which the bell counts. */
  waiting: number;
  job?: Job;
}
/** The percent of the field counted when the last run stopped. */
export const STOPPED = 58;
export const HELD: Record<ProjectType, Held> = {
  states: { dates: ["Feb 11", "Mar 2", "Mar 9", "Mar 18", "Mar 24"], labels: 358, runs: 3, models: 2, results: ["5% date"], waiting: 2, job: { name: "Run 3, epoch 22 of 30", share: 22 / 30 } },
  sizes: { dates: ["Sep 25", "Oct 3", "Oct 11", "Oct 16"], labels: 1080, runs: 2, models: 2, results: ["Diameter"], waiting: 1 },
  mosaic: { dates: ["Apr 22", "Jun 18", "Sep 14"], labels: 530, runs: 2, models: 2, results: ["Trees standing", "Plant height"], perDate: 428, waiting: 5, job: { name: `Inference, stopped at ${STOPPED}%`, share: STOPPED / 100, stopped: true } },
  rating: { dates: ["Mar 9"], labels: 240, runs: 0, models: 0, results: [], waiting: 1 },
};
