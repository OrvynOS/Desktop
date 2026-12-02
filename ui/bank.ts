/** Orvyn Finance: money on every network, with the card and multi-currency account to come. */
import { api, h } from "./bridge";
import { icon } from "./icons";

const money = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));

const soon = (title: string, text: string, action: string) =>
  h("div", { class: "card" }, h("h3", {}, title, h("span", { class: "nb-soon" }, "Coming soon")), h("p", {}, text), h("button", { class: "btn sm", type: "button", disabled: true }, action));

export async function open() {
  const opener = document.activeElement as HTMLElement | null;
  const body = h("div", { class: "sheet-body" }, h("p", {}, "Loading…"));
  const close = () => {
    overlay.remove();
    removeEventListener("keydown", esc);
    opener?.focus();
  };
  const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
  const x = h("button", { class: "icon-btn", type: "button", title: "Close", onclick: close }, icon("x", 15));
  const overlay = h("div", { class: "overlay", onclick: (e: Event) => e.target === overlay && close() }, h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": "Finance" }, h("div", { class: "sheet-head" }, h("h2", {}, "Finance"), x), body));
  document.body.append(overlay);
  addEventListener("keydown", esc);
  x.focus();

  const r = await api.account();
  const b = r.ok ? r.data?.me.balances : undefined;
  // a balance that couldn't be read is never shown as zero
  // One row per network, each coin with its logo.
  const LOGO: Record<string, string> = { BNB: "bnb", ETH: "eth", USDT: "usdt", USDC: "usdc" };
  const coin = (x: { symbol: string; amount: number | null }) =>
    h("span", { class: "nb-coin" }, ...(LOGO[x.symbol] ? [h("img", { src: `platforms/${LOGO[x.symbol]}.png`, alt: "", width: "16", height: "16" })] : []), x.symbol.startsWith("USD") ? `${money(x.amount)} ${x.symbol}` : `${x.amount == null ? "—" : x.amount.toFixed(4)} ${x.symbol}`);
  const line = (c: NonNullable<typeof b>["chains"][number]) => h("span", { class: "nb-chain" }, h("b", { class: "nb-chain-name" }, c.label), ...c.coins.map(coin));
  body.replaceChildren(
    h("div", { class: "nb-hero" }, h("span", {}, "Dollar balance"), h("b", {}, money(b?.dollars)), ...(b?.unread.length ? [h("span", {}, b.dollars == null ? "Couldn't read your balance." : `Not counting ${b.unread.join(" or ")}, which couldn't be read.`)] : []), ...(b?.chains ?? []).map((c) => line(c))),
    ...(r.ok ? [h("div", { class: "row" }, h("button", { class: "btn primary", type: "button", onclick: () => void api.web.open("bank") }, "Send and receive on the web"), h("button", { class: "btn", type: "button", onclick: () => void api.web.open("earn") }, "Earn on USDC or ETH"))] : [h("p", {}, r.error ?? "Couldn't read your balance.")]),
    soon("Orvyn Card", "Spend from your currencies, stablecoins, crypto or stocks. Your agents get their own cards, each with a limit and a budget.", "Get a card"),
    soon("Multi-currency account", "Hold national currencies side by side, and get account details for bank transfers.", "Open an account"),
    h("button", { class: "btn", type: "button", onclick: () => void api.web.open("bank") }, "Try both on the web with sample money"),
    h("p", { class: "nb-note" }, "Orvyn isn't a bank. Your balance is digital dollars in a wallet you control, and isn't covered by deposit insurance. The card, multi-currency account and stocks will be provided by licensed partners, where they're available. Crypto and stocks can lose value."),
  );
}
