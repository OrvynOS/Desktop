/**
 * Create an agent, as a panel: the same guided steps as Orvyn on the web and on mobile. Start
 * from a template, name it, choose a token (or none), a brain (Orvyn AI in one click, or your own
 * key), its behaviour and capabilities, then review and create. The draft is kept on this computer.
 */
import { api, h } from "./bridge";
import { icon } from "./icons";
import { TEMPLATES, type AgentTemplate } from "./agentTemplates";

const ROOT = "orvyn.cash";
const NAME_MAX = 32;
const DRAFT_KEY = "orvyn.create.draft.v1";

const STEPS = [
  { id: "start", title: "Start", hint: "What the agent is for" },
  { id: "identity", title: "Identity", hint: "Name, ticker, logo and public page" },
  { id: "token", title: "Token", hint: "Launch a token, or not yet" },
  { id: "brain", title: "Brain", hint: "The AI it thinks with" },
  { id: "behaviour", title: "Behaviour", hint: "Persona, strategy and hosting" },
  { id: "capabilities", title: "Capabilities", hint: "What it can do" },
  { id: "review", title: "Review", hint: "Check everything, then create" },
] as const;
type StepId = (typeof STEPS)[number]["id"];
type Launchpad = "fourmeme" | "flap" | "none";

interface Tax {
  feeRate: 1 | 3 | 5 | 10;
  recipientRate: number;
  burnRate: number;
  divideRate: number;
  liquidityRate: number;
  minSharing: number;
}
interface Draft {
  template: string | null;
  name: string;
  symbol: string;
  handle: string;
  handleEdited: boolean;
  description: string;
  icon: string | null;
  website: string;
  twitter: string;
  telegram: string;
  launchpad: Launchpad;
  tax: Tax;
  persona: string;
  strategy: string;
  billingMode: "manual" | "autopay";
  minHolding: number;
  chatPerHour: number;
  autopilotInterval: number;
  plugins: { id: string; config: Record<string, unknown> }[];
}
interface Plugin {
  id: string;
  name: string;
  category: "capability" | "data" | "knowledge";
  summary: string;
  defaults: Record<string, unknown>;
  thirdParty: unknown;
}
interface OrvynModel {
  id: string;
  name: string;
  maker: string;
  inputPerMillion?: number;
  outputPerMillion?: number;
  tools?: boolean;
  soon?: boolean;
}
interface Provider {
  id: string;
  label: string;
  preferredModel: string | null;
}
interface AiChoice {
  provider: string;
  model: string;
  apiKey: string;
}

const EMPTY: Draft = {
  template: null,
  name: "",
  symbol: "",
  handle: "",
  handleEdited: false,
  description: "",
  icon: null,
  website: "",
  twitter: "",
  telegram: "",
  launchpad: "fourmeme",
  tax: { feeRate: 1, recipientRate: 100, burnRate: 0, divideRate: 0, liquidityRate: 0, minSharing: 100_000 },
  persona: "",
  strategy: "",
  billingMode: "manual",
  minHolding: 1,
  chatPerHour: 20,
  autopilotInterval: 60,
  plugins: [],
};

function taxError(tax: Tax) {
  const parts = [tax.recipientRate, tax.burnRate, tax.divideRate, tax.liquidityRate];
  if (!parts.every((v) => Number.isInteger(v) && v >= 0 && v <= 100)) return "Tax shares are whole percentages from 0 to 100.";
  if (parts.reduce((a, b) => a + b, 0) !== 100) return "The tax split must add up to 100%.";
  if (tax.recipientRate === 0) return "Part of the tax must go to the agent: that's its income.";
  return null;
}

const isUrl = (v: string) => !v || /^https?:\/\/\S+\.\S+/.test(v);

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Draft>) } : null;
  } catch {
    return null;
  }
}

/** Open the create panel. Resolves with the new agent's id, or null if closed. */
export function open(): Promise<string | null> {
  return new Promise((resolve) => {
    let d: Draft = { ...EMPTY };
    let step: StepId = "start";
    let restored = false;
    let ai: AiChoice | null = null;
    let catalog: Plugin[] = [];
    let handleStatus: { available: boolean; reason: string | null } | null = null;
    let error: string | null = null;
    let creating = false;
    // The Brain step's own state.
    let brainMode: "orvyn" | "own" = "orvyn";
    let models: OrvynModel[] = [];
    let model = "";
    let balance: number | null = null;
    let providers: Provider[] = [];
    let provider = "anthropic";
    let ownKey = "";
    let ownModels: string[] | null = null;
    let busy = false;

    const saved = readDraft();
    if (saved && (saved.template || saved.name)) {
      d = saved;
      restored = true;
      step = saved.template ? "identity" : "start";
    }
    const persist = () => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
      } catch {
        try {
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, icon: null }));
        } catch {
          // storage full: the draft just isn't kept
        }
      }
    };
    const set = <K extends keyof Draft>(k: K, v: Draft[K], redraw = false) => {
      d = { ...d, [k]: v };
      persist();
      if (redraw) draw();
      else drawSide();
    };

    void api.create.public<Plugin[]>("/api/bliss").then((r) => {
      if (r.ok && Array.isArray(r.data)) catalog = r.data.filter((p) => !p.thirdParty);
      if (step === "capabilities") draw();
    });
    void api.create.public<{ models: OrvynModel[]; defaultModel: string }>("/api/inference/models").then((r) => {
      if (r.ok && r.data) {
        models = r.data.models.filter((m) => !m.soon && m.tools !== false);
        model = model || r.data.defaultModel;
      }
      if (step === "brain") draw();
    });
    void api.create.vyn<{ model: string }>("/inference/default").then((r) => {
      if (r.ok && r.data && !ai) model = r.data.model;
    });
    void api.create.vyn<{ usd: number }>("/credits").then((r) => {
      if (r.ok && r.data) balance = r.data.usd;
    });
    void api.create.public<Provider[]>("/api/ai/providers").then((r) => {
      if (r.ok && Array.isArray(r.data)) providers = r.data.filter((p) => p.id !== "orvyn");
    });

    const index = () => STEPS.findIndex((s) => s.id === step);
    const template = () => TEMPLATES.find((x) => x.id === d.template);
    const feeShare = () => d.plugins.reduce((sum, p) => sum + (typeof p.config.feeSharePct === "number" ? p.config.feeSharePct : 0), 0);

    const problem = (id: StepId): string | null => {
      switch (id) {
        case "start":
          return d.template ? null : "Pick a starting point.";
        case "identity":
          if (!d.name.trim()) return "Give the agent a name.";
          if (!/^[A-Z0-9]{2,10}$/.test(d.symbol)) return "The ticker is 2 to 10 letters or digits.";
          if (handleStatus && !handleStatus.available) return handleStatus.reason === "taken" ? "That public page is taken. Pick another." : (handleStatus.reason ?? "Pick another public page.");
          if (![d.website, d.twitter, d.telegram].every(isUrl)) return "Links must start with https://";
          return null;
        case "token":
          return d.launchpad === "none" ? null : taxError(d.tax);
        case "brain":
          return ai ? null : "Choose the agent's brain: Orvyn AI, or verify your own key.";
        case "behaviour":
          return null;
        case "capabilities":
          return feeShare() > 100 ? "Plugins can share at most 100% of fee income." : null;
        case "review":
          return STEPS.slice(0, -1).map((s) => problem(s.id)).find(Boolean) ?? null;
      }
    };

    const go = (to: StepId) => {
      error = null;
      step = to;
      draw();
      page.scrollTop = 0;
    };
    const next = () => {
      const p = problem(step);
      if (p) {
        error = p;
        return draw();
      }
      go(STEPS[index() + 1].id);
    };

    function applyTemplate(t: AgentTemplate) {
      const plugins = t.plugins.flatMap((pid) => {
        const p = catalog.find((c) => c.id === pid);
        return p ? [{ id: p.id, config: { ...p.defaults } }] : [];
      });
      d = { ...d, template: t.id, persona: t.persona, strategy: t.strategy, plugins, launchpad: t.launchpad };
      persist();
      go("identity");
    }

    let handleTimer = 0;
    function checkHandle(v: string) {
      window.clearTimeout(handleTimer);
      if (!v) {
        handleStatus = null;
        return drawHandleNote();
      }
      handleTimer = window.setTimeout(async () => {
        const r = await api.create.public<{ available: boolean; reason: string | null }>(`/api/handles/${encodeURIComponent(v)}`);
        if (r.ok && r.data) handleStatus = r.data;
        drawHandleNote();
      }, 250);
    }
    let handleNote: HTMLElement | null = null;
    function drawHandleNote() {
      if (!handleNote) return;
      handleNote.className = handleStatus && !handleStatus.available ? "cr-note bad" : "cr-note";
      handleNote.textContent = handleStatus
        ? handleStatus.available
          ? `Available: ${d.handle}.${ROOT}. Anyone can see the agent's profile and activity there.`
          : handleStatus.reason === "taken"
            ? "Taken. Pick another."
            : (handleStatus.reason ?? "")
        : "Leave it empty and one is made from the ticker.";
    }

    async function create() {
      const bad = STEPS.slice(0, -1).find((s) => problem(s.id));
      if (bad) {
        step = bad.id;
        error = problem(bad.id);
        return draw();
      }
      creating = true;
      error = null;
      draw();
      const r = await api.create.vyn<{ id: string }>("/agents", {
        name: d.name.trim(),
        symbol: d.symbol,
        description: d.description.trim(),
        icon: d.icon,
        links: { website: d.website || null, twitter: d.twitter || null, telegram: d.telegram || null },
        persona: d.persona.trim(),
        strategy: d.strategy.trim(),
        autopilotIntervalMin: d.autopilotInterval,
        rateLimitPerMinute: 60,
        billingMode: d.billingMode,
        handle: d.handle || undefined,
        plugins: d.plugins,
        minHoldingTokens: d.minHolding,
        chatMessagesPerHour: d.chatPerHour,
        tax: d.launchpad === "none" ? null : d.tax,
        launchpad: d.launchpad,
        ai,
      });
      creating = false;
      if (!r.ok || !r.data) {
        error = r.error ?? "Couldn't create the agent.";
        return draw();
      }
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // nothing kept
      }
      close(r.data.id);
    }

    // ---------- Pieces ----------

    const field = (label: string, control: HTMLElement, note?: HTMLElement | string | null) =>
      h("label", { class: "cr-field" }, h("span", { class: "cr-label" }, label), control, note ? (typeof note === "string" ? h("span", { class: "cr-note" }, note) : note) : null);

    const input = (value: string, props: Record<string, unknown>, on: (v: string, el: HTMLInputElement) => void) => {
      const el = h("input", { value, ...props }) as HTMLInputElement;
      el.addEventListener("input", () => on(el.value, el));
      return el;
    };
    const area = (value: string, props: Record<string, unknown>, on: (v: string) => void) => {
      const el = h("textarea", props) as HTMLTextAreaElement;
      el.value = value;
      el.addEventListener("input", () => on(el.value));
      return el;
    };

    const option = (on: boolean, title: string, text: string, onclick: () => void, extra?: { icon?: Parameters<typeof icon>[0]; meta?: string; bullets?: string[]; tag?: string }) =>
      h(
        "button",
        { class: `cr-opt${on ? " on" : ""}`, type: "button", role: "radio", "aria-checked": String(on), onclick },
        extra?.icon ? h("span", { class: "cr-opt-ic" }, icon(extra.icon, 18)) : null,
        h(
          "span",
          { class: "cr-opt-body" },
          h("span", { class: "cr-opt-head" }, h("b", {}, title), extra?.tag ? h("em", { class: "cr-tag" }, extra.tag) : null, extra?.meta ? h("small", {}, extra.meta) : null),
          h("span", { class: "cr-opt-text" }, text),
          extra?.bullets ? h("ul", {}, ...extra.bullets.map((b) => h("li", {}, b))) : null,
        ),
      );

    // ---------- Steps ----------

    function stepStart() {
      return [h("div", { class: "cr-grid" }, ...TEMPLATES.map((t) => option(d.template === t.id, t.title, t.blurb, () => applyTemplate(t), { icon: t.icon, bullets: t.does })))];
    }

    function stepIdentity() {
      const logo = h(
        "button",
        {
          class: "cr-logo",
          type: "button",
          title: "Choose a logo",
          onclick: async () => {
            const r = await api.create.logo();
            if (!r.ok) {
              error = r.error ?? "Couldn't use that image.";
              return draw();
            }
            if (r.data) set("icon", r.data, true);
          },
        },
        d.icon ? h("img", { src: d.icon, alt: "" }) : h("span", { class: "cr-av" }, (d.symbol || "??").slice(0, 2)),
        h("span", {}, d.icon ? "Change logo" : "Add a logo"),
      );
      const count = h("span", { class: "cr-note" }, `${d.name.length}/${NAME_MAX}`);
      handleNote = h("span", { class: "cr-note" });
      drawHandleNote();
      const handle = input(d.handle, { placeholder: "atlas1938", maxlength: 32, spellcheck: false }, (v, el) => {
        const lower = v.toLowerCase();
        if (lower !== v) el.value = lower;
        d = { ...d, handle: lower, handleEdited: true };
        persist();
        drawSide();
        checkHandle(lower);
      });
      const symbol = input(d.symbol, { placeholder: "ATLAS", maxlength: 10, spellcheck: false }, (v, el) => {
        const clean = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (clean !== v) el.value = clean;
        set("symbol", clean);
      });
      symbol.addEventListener("blur", () => {
        if (!d.handleEdited && d.symbol) {
          const suggestion = `${d.symbol.toLowerCase()}${Math.floor(1000 + Math.random() * 9000)}`;
          d = { ...d, handle: suggestion };
          handle.value = suggestion;
          persist();
          drawSide();
          checkHandle(suggestion);
        }
      });
      const tpl = template();
      return [
        h(
          "div",
          { class: "cr-identity" },
          logo,
          h(
            "div",
            { class: "cr-two" },
            field(
              "Name",
              input(d.name, { placeholder: "Atlas", maxlength: NAME_MAX }, (v) => {
                count.textContent = `${v.length}/${NAME_MAX}`;
                set("name", v);
              }),
              count,
            ),
            field("Ticker", symbol, "2 to 10 letters or digits"),
          ),
        ),
        field("Public page", h("div", { class: "cr-affix" }, handle, h("span", {}, `.${ROOT}`)), handleNote),
        field(
          "Description",
          area(d.description, { rows: 3, maxlength: 500, placeholder: tpl && tpl.id !== "blank" ? tpl.blurb : "What the agent does. Shown on its page, on the launchpad and in wallets." }, (v) => set("description", v)),
        ),
        h(
          "details",
          { class: "cr-more" },
          h("summary", {}, "Links (optional)"),
          h(
            "div",
            { class: "cr-three" },
            field("Website", input(d.website, { placeholder: "https://", type: "url" }, (v) => set("website", v))),
            field("X", input(d.twitter, { placeholder: "https://x.com/", type: "url" }, (v) => set("twitter", v))),
            field("Telegram", input(d.telegram, { placeholder: "https://t.me/", type: "url" }, (v) => set("telegram", v))),
          ),
        ),
      ];
    }

    function stepToken() {
      const pads: [Launchpad, string, string, string][] = [
        ["fourmeme", "four.meme", "A tax token with a small launch fee. The best-known BNB launchpad.", "About 0.03 BNB"],
        ["flap", "Flap", "The same tax on buys and sells for a year, at an address ending in 7777. No launch fee.", "About 0.02 BNB"],
        ["none", "No token yet", "Earn from jobs, x402 and payments instead. Launch a token later from its page.", "Free"],
      ];
      const out: HTMLElement[] = [h("div", { class: "cr-grid three" }, ...pads.map(([id, title, text, cost]) => option(d.launchpad === id, title, text, () => set("launchpad", id, true), { meta: cost })))];
      if (d.launchpad !== "none") {
        const tax = d.tax;
        const pct = (k: keyof Tax, label: string) =>
          field(
            label,
            input(String(tax[k]), { type: "number", min: 0, max: 100, step: 1 }, (v) => {
              d = { ...d, tax: { ...d.tax, [k]: Math.round(Number(v) || 0) } };
              persist();
              earn.textContent = earnText();
            }),
          );
        const earnText = () => `The agent earns ${(d.tax.feeRate * d.tax.recipientRate) / 100}% of every trade. The split must add up to 100%.`;
        const earn = h("p", { class: "cr-note" }, earnText());
        out.push(
          h("p", { class: "cr-lede" }, "The tax is written into the token at launch and can never change. The agent's share is its income."),
          h(
            "div",
            { class: "cr-seg", role: "radiogroup", "aria-label": "Trade tax" },
            ...([1, 3, 5, 10] as const).map((r) => h("button", { type: "button", class: tax.feeRate === r ? "on" : "", onclick: () => set("tax", { ...d.tax, feeRate: r }, true) }, `${r}%`)),
          ),
          h("div", { class: "cr-four" }, pct("recipientRate", "To the agent %"), pct("burnRate", "Burned %"), pct("divideRate", "To holders %"), pct("liquidityRate", "To liquidity %")),
          earn,
        );
      }
      return out;
    }

    function stepBrain() {
      const ready = ai?.provider === "orvyn" && Boolean(ai.apiKey);
      const out: HTMLElement[] = [
        h(
          "div",
          { class: "cr-grid two" },
          option(brainMode === "orvyn", "Orvyn AI", "No key needed. Open models with zero data retention, paid from your Orvyn credits.", () => ((brainMode = "orvyn"), draw()), { icon: "sparkles", tag: "Recommended" }),
          option(
            brainMode === "own",
            "Your own key",
            "Claude, GPT, Gemini, Grok or any provider you already pay for.",
            () => {
              brainMode = "own";
              if (ai?.provider === "orvyn") ai = null;
              draw();
            },
            { icon: "key" },
          ),
        ),
      ];
      if (brainMode === "orvyn") {
        const select = h(
          "select",
          {
            onchange: (e: Event) => {
              model = (e.target as HTMLSelectElement).value;
              if (ai?.provider === "orvyn") ai = { ...ai, model };
              drawSide();
            },
          },
          ...models.map((m) => h("option", { value: m.id, selected: m.id === model }, `${m.name} · ${m.maker}${m.inputPerMillion !== undefined ? ` · $${m.inputPerMillion} / $${m.outputPerMillion} per 1M tokens` : ""}`)),
        );
        out.push(field("Model", select, "Every model here can use tools, which an agent needs. You can change it later."));
        out.push(
          ready
            ? h("p", { class: "cr-ok" }, icon("check", 14), `Orvyn AI is ready. A key for this agent was made; it's listed on your Credits page.`)
            : h(
                "button",
                {
                  class: "btn primary",
                  type: "button",
                  disabled: busy || !model,
                  onclick: async () => {
                    busy = true;
                    draw();
                    const r = await api.create.vyn<{ secret: string }>("/inference/keys", { name: `Agent · ${d.name || "new agent"}`.slice(0, 60) });
                    busy = false;
                    if (r.ok && r.data) ai = { provider: "orvyn", model, apiKey: r.data.secret };
                    else error = r.error ?? "Couldn't make an Orvyn AI key.";
                    draw();
                  },
                },
                busy ? "Setting up…" : "Use Orvyn AI",
              ),
        );
        if (balance !== null) out.push(h("p", { class: balance <= 0 ? "cr-note bad" : "cr-note" }, `Your Orvyn credits: $${balance.toFixed(2)}.${balance <= 0 ? " Top up at app.orvyn.cash/credits before the agent starts working." : ""}`));
      } else {
        const key = input(ownKey, { type: "password", placeholder: "Paste your key", autocomplete: "off", spellcheck: false }, (v) => {
          ownKey = v;
          ownModels = null;
          ai = null;
          drawSide();
        });
        out.push(
          h("div", { class: "cr-chips" }, ...providers.map((p) => h("button", { type: "button", class: p.id === provider ? "on" : "", onclick: () => ((provider = p.id), (ownModels = null), (ai = null), draw()) }, p.label))),
          field("API key", key, "Encrypted, and never shown again. You pay the provider for what the agent uses."),
          h(
            "div",
            { class: "cr-row" },
            h(
              "button",
              {
                class: "btn",
                type: "button",
                disabled: busy,
                onclick: async () => {
                  if (!ownKey.trim()) return;
                  busy = true;
                  draw();
                  const r = await api.create.vyn<{ models: string[] }>("/ai/models", { provider, apiKey: ownKey.trim() });
                  busy = false;
                  if (r.ok && r.data) {
                    ownModels = r.data.models;
                    const pref = providers.find((p) => p.id === provider)?.preferredModel;
                    ai = { provider, model: (pref && ownModels.includes(pref) && pref) || ownModels[0], apiKey: ownKey.trim() };
                  } else {
                    ownModels = null;
                    ai = null;
                    error = r.error ?? "That key didn't work.";
                  }
                  draw();
                },
              },
              busy ? "Checking…" : ownModels ? "Re-check key" : "Verify key",
            ),
            ownModels ? h("span", { class: "cr-ok-text" }, `Key works · ${ownModels.length} models`) : null,
          ),
        );
        if (ownModels) {
          out.push(
            field(
              "Model (must support tools)",
              h(
                "select",
                { onchange: (e: Event) => ai && ((ai = { ...ai, model: (e.target as HTMLSelectElement).value }), drawSide()) },
                ...ownModels.map((m) => h("option", { value: m, selected: ai?.model === m }, m)),
              ),
            ),
          );
        }
      }
      return out;
    }

    function stepBehaviour() {
      const tpl = template();
      const num = (k: "minHolding" | "chatPerHour" | "autopilotInterval", label: string, min: number, max?: number) =>
        field(label, input(String(d[k]), { type: "number", min, ...(max ? { max } : {}) }, (v) => set(k, Number(v))));
      return [
        tpl && tpl.id !== "blank" ? h("p", { class: "cr-lede" }, `Filled in from the ${tpl.title} template. Make it yours.`) : null,
        field("Persona", area(d.persona, { rows: 3, maxlength: 2000, placeholder: "How the agent talks to holders and clients." }, (v) => set("persona", v))),
        field(
          "Strategy",
          area(d.strategy, { rows: 5, maxlength: 4000, placeholder: "What it should do on its own when copilot is on, and the limits it must keep." }, (v) => set("strategy", v)),
          "Copilot starts off. Turn it on from the agent's page when you're ready.",
        ),
        h("span", { class: "cr-label" }, "Hosting"),
        h(
          "div",
          { class: "cr-grid two" },
          option(d.billingMode === "manual", "I pay monthly", "USDT, USDC, BNB or Binance Pay. From $20 a month, paid before it starts.", () => set("billingMode", "manual", true)),
          option(d.billingMode === "autopay", "The agent pays itself", "Its hosting is paid from its own treasury.", () => set("billingMode", "autopay", true)),
        ),
        h(
          "details",
          { class: "cr-more" },
          h("summary", {}, "Limits (optional)"),
          h("div", { class: "cr-three" }, num("minHolding", "Tokens needed to chat", 0), num("chatPerHour", "Messages per holder per hour", 1, 500), num("autopilotInterval", "Copilot runs every (min)", 1, 180)),
        ),
      ].filter(Boolean) as HTMLElement[];
    }

    function stepCapabilities() {
      const tpl = template();
      const out: HTMLElement[] = [];
      if (tpl && tpl.id !== "blank" && d.plugins.length)
        out.push(h("p", { class: "cr-lede" }, `The ${tpl.title} template turned on ${d.plugins.length} plugin${d.plugins.length > 1 ? "s" : ""}. Change them any time from the agent's page.`));
      if (!catalog.length) out.push(h("p", { class: "cr-note" }, "Loading capabilities…"));
      for (const [cat, label] of [
        ["capability", "What it can do"],
        ["data", "Market data"],
        ["knowledge", "Knowledge"],
      ] as const) {
        const list = catalog.filter((p) => p.category === cat);
        if (!list.length) continue;
        out.push(
          h("span", { class: "cr-label" }, label),
          h(
            "div",
            { class: "cr-plugins" },
            ...list.map((p) => {
              const on = d.plugins.some((x) => x.id === p.id);
              const box = h("input", { type: "checkbox", checked: on }) as HTMLInputElement;
              box.addEventListener("change", () => set("plugins", box.checked ? [...d.plugins, { id: p.id, config: { ...p.defaults } }] : d.plugins.filter((x) => x.id !== p.id)));
              return h("label", { class: `cr-plugin${on ? " on" : ""}` }, box, h("span", {}, h("b", {}, p.name), h("small", {}, p.summary)));
            }),
          ),
        );
      }
      return out;
    }

    function stepReview() {
      const names = d.plugins.map((p) => catalog.find((c) => c.id === p.id)?.name ?? p.id);
      const rows: [StepId, string, string][] = [
        ["identity", "Agent", `${d.name || "?"} · $${d.symbol || "?"}`],
        ["identity", "Public page", d.handle ? `${d.handle}.${ROOT}` : "Made from the ticker"],
        ["token", "Token", d.launchpad === "none" ? "No token yet" : `${d.launchpad === "flap" ? "Flap" : "four.meme"} · ${d.tax.feeRate}% tax, ${(d.tax.feeRate * d.tax.recipientRate) / 100}% to the agent`],
        ["brain", "Brain", ai ? `${ai.provider === "orvyn" ? "Orvyn AI" : ai.provider} · ${ai.model}` : "Not chosen"],
        ["behaviour", "Hosting", d.billingMode === "autopay" ? "The agent pays itself" : "You pay monthly · from $20, paid before it starts"],
        ["capabilities", "Capabilities", names.length ? names.join(", ") : "Chat and market data only"],
      ];
      const steps = [
        "Its wallet is created on BNB Chain. You own the agent.",
        `You fund it with a little BNB${d.launchpad === "none" ? " for gas." : `: about ${d.launchpad === "flap" ? "0.02" : "0.03"} BNB to launch its token.`}`,
        ...(d.launchpad !== "none" ? [`Its token launches on ${d.launchpad === "flap" ? "Flap" : "four.meme"}, and the tax starts paying the agent.`] : []),
        "You turn on copilot when you're ready. Until then it only chats.",
      ];
      return [
        h("div", { class: "cr-review" }, ...rows.map(([to, k, v]) => h("div", {}, h("span", {}, k), h("b", {}, v), h("button", { class: "btn sm ghost", type: "button", onclick: () => go(to) }, "Edit")))),
        h("div", { class: "cr-next" }, h("b", {}, "What happens next"), h("ol", {}, ...steps.map((s) => h("li", {}, s)))),
      ];
    }

    // ---------- Frame ----------

    const nav = h("nav", { class: "set-nav" });
    const page = h("div", { class: "set-page cr-page" });
    const foot = h("div", { class: "cr-foot" });
    const side = h("div", { class: "cr-side" });

    function drawSide() {
      side.replaceChildren(
        d.icon ? h("img", { class: "cr-side-av", src: d.icon, alt: "" }) : h("span", { class: "cr-side-av" }, (d.symbol || "??").slice(0, 2)),
        h("span", { class: "cr-side-text" }, h("b", {}, d.name || "Your agent"), h("small", {}, `$${d.symbol || "TICKER"}${ai ? ` · ${ai.model.split("/").pop()}` : ""}`)),
      );
    }

    function draw() {
      const i = index();
      nav.replaceChildren(
        ...STEPS.map((s, n) => {
          const done = n < i && !problem(s.id);
          const reachable = n <= i || STEPS.slice(0, n).every((x) => !problem(x.id));
          const b = h(
            "button",
            { class: `set-tab cr-tab${s.id === step ? " active" : ""}${done ? " done" : ""}`, type: "button", disabled: !reachable, onclick: () => go(s.id) },
            h("span", { class: "cr-dot" }, done ? icon("check", 12) : String(n + 1)),
            h("span", {}, s.title),
          );
          return b;
        }),
      );
      const meta = STEPS[i];
      const body =
        step === "start" ? stepStart() : step === "identity" ? stepIdentity() : step === "token" ? stepToken() : step === "brain" ? stepBrain() : step === "behaviour" ? stepBehaviour() : step === "capabilities" ? stepCapabilities() : stepReview();
      const parts: (HTMLElement | null)[] = [
        h("h2", {}, meta.title),
        h("p", { class: "set-lede" }, meta.hint),
        restored && step === "identity"
          ? h(
              "p",
              { class: "cr-restored" },
              "Picked up where you left off. ",
              h(
                "button",
                {
                  class: "btn sm ghost",
                  type: "button",
                  onclick: () => {
                    try {
                      localStorage.removeItem(DRAFT_KEY);
                    } catch {
                      // nothing kept
                    }
                    d = { ...EMPTY };
                    ai = null;
                    restored = false;
                    handleStatus = null;
                    go("start");
                  },
                },
                "Start over",
              ),
            )
          : null,
        ...body,
        error ? h("p", { class: "error cr-error", role: "alert" }, error) : null,
      ];
      page.replaceChildren(...parts.filter((x): x is HTMLElement => x !== null));
      foot.replaceChildren(
        i > 0 ? h("button", { class: "btn", type: "button", disabled: creating, onclick: () => go(STEPS[i - 1].id) }, "Back") : h("span", {}),
        step === "review"
          ? h("button", { class: "btn primary lg", type: "button", disabled: creating, onclick: () => void create() }, creating ? "Creating the wallet…" : "Create agent")
          : step === "start" && !d.template
            ? h("span", {})
            : h("button", { class: "btn primary", type: "button", onclick: next }, step === "capabilities" ? "Review" : "Continue"),
      );
      drawSide();
    }

    const close = (id: string | null) => {
      overlay.remove();
      window.removeEventListener("keydown", esc);
      resolve(id);
    };
    const overlay = h(
      "div",
      { class: "overlay", onclick: (e: Event) => e.target === overlay && close(null) },
      h(
        "div",
        { class: "settings create" },
        h("aside", {}, h("div", { class: "set-title" }, "New agent"), nav, side),
        h("div", { class: "set-main" }, h("button", { class: "icon-btn set-close", type: "button", title: "Close (Esc)", onclick: () => close(null) }, icon("x", 16)), page, foot),
      ),
    );
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close(null);
    window.addEventListener("keydown", esc);
    document.body.append(overlay);
    draw();
  });
}
