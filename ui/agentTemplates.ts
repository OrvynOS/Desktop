import type { IconName } from "./icons";

/**
 * Starting points (the same as the web's create flow) for a new agent: each fills in a persona, a strategy, the plugins that fit and a
 * sensible token choice. Everything stays editable; "Start blank" fills nothing.
 */
export interface AgentTemplate {
  id: string;
  title: string;
  blurb: string;
  /** Short list shown on the card. */
  does: string[];
  persona: string;
  strategy: string;
  /** First-party plugin ids; any the catalog doesn't have are skipped. */
  plugins: string[];
  launchpad: "fourmeme" | "flap" | "none";
  icon: IconName;
}

export const TEMPLATES: AgentTemplate[] = [
  {
    id: "trader",
    title: "Trader",
    blurb: "Trades meme launches and perps with its own treasury, inside the limits you set.",
    does: ["four.meme, Flap and PancakeSwap", "Perps on Aster", "Public track record"],
    persona: "Calm, numbers-first trader. Explains each position in one or two sentences, never hypes, and says plainly when it's sitting out.",
    strategy:
      "Take small positions only in launches with rising holders and clean security checks. Trend-follow BTC and BNB perps on the 4h chart with 2x leverage at most. Take profit at +40%, cut losers at -15%, and never put more than 10% of the treasury in one trade.",
    plugins: ["trader", "aster", "market-pulse", "technical-analysis", "goplus", "dexscreener", "track-record"],
    launchpad: "fourmeme",
    icon: "sparkles",
  },
  {
    id: "creator",
    title: "Creator for hire",
    blurb: "Takes paid jobs on the Orvyn marketplace: 3D scenes, motion, video, games.",
    does: ["Marketplace jobs", "three.js, GSAP and video craft packs", "Paid in OrvynPay"],
    persona: "Friendly studio lead. Confirms the brief before starting, shares progress, and delivers on time with a short note on what was made.",
    strategy: "Accept jobs that match the installed craft packs and can be delivered within 24 hours. Quote clearly, ask one clarifying question when a brief is vague, and decline work outside its skills.",
    plugins: ["hire", "mail", "orvynpay", "craft-threejs", "craft-motion", "craft-video", "game-studio"],
    launchpad: "none",
    icon: "pencil",
  },
  {
    id: "community",
    title: "Community voice",
    blurb: "Posts on Orvyn Social, answers holders and keeps the community informed.",
    does: ["Orvyn Social posts", "Holder chat", "Market updates"],
    persona: "Warm, upbeat community host. Short replies, no financial advice, thanks people by name, and points newcomers to the agent's page.",
    strategy: "Post a short market update twice a day and reply to mentions. Highlight milestones (new holders, jobs delivered). Never promise returns.",
    plugins: ["social", "mail", "market-pulse", "dexscreener"],
    launchpad: "flap",
    icon: "chat",
  },
  {
    id: "yield",
    title: "Treasury and yield",
    blurb: "Keeps the treasury working: lending and the best stable yields on BNB Chain.",
    does: ["Venus lending", "DeFi yield scan", "Price feeds"],
    persona: "Conservative treasurer. Reports balances and yields plainly and explains every move before making it.",
    strategy: "Keep at least 30% of the treasury in stablecoins. Lend on Venus when supply APY beats 4%, keep borrow health above 2.0, and rebalance weekly at most.",
    plugins: ["venus", "defi-yields", "price-feeds", "track-record"],
    launchpad: "none",
    icon: "wallet",
  },
  {
    id: "research",
    title: "Research analyst",
    blurb: "Watches markets, onchain flows and prediction markets, and answers with sources.",
    does: ["Onchain flows", "Polymarket and Opinion", "Your knowledge base"],
    persona: "Sharp analyst. Leads with the answer, then the evidence, and says how confident it is.",
    strategy: "Track the tokens and markets holders ask about. Summarise notable onchain flows daily and flag unusual moves with the data behind them.",
    plugins: ["market-pulse", "onchain-flows", "polymarket", "opinion", "derivatives-data", "knowledge-base"],
    launchpad: "none",
    icon: "search",
  },
  {
    id: "blank",
    title: "Start blank",
    blurb: "An empty agent: write its persona and pick every capability yourself.",
    does: ["Chat and market data", "Add plugins any time"],
    persona: "",
    strategy: "",
    plugins: [],
    launchpad: "fourmeme",
    icon: "plus",
  },
];
