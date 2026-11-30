// Launch Radar's model: one sealed snapshot in, one ranked board of pre-token protocols out.
//
// The question the board answers: if this protocol issued its token today, at the size and
// trajectory its own record shows, what would the market most likely say it is worth? The model
// answers with the snapshot's own evidence, in three steps, and no protocol name is ever
// special-cased: the same functions score every row.
//
//   1. Comparable multiple. Protocols whose token already trades reveal what the market pays
//      for a dollar of TVL in each category: the ratio mcap_usd / tvl_usd. A pre-token
//      protocol's base multiple is its category's median ratio, winsorised to [0.02, 3] so a
//      handful of mania prints cannot steer it, and shrunk toward the all-market median with
//      a pseudo-count of 4, so a category with two traded names borrows strength from the
//      whole market instead of trusting its own noise. Exchange (CEX) tokens are never used
//      as comparables: an exchange's market cap prices its order flow, not a protocol's TVL.
//   2. Momentum. Seven-day TVL growth, clamped to [-40, +60] percent, scales the base by
//      1 + 0.6 x growth / 100: a protocol adding TVL into a launch is worth more than one
//      bleeding it, and the clamp keeps one hot week from doubling a valuation.
//   3. Maturity. A protocol that has run longer with no token has a proven product and a
//      wider holder base waiting. Age in days since DefiLlama first listed it, over a
//      four-year horizon, scales the base from 0.78 (brand new) to 1.20 (four years or more).
//      An unrecorded age takes the neutral 0.95.
//
//   implied_value_usd = round( tvl_usd x category_multiple x momentum x maturity ),
//   never more than 2.5 x TVL and never less than $1.
//
// Selection: the snapshot's watchlist (40 protocols) is always covered in full. Below that
// floor the radar adds up to 140 of the largest pre-token protocols that pass the derivative screen:
// a wrapped, staked, bridged or versioned product of a protocol that already trades is not a
// launch still to come, and neither is an exchange. Protocols whose token already trades are
// kept apart as the comparables set and shown on the page's "Already trading" view at the
// market's own values; they are never ranked as launches.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated on the dashboard's method view. */
export interface ModelConstants {
  ratio_floor: number;
  ratio_cap: number;
  shrink_k: number;
  growth_floor: number;
  growth_cap: number;
  growth_weight: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_multiplier: number;
  value_cap_x_tvl: number;
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.02,
  ratio_cap: 3,
  shrink_k: 4,
  growth_floor: -40,
  growth_cap: 60,
  growth_weight: 0.6,
  maturity_floor: 0.78,
  maturity_range: 0.42,
  maturity_days: 1460,
  unknown_age_multiplier: 0.95,
  value_cap_x_tvl: 2.5,
};

/** The model's version label: the dashboard names it and every row carries its inputs. */
export const MODEL_VERSION = 'comps-2.1';

/** How many screened pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 140;

/** How many live-token protocols the Already trading view carries, by market cap. */
export const LIVE_ROWS = 30;

/** One category's comparable set: how many traded protocols, and the multiple they imply. */
export interface CategoryMultiple {
  category: string;
  comps: number;
  median_ratio: number;
  multiple: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    comps: number;
    growth_pct: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one row: everything the page renders, farm plan included. */
export interface RadarRow extends BoardRow {}

/** A live-token protocol: it already trades, so the page shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
}

/** Everything the dashboard needs: the board, the live set, the multiples table and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_median_ratio: number;
  categories: CategoryMultiple[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list, on a sorted copy so callers keep their order. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A whole day count from `listedAt` to `asOf`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Categories whose product is a claim on another protocol's asset, never a launch of its own. */
const DERIVATIVE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** DefiLlama's version-marker rule: a name ending in a release is a deployment of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking in a name marks a derivative product. */
const DERIVATIVE_WORD = /\b(wrapped|staked|staking)\b/i;

/** Names that begin with an exchange's name are that exchange's own product. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/**
 * Whether a pre-token protocol is a wrapped, staked, bridged or versioned product, or an
 * exchange: the same screen the house's watchlist rule draws, applied below the floor.
 */
export function isDerivative(p: SnapshotProtocol): boolean {
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return true;
  if (DERIVATIVE_WORD.test(p.name)) return true;
  if (VERSIONED.test(p.name)) return true;
  if (EXCHANGE_PREFIX.test(p.name)) return true;
  return false;
}

/** The comparable set: protocols whose token trades, with a real market cap and TVL, never exchanges. */
function comparables(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
}

/** One traded protocol's market-cap-to-TVL ratio, winsorised so outliers cannot steer a category. */
function ratioOf(p: SnapshotProtocol, model: ModelConstants): number {
  const raw = (p.mcap_usd ?? 0) / p.tvl_usd;
  return Math.min(model.ratio_cap, Math.max(model.ratio_floor, raw));
}

/**
 * Every category's multiple: its traded protocols' median ratio, shrunk toward the market
 * median by a pseudo-count, so thin categories borrow the market's evidence. Categories are
 * keyed by name, with null read as "Uncategorised"; the market row is keyed by ''.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): Map<string, CategoryMultiple> {
  const comps = comparables(snapshot);
  const globalMedian = median(comps.map((p) => ratioOf(p, model)));
  const groups = new Map<string, number[]>();
  for (const p of comps) {
    const key = p.category ?? 'Uncategorised';
    const list = groups.get(key) ?? [];
    list.push(ratioOf(p, model));
    groups.set(key, list);
  }
  const out = new Map<string, CategoryMultiple>();
  out.set('', { category: 'All categories', comps: comps.length, median_ratio: round4(globalMedian), multiple: round4(globalMedian) });
  for (const [key, ratios] of groups) {
    const med = median(ratios);
    const shrunk = (ratios.length * med + model.shrink_k * globalMedian) / (ratios.length + model.shrink_k);
    out.set(key, { category: key, comps: ratios.length, median_ratio: round4(med), multiple: round4(shrunk) });
  }
  return out;
}

/** A protocol's multiple: its category's row, or the market row when its category has no traded names. */
function multipleFor(p: SnapshotProtocol, table: Map<string, CategoryMultiple>): CategoryMultiple {
  return table.get(p.category ?? 'Uncategorised') ?? table.get('')!;
}

/** The three factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  table: Map<string, CategoryMultiple>,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; comps: number; growthPct: number; momentumMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, comps } = multipleFor(protocol, table);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(protocol.change_7d, 0)));
  const momentumMult = 1 + (growthPct / 100) * model.growth_weight;
  const maturityMult =
    age === null
      ? model.unknown_age_multiplier
      : model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const capped = Math.min(protocol.tvl_usd * multiple * momentumMult * maturityMult, protocol.tvl_usd * model.value_cap_x_tvl);
  const implied = Math.max(1, Math.round(capped));
  return { implied, multiple, comps, growthPct, momentumMult, maturityMult, age };
}

// ------------------------------------------------------------------ farm plans
//
// A farm plan is derived from the protocol's own record: its category picks the playbook, its
// first chain picks the gas budget, its TVL picks the position size, and its age picks the
// holding window. Every step names an action, what it costs and how long it takes; the risk
// step names the way this category actually loses money, not a generic warning.

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and re-check it weekly.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What funding a fresh wallet on a chain costs, by the chain's fee class. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return 'about $25 of ETH for approvals and the first transactions';
  if (chain === 'Bitcoin') return 'about $6 of BTC in network fees';
  if (chain === 'Solana') return 'about $2 of SOL for fees and account rent';
  if (['Base', 'Arbitrum', 'Optimism', 'Ink', 'Linea', 'Scroll', 'Mantle', 'Mode', 'Blast', 'zkSync Era'].includes(chain)) {
    return 'about $3 of ETH for gas on this layer-2';
  }
  return "about $5 of the chain's gas token";
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 250_000_000) return 250;
  if (p.tvl_usd >= 50_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 35;
  return 30;
}

/** A category's playbook: the core position, how to deepen it, the weekly habit, and its real risk. */
interface Playbook {
  core: string;
  deepen: string;
  weekly: string;
  risk: string;
}

function playbookFor(p: SnapshotProtocol, capital: number, chain: string): Playbook {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  const usd = `$${capital}`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      core: `Supply ${usd} of USDC as collateral to ${n} on ${chain} and leave the deposit earning; do not borrow on day one.`,
      deepen: `Once the deposit has settled, borrow stablecoins against it at no more than 45% loan-to-value and re-supply them once, so the wallet shows both sides of the market.`,
      weekly: `Check the position's health factor and top up collateral or repay part of the borrow whenever it drifts toward 1.6.`,
      risk: `Liquidation is the loss here: if the collateral's price falls and the health factor crosses 1.0, the position is sold at a penalty, so keep the buffer wide.`,
    };
  }
  if (c.includes('dex') || c.includes('amm') || c.includes('liquidity manager')) {
    return {
      core: `Provide ${usd} of liquidity to ${n}'s busiest stablecoin or ETH pool on ${chain}, split evenly between the pair's two assets.`,
      deepen: `After a week, move half the position into a second pool or tighten the price range, so the wallet holds two distinct liquidity positions.`,
      weekly: `Collect the accrued fees and re-centre the range if the price has drifted to its edge; an out-of-range position earns nothing.`,
      risk: `Impermanent loss is the loss here: if one asset in the pair runs away, withdrawing returns less than holding would have, so favour correlated pairs.`,
    };
  }
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('perp')) {
    return {
      core: `Deposit ${usd} of USDC as margin on ${n} and open one small long and one small short on different markets, each under 2x leverage.`,
      deepen: `Close and re-open one position in the opposite direction, so the account shows genuine two-way trading rather than a single parked bet.`,
      weekly: `Trade one small hedged position a week to keep the account active, and never let weekly volume chasing push leverage past 2x.`,
      risk: `Liquidation and funding are the losses here: a leveraged position can be closed at the worst price, and a crowded side pays funding every few hours.`,
    };
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return {
      core: `Deposit ${usd} of USDC into a ${n}-curated vault on ${chain} — pick the vault with the longest track record, not the highest advertised yield.`,
      deepen: `Split a second ${usd} deposit across a vault on another chain ${n} curates, so the wallet holds curator positions in two markets.`,
      weekly: `Read the vault's allocation update and confirm the underlying markets are ones you would lend to yourself; move if the collateral quality drops.`,
      risk: `Curator risk is the loss here: the vault's yield comes from lending markets the curator chose, and bad debt in one is shared by every depositor in it.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      core: `Subscribe ${usd} to ${n}'s tokenised real-world asset on ${chain}, completing any eligibility check its own site asks for first.`,
      deepen: `Hold the asset through one full distribution or NAV update cycle, then add a smaller second position so the wallet shows repeat use.`,
      weekly: `Verify the latest attestation or NAV report was published on schedule; a missed report is a reason to redeem at the next window.`,
      risk: `Issuer risk is the loss here: the token is a claim on an off-chain asset, redemptions run in windows, and a failed issuer leaves holders as creditors.`,
    };
  }
  if (c.includes('basis') || c.includes('cede')) {
    return {
      core: `Deposit ${usd} of USDC into ${n}'s basis-trading vault on ${chain}, which holds the spot asset against a short perpetual hedge.`,
      deepen: `Keep the deposit through one funding-rate cycle, then add a second tranche so the position spans two different funding regimes.`,
      weekly: `Check the vault's reported funding yield; two negative weeks in a row means the trade is paying to be open, not earning.`,
      risk: `Funding and custody are the losses here: the hedge lives on an exchange, so a funding flip or an exchange failure hits the vault directly.`,
    };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return {
      core: `Stake ${usd} of the chain's native asset through ${n} on ${chain} and keep the staking receipt token in the same wallet.`,
      deepen: `Use the receipt token once in a lending or liquidity market ${n} integrates with, so the wallet shows the receipt actually working.`,
      weekly: `Confirm rewards are accruing and note the unbonding period in your farm log, so an exit is planned, never improvised.`,
      risk: `Slashing and lock-up are the losses here: a validator fault can cut the stake, and unstaking can take days or weeks during which the price still moves.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      core: `Buy ${usd} of cover from ${n} on ${chain} against a protocol you actually use, and keep the policy NFT in the wallet.`,
      deepen: `Renew or extend the cover once before it lapses, so the wallet shows a second purchase rather than a single visit.`,
      weekly: `Check the cover's remaining term and the pool's capacity; capacity shrinking fast after an incident is your signal to decide early.`,
      risk: `Underwriting risk cuts both ways here: cover can be repriced or paused after an exploit, and a claim is judged against the policy's exact wording.`,
    };
  }
  if (c.includes('stable') || c.includes('wrapper')) {
    return {
      core: `Mint ${usd} of ${n}'s stable asset on ${chain} against its accepted collateral, or buy it and deposit it into its savings vault.`,
      deepen: `Use the stable asset once — a payment, a lend, or a liquidity deposit — so the wallet shows circulation, not just a mint.`,
      weekly: `Check the peg and the collateral report; a stablecoin trading under $0.995 for days is a depeg warning, not a discount.`,
      risk: `Depeg is the loss here: the asset is worth its collateral and its redemption path, and both can fail faster than a bank run allows exits.`,
    };
  }
  if (c.includes('payment') || c.includes('chain')) {
    return {
      core: `Bridge ${usd} of USDC to ${chain} and make ${n}'s core action — a transfer, a payment, or a deposit in its flagship app — from the fresh wallet.`,
      deepen: `Repeat the core action from a second address you control, the way a real user of the network would, keeping both wallets funded.`,
      weekly: `Make one genuine transaction a week on the chain, so the wallet's history reads as use, not as a single airdrop visit.`,
      risk: `Bridge risk is the loss here: funds in transit sit in the bridge's contracts, so bridge in tranches and never more than the position needs.`,
    };
  }
  if (c.includes('governance') || c.includes('incentive')) {
    return {
      core: `Deposit ${usd} into the incentivised pool ${n} points at on ${chain} and register the wallet wherever its rewards page asks.`,
      deepen: `Take part in one governance vote or gauge weighting with whatever weight the position carries, and keep the vote receipt.`,
      weekly: `Re-check the incentive schedule; programmes re-weight pools without notice, and yesterday's best pool is often tomorrow's diluted one.`,
      risk: `Dilution is the loss here: rewards are shared by everyone farming them, so the real yield is usually a fraction of the headline rate.`,
    };
  }
  // Yield, Yield Aggregator, Farm, Leveraged Farming and everything else: a vault deposit.
  return {
    core: `Deposit ${usd} of USDC into ${n}'s flagship vault on ${chain} and keep the vault shares in the wallet.`,
    deepen: `After the first rewards land, claim them once and re-deposit, so the wallet shows a full earn cycle rather than a parked deposit.`,
    weekly: `Compare the vault's realised yield with its advertised rate and check what the strategy currently holds; a silent strategy change is a reason to leave.`,
    risk: `Strategy risk is the loss here: the vault lends or farms the deposit somewhere else, and that somewhere else is where the loss would happen.`,
  };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, derived from the
 * protocol's own record — its category, its chains, its TVL and its age. No name is special-cased.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const book = playbookFor(p, capital, chain);
  return [
    {
      text: `Set up a fresh wallet for ${p.name} alone, fund it on ${chain} with ${gasFor(chain)}, and keep its seed phrase offline.`,
      cost: gasFor(chain),
      time: '10 minutes',
    },
    { text: book.core, cost: `$${capital} of capital, plus under $10 of transaction fees`, time: '15 minutes to set up' },
    { text: book.deepen, cost: 'under $10 of transaction fees', time: '15 minutes' },
    { text: book.weekly, cost: 'about $2 of fees a week', time: '10 minutes a week' },
    {
      text: `Hold the position for at least ${hold} days so the activity spans more than one weekly snapshot, and log every transaction with its date in a farm log.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `${book.risk} Exit through the protocol's own site only, and never pay anyone a fee to release or claim a reward.`,
      cost: 'withdrawal fees only, and never a claim fee',
      time: '20 minutes to unwind',
    },
  ];
}

// ------------------------------------------------------------------ the board

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline figures a dashboard states: how many watchlist slugs, rows, early rows and live rows. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const table = categoryMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug is covered, whatever the screen below would say.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: the largest pre-token protocols below the floor that pass the derivative
  // screen — not wrapped, staked, bridged or versioned products, and not exchanges.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isPreToken(p) && !isDerivative(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const watch = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => ({ p, v: impliedValue(p, snapshot.as_of, table, model) }));
  scored.sort(
    (a, b) => b.v.implied - a.v.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    on_watchlist: watch.has(s.p.slug),
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      category_multiple: s.v.multiple,
      comps: s.v.comps,
      growth_pct: round4(s.v.growthPct),
      momentum_multiplier: round4(s.v.momentumMult),
      maturity_multiplier: round4(s.v.maturityMult),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Already trading view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const table = categoryMultiples(snapshot, model);
  const categories = [...table.values()]
    .filter((c) => c.category !== 'All categories')
    .sort((a, b) => b.comps - a.comps || (a.category < b.category ? -1 : 1));
  const early = board.filter((r) => !r.on_watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_median_ratio: table.get('')!.multiple,
    categories,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, farm steps, values. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the 100-row floor`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
