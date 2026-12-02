// An agent's own Telegram bot, in its view: connect it, choose who it talks to, link your chat.
import { api, h, type AgentTelegram } from "./bridge";

export function telegramBlock(agentId: string, agentName: string): HTMLElement {
  const box = h("div", { class: "tg-box" }, h("p", { class: "muted" }, "Loading…"));
  const note = (text: string, bad = false) => h("p", { class: bad ? "error" : "muted" }, text);

  async function load(message?: HTMLElement) {
    const r = await api.agents.telegram(agentId, "get");
    if (!r.ok) return box.replaceChildren(note(r.error ?? "Couldn't load the Telegram bot.", true));
    draw(r.data!, message);
  }

  function draw(v: AgentTelegram, message?: HTMLElement) {
    const intro = h("p", { class: "muted" }, `Talk to ${agentName} on Telegram through your own bot. It answers like holder chat: it looks things up, and it can't trade or move funds from Telegram.`);
    if (!v.connected) {
      const token = h("input", { type: "password", autocomplete: "off", placeholder: "123456789:AA…", "aria-label": "Bot token" }) as HTMLInputElement;
      const mode = h("select", { "aria-label": "Who it talks to" }, h("option", { value: "owner" }, "Only me"), h("option", { value: "everyone" }, "Anyone who messages it")) as HTMLSelectElement;
      const go = h("button", { class: "btn primary sm", type: "button" }, "Connect bot") as HTMLButtonElement;
      go.addEventListener("click", async () => {
        go.disabled = true;
        go.textContent = "Connecting…";
        const r = await api.agents.telegram(agentId, "connect", { token: token.value.trim(), mode: mode.value as "owner" | "everyone" });
        token.value = "";
        if (!r.ok) {
          go.disabled = false;
          go.textContent = "Connect bot";
          return draw(v, note(r.error ?? "Couldn't connect the bot.", true));
        }
        draw(r.data!, note(`Connected @${r.data!.username}.${mode.value === "owner" ? " Now link your own chat." : ""}`));
      });
      box.replaceChildren(
        intro,
        h("ol", { class: "muted tg-steps" }, h("li", {}, "In Telegram, open @BotFather and send /newbot."), h("li", {}, "Choose its name and username. BotFather replies with a token."), h("li", {}, "Paste the token here. Orvyn keeps it encrypted and never shows it again.")),
        h("label", { class: "tg-field" }, h("span", { class: "eyebrow" }, "Bot token"), token),
        h("label", { class: "tg-field" }, h("span", { class: "eyebrow" }, "Who it talks to"), mode),
        h("div", { class: "tg-row" }, go),
        ...(message ? [message] : []),
      );
      return;
    }
    const mode = h("select", { "aria-label": "Who it talks to" }, h("option", { value: "owner" }, "Only me"), h("option", { value: "everyone" }, "Anyone who messages it")) as HTMLSelectElement;
    mode.value = v.mode ?? "owner";
    mode.addEventListener("change", async () => {
      const r = await api.agents.telegram(agentId, "mode", { mode: mode.value as "owner" | "everyone" });
      if (!r.ok) return draw(v, note(r.error ?? "Couldn't change it.", true));
      draw(r.data!);
    });
    const link = h("button", { class: v.ownerLinked ? "btn sm" : "btn primary sm", type: "button" }, v.ownerLinked ? "Link another chat of yours" : "Link my Telegram chat") as HTMLButtonElement;
    link.addEventListener("click", async () => {
      const r = await api.agents.telegramLink(agentId);
      draw(v, r.ok ? note("Opened the bot in Telegram with a one-time link (good for 15 minutes). Press Start there.") : note(r.error ?? "Couldn't make a link.", true));
    });
    const off = h("button", { class: "btn ghost sm", type: "button" }, "Disconnect") as HTMLButtonElement;
    off.addEventListener("click", async () => {
      if (!confirm(`Disconnect @${v.username}? The bot stops answering. You can connect it again with its token.`)) return;
      const r = await api.agents.telegram(agentId, "disconnect");
      if (!r.ok) return draw(v, note(r.error ?? "Couldn't disconnect it.", true));
      void load();
    });
    box.replaceChildren(
      intro,
      h("p", {}, "Bot: ", h("a", { href: v.link ?? "#", target: "_blank", rel: "noreferrer" }, `@${v.username}`), " · ", v.mode === "everyone" ? "talks to anyone who messages it" : v.ownerLinked ? "talks only to you" : "talks only to you (link your chat)"),
      h("label", { class: "tg-field" }, h("span", { class: "eyebrow" }, "Who it talks to"), mode),
      h("div", { class: "tg-row" }, ...(v.mode === "owner" ? [link] : []), off),
      ...(message ? [message] : []),
    );
  }

  void load();
  return h("section", { class: "agent-tg" }, h("div", { class: "eyebrow pad-top eyebrow-ic" }, h("img", { src: "platforms/telegram.svg", alt: "", width: "13", height: "13" }), "Telegram"), box);
}
