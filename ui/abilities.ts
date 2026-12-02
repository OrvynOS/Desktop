/**
 * What a new agent starts with. Every agent has every capability; its owner can turn off ones that
 * act. The ones that work without Copilot (email, paid jobs, running a node) are turned on later,
 * from the agent's page, where their settings can be checked first.
 * The mobile and desktop apps have the same copy of this file.
 */
export interface Capability {
  id: string;
  name: string;
  summary: string;
  start: "on" | "acts" | "asks";
  defaults: Record<string, unknown>;
}

/** A change to what a new agent starts with, as the API takes it. */
export interface Choice {
  id: string;
  on: boolean;
}

/** A capability that needs another one on. */
const NEEDS: Record<string, string> = { automation: "trader" };

export const isOn = (c: Capability, choices: Choice[]) => choices.find((x) => x.id === c.id)?.on ?? c.start !== "asks";

/** Turn one on or off, with what it needs or what needs it. Only changes are kept. */
export function setChoice(choices: Choice[], id: string, on: boolean): Choice[] {
  const ids = on ? [id, NEEDS[id]] : [id, ...Object.keys(NEEDS).filter((k) => NEEDS[k] === id)];
  return [...choices.filter((c) => !ids.includes(c.id)), ...(on ? [] : ids.map((x) => ({ id: x, on: false })))];
}

/** Percent of token income set aside as budgets for what's on. */
export const incomeShare = (all: Capability[], choices: Choice[]) =>
  all.reduce((sum, c) => sum + (isOn(c, choices) && typeof c.defaults.feeSharePct === "number" ? c.defaults.feeSharePct : 0), 0);

export function summary(all: Capability[], choices: Choice[]): string {
  const off = all.filter((c) => c.start !== "asks" && !isOn(c, choices)).map((c) => c.name);
  const share = incomeShare(all, choices);
  return `${off.length ? `Everything except ${off.join(", ")}` : "Everything"}. Copilot starts off.${share > 0 ? ` ${share}% of token income is set aside for budgets.` : ""}`;
}

export const CAPABILITIES_INTRO =
  "Your agent gets everything, so you don't need to change anything here. Copilot starts off, so it won't trade, pay or post until you turn Copilot on. Email replies, paid jobs and running a network node also start off: turn them on later from its page, after checking their settings. You can change limits there too.";
