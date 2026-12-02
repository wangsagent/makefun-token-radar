// Launch Radar's model, version 3: one sealed snapshot in, one ranked board of pre-token protocols out.
//
// The question the board answers: if this protocol issued its token today, at the size and
// trajectory its own record shows, what would the market most likely say it is worth? The model
// answers with the snapshot's own evidence, in five steps, and no protocol name is ever
// special-cased: the same functions score every row.
//
//   1. Clean comparables. Protocols whose token already trades reveal what the market pays
//      for a dollar of TVL — but only where TVL is the thing being priced. Categories whose
//      token prices something else (an oracle network, a launchpad, a payment rail, a game,
//      a prediction market, an AI agent) and derivative products (bridges, liquid staking and
//      restaking, exchanges) are struck from the comparable set, as is any protocol under
//      $5M of TVL. Each remaining ratio is winsorised to [0.02, 3].
//   2. Family prior. A category with fewer than 5 traded names does not get to trust its own
//      noise: it falls back to its economic family's median — the credit-and-vaults family
//      (Risk Curators, Onchain Capital Allocator, Yield Aggregator, Yield, Leveraged Farming,
//      Lending, CDP and collateral managers) shares one prior, trading venues another,
//      staking another. A category with 5 or more names uses its own median, shrunk toward
//      its family median with a pseudo-count of 4. Categories with no family fall back to the
//      all-market median. This is what stops one traded curator (a 2.97x print) from pricing
//      every curator at 0.79x: the family's median is 0.17x.
//   3. Attribution. A curator or allocator does not own the TVL it reports: the same dollars
//      sit in the underlying lending markets too. Curator and pass-through TVL is counted at
//      0.30 of face, so a $2.75B curator is priced on $826M of attributed TVL, and the
//      method view says so in plain words.
//   4. Scale decay. Value grows slower than TVL: implied value scales as TVL^0.75 against
//      the median comparable's TVL, clamped to [0.40, 1.30], so a protocol a hundred times
//      the median comparable is not priced as a hundred median protocols.
//   5. Momentum and maturity. Seven-day growth is read as excess over the snapshot's own
//      median change, clamped to [-25%, +35%] and weighted 0.18 — a hot week cannot double
//      a price, and a protocol bleeding with the market is not punished for the market.
//      Maturity is an inverted U: a protocol earns a premium through its first 180 to 540
//      days (peak 1.10x), then the premium fades to 0.87x past four years — a protocol that
//      has run tokenless for four years is a zombie being rewarded for stalling, not a
//      launch gathering holders. An unrecorded age takes the neutral 0.95.
//
//   implied_value_usd = round( tvl_usd x attribution x multiple x scale x momentum x maturity ),
//   never more than 2.5 x TVL and never less than $1. The board also carries the P25-P75
//   range of the same calculation (the comparables' own spread) and a confidence grade from
//   the number of comparables behind the multiple: 8 or more is high, 3 to 7 medium, under
//   3 low.
//
// Selection: the snapshot's watchlist (40 protocols) is always covered in full. Below that
// floor the radar adds up to 100 of the largest pre-token protocols that pass the quality
// floor and the derivative screen: at least $2M of TVL (every protocol in this snapshot
// clears $5M), no seven-day bleed worse than -35%, at least one chain recorded, and no
// wrapped, staked, bridged or versioned product, no exchange, and no deployment of a parent
// brand whose token already trades or whose sibling product the screen already excludes.
// Protocols whose token already trades are kept apart as the comparables set and shown on
// the page's "Already trading" view at the market's own values; they are never ranked as
// launches.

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
  min_comp_tvl_usd: number;
  attribution_discount: number;
  scale_beta: number;
  scale_floor: number;
  scale_cap: number;
  growth_floor: number;
  growth_cap: number;
  growth_weight: number;
  maturity_young_days: number;
  maturity_peak_days: number;
  maturity_peak: number;
  maturity_old: number;
  unknown_age_multiplier: number;
  value_cap_x_tvl: number;
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.02,
  ratio_cap: 3,
  shrink_k: 4,
  min_comp_tvl_usd: 5_000_000,
  attribution_discount: 0.3,
  scale_beta: 0.75,
  scale_floor: 0.4,
  scale_cap: 1.3,
  growth_floor: -25,
  growth_cap: 35,
  growth_weight: 0.18,
  maturity_young_days: 180,
  maturity_peak_days: 540,
  maturity_peak: 1.1,
  maturity_old: 0.87,
  unknown_age_multiplier: 0.95,
  value_cap_x_tvl: 2.5,
};

/** The model's version label: the dashboard names it and every row carries its inputs. */
export const MODEL_VERSION = 'comps-3.0';

/** How many screened pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 100;

/** How many live-token protocols the Already trading view carries, by market cap. */
export const LIVE_ROWS = 30;

/** The early pool's quality floor: a seven-day bleed worse than this is set aside. */
export const EARLY_BLEED_PCT = -35;

/** The early pool's quality floor in whole dollars (every protocol in this snapshot clears $5M). */
export const EARLY_MIN_TVL_USD = 2_000_000;

/** One category's comparable set: how many traded protocols, the multiple they imply, and the spread. */
export interface CategoryMultiple {
  category: string;
  comps: number;
  median_ratio: number;
  multiple: number;
  family: string | null;
  basis: 'category' | 'family' | 'global';
  p25_ratio: number;
  p75_ratio: number;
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
  launch_fit: string;
  model: {
    category_multiple: number;
    comps: number;
    confidence: 'high' | 'medium' | 'low';
    basis: 'category' | 'family' | 'global';
    value_low_usd: number;
    value_high_usd: number;
    growth_pct: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    attribution_discount: number;
    scale_multiplier: number;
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
  growth_median_pct: number;
  categories: CategoryMultiple[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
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

/** A percentile of a non-empty list, linearly interpolated. */
function percentile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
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
const DERIVATIVE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/**
 * Categories whose token prices something other than a dollar of TVL, so their traded
 * names must not set a multiple: an oracle network's token prices its data feeds, a
 * launchpad's prices deal flow, a payment rail's prices volume, and the rest likewise.
 */
const NON_TVL_CATEGORIES = new Set([
  'Oracle',
  'Launchpad',
  'Services',
  'Gaming',
  'Payments',
  'NFT Marketplace',
  'Prediction Market',
  'Decentralized AI',
  'AI Agents',
  'Chain',
  'Options',
  'Token Locker',
  'Staking Pool',
]);

/** Categories whose reported TVL is pass-through: the same dollars sit in underlying markets too. */
const CURATOR_CATEGORIES = new Set(['Risk Curators', 'Onchain Capital Allocator', 'Yield Aggregator']);

/**
 * Economic families: categories that price the same kind of business share one prior, so a
 * thin category borrows its family's evidence instead of trusting one or two prints. The
 * credit-and-vaults family pools curators, allocators, aggregators, yield, lending and
 * collateral together; trading venues pool together; staking pools together; the rest have
 * no family and fall back to the whole market.
 */
const FAMILIES: Record<string, Set<string>> = {
  'credit-vaults': new Set([
    'Risk Curators',
    'Onchain Capital Allocator',
    'Yield Aggregator',
    'Yield',
    'Leveraged Farming',
    'Lending',
    'CDP',
    'Collateral Management',
    'Collateral Markets',
  ]),
  trading: new Set(['Dexs', 'Liquidity Manager', 'Derivatives', 'Basis Trading', 'Options', 'Prediction Market', 'DOR']),
  staking: new Set(['Restaking', 'Liquid Restaking', 'Staking Pool']),
  rwa: new Set(['RWA']),
  stable: new Set(['Stablecoin Wrapper', 'Dual-Token Stablecoin']),
};

/** A category's family key, or null when it has none. */
function familyOf(category: string): string | null {
  for (const [key, members] of Object.entries(FAMILIES)) if (members.has(category)) return key;
  return null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a deployment of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking in a name marks a derivative product. */
const DERIVATIVE_WORD = /\b(wrapped|staked|staking)\b/i;

/** Names that begin with an exchange's name are that exchange's own product. */
const EXCHANGE_PREFIX =
  /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini|Crypto\.com|KuCoin|Gate\.io|HTX|MEXC|Upbit|Bithumb|Deribit|Bitstamp)\b/;

/** The first alphabetic word of a name, lowercased: the brand a protocol's products share. */
function brandOf(name: string): string {
  const word = name.match(/[A-Za-z]+/);
  return word === null ? '' : word[0].toLowerCase();
}

/**
 * The derivative screen for one snapshot: the base rules (category, word, version, exchange)
 * plus the parent-brand rules, which need the whole snapshot to see. A pre-token protocol is
 * a deployment when its brand is a token-trading protocol's brand, or when a sibling product
 * of the same brand is already excluded by the base rules — one brand, one launch: marginfi
 * Lending is the deployment of the same brand as marginfi LST, which the Liquid Staking
 * category already excludes, so it is screened the same way.
 */
export interface DerivativeScreen {
  (p: SnapshotProtocol): boolean;
}

export function makeDerivativeScreen(snapshot: Snapshot): DerivativeScreen {
  const base = (p: SnapshotProtocol): boolean => {
    if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return true;
    if (DERIVATIVE_WORD.test(p.name)) return true;
    if (VERSIONED.test(p.name)) return true;
    if (EXCHANGE_PREFIX.test(p.name)) return true;
    return false;
  };
  const listedBrands = new Set<string>();
  for (const p of snapshot.protocols) if (!isPreToken(p)) listedBrands.add(brandOf(p.name));
  const excludedBrands = new Set<string>();
  for (const p of snapshot.protocols) if (base(p)) excludedBrands.add(brandOf(p.name));
  return (p: SnapshotProtocol): boolean => {
    if (base(p)) return true;
    const brand = brandOf(p.name);
    if (brand.length > 0 && listedBrands.has(brand)) return true;
    if (brand.length > 0 && excludedBrands.has(brand)) return true;
    return false;
  };
}

/**
 * Whether a pre-token protocol is a wrapped, staked, bridged or versioned product, or an
 * exchange: the base screen alone, for callers without a snapshot in hand.
 */
export function isDerivative(p: SnapshotProtocol): boolean {
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return true;
  if (DERIVATIVE_WORD.test(p.name)) return true;
  if (VERSIONED.test(p.name)) return true;
  if (EXCHANGE_PREFIX.test(p.name)) return true;
  return false;
}

/**
 * The comparable set: protocols whose token trades, with a real market cap and at least
 * $5M of TVL, never exchanges, never a derivative product, and never a category whose
 * token prices something other than TVL.
 */
function comparables(snapshot: Snapshot, model: ModelConstants): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) =>
      !isPreToken(p) &&
      p.category !== 'CEX' &&
      !(p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) &&
      !(p.category !== null && NON_TVL_CATEGORIES.has(p.category)) &&
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd >= model.min_comp_tvl_usd,
  );
}

/** One traded protocol's market-cap-to-TVL ratio, winsorised so outliers cannot steer a category. */
function ratioOf(p: SnapshotProtocol, model: ModelConstants): number {
  const raw = (p.mcap_usd ?? 0) / p.tvl_usd;
  return Math.min(model.ratio_cap, Math.max(model.ratio_floor, raw));
}

/** The median seven-day TVL change across the snapshot: the market's own drift that week. */
export function growthMedian(snapshot: Snapshot): number {
  const changes = snapshot.protocols.map((p) => p.change_7d).filter((c): c is number => c !== null && Number.isFinite(c));
  return changes.length === 0 ? 0 : median(changes);
}

/**
 * Every category's multiple: its traded protocols' median ratio when it has 5 or more,
 * shrunk toward its family median; its family median, shrunk toward the market median,
 * when it has fewer; the market median when it has no family. The market row is keyed
 * by ''. Each row also carries the P25-P75 spread of the ratios its multiple came from.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): Map<string, CategoryMultiple> {
  const comps = comparables(snapshot, model);
  const globalRatios = comps.map((p) => ratioOf(p, model));
  const globalMedian = median(globalRatios);
  const groups = new Map<string, SnapshotProtocol[]>();
  for (const p of comps) {
    const key = p.category ?? 'Uncategorised';
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }
  const familyRatios = (family: string): number[] =>
    comps.filter((p) => familyOf(p.category ?? '') === family).map((p) => ratioOf(p, model));
  const out = new Map<string, CategoryMultiple>();
  out.set('', {
    category: 'All categories',
    comps: comps.length,
    median_ratio: round4(globalMedian),
    multiple: round4(globalMedian),
    family: null,
    basis: 'global',
    p25_ratio: round4(percentile(globalRatios, 0.25)),
    p75_ratio: round4(percentile(globalRatios, 0.75)),
  });
  for (const [key, members] of groups) {
    const ratios = members.map((p) => ratioOf(p, model));
    const med = median(ratios);
    const family = familyOf(key);
    const famRatios = family === null ? [] : familyRatios(family);
    const famMedian = famRatios.length === 0 ? globalMedian : median(famRatios);
    if (members.length >= 5) {
      const shrunk = (members.length * med + model.shrink_k * famMedian) / (members.length + model.shrink_k);
      out.set(key, {
        category: key,
        comps: members.length,
        median_ratio: round4(med),
        multiple: round4(shrunk),
        family,
        basis: 'category',
        p25_ratio: round4(percentile(ratios, 0.25)),
        p75_ratio: round4(percentile(ratios, 0.75)),
      });
    } else if (famRatios.length >= 3) {
      const shrunk = (famRatios.length * famMedian + model.shrink_k * globalMedian) / (famRatios.length + model.shrink_k);
      out.set(key, {
        category: key,
        comps: famRatios.length,
        median_ratio: round4(med),
        multiple: round4(shrunk),
        family,
        basis: 'family',
        p25_ratio: round4(percentile(famRatios, 0.25)),
        p75_ratio: round4(percentile(famRatios, 0.75)),
      });
    } else {
      out.set(key, {
        category: key,
        comps: members.length,
        median_ratio: round4(med),
        multiple: round4(globalMedian),
        family,
        basis: 'global',
        p25_ratio: round4(percentile(globalRatios, 0.25)),
        p75_ratio: round4(percentile(globalRatios, 0.75)),
      });
    }
  }
  return out;
}

/** A protocol's multiple: its category's row, or the market row when its category has no traded names. */
function multipleFor(p: SnapshotProtocol, table: Map<string, CategoryMultiple>): CategoryMultiple {
  return table.get(p.category ?? 'Uncategorised') ?? table.get('')!;
}

/** The pass-through discount: curator TVL is counted at 0.30 of face, everything else whole. */
function attributionFor(p: SnapshotProtocol, model: ModelConstants): number {
  return p.category !== null && CURATOR_CATEGORIES.has(p.category) ? model.attribution_discount : 1;
}

/**
 * Scale decay: value grows as TVL^beta against the median comparable's TVL, clamped so
 * neither giants nor minnows are priced off the chart.
 */
function scaleFor(tvl: number, refTvl: number, model: ModelConstants): number {
  if (refTvl <= 0 || tvl <= 0) return 1;
  const raw = Math.pow(tvl / refTvl, model.scale_beta - 1);
  return Math.min(model.scale_cap, Math.max(model.scale_floor, raw));
}

/**
 * Maturity as an inverted U: a protocol earns its premium through its first 180 to 540
 * days, peaks at 1.10x, then fades toward 0.87x — a launch that has waited four years is
 * a stalled one, not a gathering one. An unrecorded age takes the neutral 0.95.
 */
function maturityFor(age: number | null, model: ModelConstants): number {
  if (age === null) return model.unknown_age_multiplier;
  if (age < model.maturity_young_days) {
    return 0.9 + 0.15 * (age / model.maturity_young_days);
  }
  if (age <= model.maturity_peak_days) {
    return 1.05 + (model.maturity_peak - 1.05) * Math.sin(((age - model.maturity_young_days) / (model.maturity_peak_days - model.maturity_young_days)) * Math.PI);
  }
  const past = Math.min((age - model.maturity_peak_days) / (4 * 365 - model.maturity_peak_days), 1);
  return Math.max(model.maturity_old, 1.05 - (1.05 - model.maturity_old) * past);
}

/** The confidence grade from the number of comparables behind the multiple actually used. */
function confidenceFor(comps: number): 'high' | 'medium' | 'low' {
  if (comps >= 8) return 'high';
  if (comps >= 3) return 'medium';
  return 'low';
}

/** The generic launch-fit label for a category: what kind of token this business would issue. */
export function launchFitFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator') || c.includes('aggregator')) {
    return 'Curator token — value shared with the underlying markets';
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Governance token for the lending market';
  if (c.includes('dex') || c.includes('amm') || c.includes('liquidity manager')) return 'Governance or fee-share token for the exchange';
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('perp') || c.includes('basis')) {
    return 'Governance token for the trading venue';
  }
  if (c.includes('rwa')) return 'Governance token for the asset platform';
  if (c.includes('stable') || c.includes('wrapper')) return 'Governance token for the stable asset';
  if (c.includes('staking') || c.includes('restak')) return 'Governance token for the staking protocol';
  if (c.includes('insurance')) return 'Governance token for the cover pool';
  if (c.includes('payment') || c.includes('chain')) return 'Network token for the chain';
  if (c.includes('governance') || c.includes('incentive')) return 'Governance token for the incentives programme';
  return 'Governance token, if the protocol issues one';
}

export interface ImpliedValue {
  implied: number;
  low: number;
  high: number;
  multiple: number;
  comps: number;
  confidence: 'high' | 'medium' | 'low';
  basis: 'category' | 'family' | 'global';
  growthPct: number;
  momentumMult: number;
  maturityMult: number;
  attribution: number;
  scaleMult: number;
  age: number | null;
}

/** The snapshot-wide figures the scorer needs beside the multiples table. */
export interface TableMeta {
  growthMedian: number;
  refTvl: number;
}

/** The median TVL of the cleaned comparable set: the size a protocol is decayed against. */
export function compMedianTvl(snapshot: Snapshot, model: ModelConstants = MODEL): number {
  const tvls = comparables(snapshot, model).map((p) => p.tvl_usd);
  return tvls.length === 0 ? 0 : median(tvls);
}

/** The five factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  table: Map<string, CategoryMultiple>,
  model: ModelConstants = MODEL,
  meta: TableMeta = { growthMedian: 0, refTvl: 0 },
): ImpliedValue {
  const age = ageDays(asOf, protocol.listed_at);
  const row = multipleFor(protocol, table);
  const attribution = attributionFor(protocol, model);
  // The comparables behind the multiple actually used — zero when the category has no
  // traded name at all and the market median is the fallback.
  const hasOwnRow = table.has(protocol.category ?? 'Uncategorised');
  const comps = hasOwnRow ? row.comps : 0;
  const scaleMult = scaleFor(protocol.tvl_usd, meta.refTvl, model);
  const growthPct =
    protocol.change_7d === null
      ? 0
      : Math.min(model.growth_cap, Math.max(model.growth_floor, protocol.change_7d - meta.growthMedian));
  const momentumMult = 1 + (growthPct / 100) * model.growth_weight;
  const maturityMult = maturityFor(age, model);
  const priced = (multiple: number): number =>
    Math.max(1, Math.round(Math.min(protocol.tvl_usd * attribution * multiple * scaleMult * momentumMult * maturityMult, protocol.tvl_usd * model.value_cap_x_tvl)));
  return {
    implied: priced(row.multiple),
    low: priced(row.p25_ratio),
    high: priced(row.p75_ratio),
    multiple: row.multiple,
    comps,
    confidence: confidenceFor(comps),
    basis: row.basis,
    growthPct: round4(growthPct),
    momentumMult: round4(momentumMult),
    maturityMult: round4(maturityMult),
    attribution,
    scaleMult: round4(scaleMult),
    age,
  };
}

// ------------------------------------------------------------------ farm plans
//
// A farm plan is derived from the protocol's own record: its category picks the playbook, its
// cheapest chain picks the gas budget, its TVL picks the position size, and its age picks the
// holding window. Every step names an action, what it costs and how long it takes; the risk
// step names the way this category actually loses money. One capital budget, split 60/40
// across the two positions — the second tranche is never new money — and a step that only
// reads costs $0.

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and re-check it weekly.`;
  return s;
}

/** The cheapest chain a protocol runs on, from a fixed low-fee preference order; never Bitcoin by default. */
function bestChain(p: SnapshotProtocol): string {
  const preference = [
    'Base',
    'Arbitrum',
    'Optimism',
    'Solana',
    'Polygon',
    'Avalanche',
    'Linea',
    'Scroll',
    'zkSync Era',
    'Mantle',
    'Mode',
    'Blast',
    'Ink',
    'Ethereum',
  ];
  for (const chain of preference) if (p.chains.includes(chain)) return chain;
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

function playbookFor(p: SnapshotProtocol, coreAmt: number, deepenAmt: number, chain: string): Playbook {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  const core = `$${coreAmt}`;
  const deep = `$${deepenAmt}`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      core: `Supply ${core} of ETH as collateral to ${n} on ${chain} and borrow USDC against it at no more than 45% loan-to-value.`,
      deepen: `Repay part of the borrow, re-borrow once, and supply the borrowed USDC back into the market with the ${deep} tranche, so the wallet shows both sides working.`,
      weekly: `Check the position's health factor and top up collateral or repay part of the borrow whenever it drifts toward 1.6.`,
      risk: `Liquidation is the loss here: if the ETH collateral's price falls and the health factor crosses 1.0, the position is sold at a penalty. Stablecoin collateral would only fail on a depeg or an oracle error, so the buffer stays wide either way.`,
    };
  }
  if (c.includes('dex') || c.includes('amm') || c.includes('liquidity manager')) {
    return {
      core: `Provide ${core} of liquidity to ${n}'s busiest stablecoin or ETH pool on ${chain}, split evenly between the pair's two assets.`,
      deepen: `Move the ${deep} tranche into a second pool or a tighter price range, so the wallet holds two distinct liquidity positions.`,
      weekly: `Collect the accrued fees and re-centre the range if the price has drifted to its edge; an out-of-range position earns nothing.`,
      risk: `Impermanent loss is the loss here: if one asset in the pair runs away, withdrawing returns less than holding would have, so favour correlated pairs.`,
    };
  }
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('perp')) {
    return {
      core: `Deposit ${core} of USDC as margin on ${n} and open one small long and one small short on different markets, each under 2x leverage.`,
      deepen: `Close one position and re-open it in the opposite direction with the ${deep} tranche, so the account shows genuine two-way trading.`,
      weekly: `Trade one small hedged position a week to keep the account active, and never let weekly volume chasing push leverage past 2x.`,
      risk: `Liquidation and funding are the losses here: a leveraged position can be closed at the worst price, and a crowded side pays funding every few hours.`,
    };
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('aggregator')) {
    return {
      core: `Deposit ${core} of USDC into a ${n}-curated vault on ${chain} — pick the vault with the longest track record. The vault lends into underlying markets such as Morpho or Euler, so a curator token, if one ever comes, splits value with those markets: treat the launch odds as lower than a standalone protocol's.`,
      deepen: `Split the ${deep} tranche across a vault on another chain ${n} curates, so the wallet holds curator positions in two markets.`,
      weekly: `Read the vault's allocation update and confirm the underlying markets are ones you would lend to yourself; move if the collateral quality drops.`,
      risk: `Curator risk is the loss here: the vault's yield comes from lending markets the curator chose, and bad debt in one is shared by every depositor in it.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      core: `Subscribe ${core} to ${n}'s tokenised real-world asset on ${chain}, completing any eligibility check its own site asks for first.`,
      deepen: `Hold the asset through one full distribution or NAV update cycle, then add the ${deep} tranche so the wallet shows repeat use.`,
      weekly: `Verify the latest attestation or NAV report was published on schedule; a missed report is a reason to redeem at the next window.`,
      risk: `Issuer risk is the loss here: the token is a claim on an off-chain asset, redemptions run in windows, and a failed issuer leaves holders as creditors.`,
    };
  }
  if (c.includes('basis') || c.includes('cede')) {
    return {
      core: `Deposit ${core} of USDC into ${n}'s basis-trading vault on ${chain}, which holds the spot asset against a short perpetual hedge.`,
      deepen: `Keep the deposit through one funding-rate cycle, then add the ${deep} tranche so the position spans two different funding regimes.`,
      weekly: `Check the vault's reported funding yield; two negative weeks in a row means the trade is paying to be open, not earning.`,
      risk: `Funding and custody are the losses here: the hedge lives on an exchange, so a funding flip or an exchange failure hits the vault directly.`,
    };
  }
  if (c.includes('staking') || c.includes('restak')) {
    return {
      core: `Stake ${core} of the chain's native asset through ${n} on ${chain} and keep the staking receipt token in the same wallet.`,
      deepen: `Use the receipt token once in a lending or liquidity market ${n} integrates with, spending the ${deep} tranche there, so the wallet shows the receipt actually working.`,
      weekly: `Confirm rewards are accruing and note the unbonding period in your farm log, so an exit is planned, never improvised.`,
      risk: `Slashing and lock-up are the losses here: a validator fault can cut the stake, and unstaking can take days or weeks during which the price still moves.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      core: `Buy ${core} of cover from ${n} on ${chain} against a protocol you actually use, and keep the policy in the wallet.`,
      deepen: `Renew or extend the cover once before it lapses with the ${deep} tranche, so the wallet shows a second purchase rather than a single visit.`,
      weekly: `Check the cover's remaining term and the pool's capacity; capacity shrinking fast after an incident is your signal to decide early.`,
      risk: `Underwriting risk cuts both ways here: cover can be repriced or paused after an exploit, and a claim is judged against the policy's exact wording.`,
    };
  }
  if (c.includes('stable') || c.includes('wrapper')) {
    return {
      core: `Mint ${core} of ${n}'s stable asset on ${chain} against its accepted collateral, or buy it and deposit it into its savings vault.`,
      deepen: `Use the stable asset once — a payment, a lend, or a liquidity deposit — moving the ${deep} tranche through it so the wallet shows circulation.`,
      weekly: `Check the peg and the collateral report; a stablecoin trading under $0.995 for days is a depeg warning.`,
      risk: `Depeg is the loss here: the asset is worth its collateral and its redemption path, and both can fail faster than a bank run allows exits.`,
    };
  }
  if (c.includes('payment') || c.includes('chain')) {
    return {
      core: `Bridge ${core} of USDC to ${chain} and make ${n}'s core action — a transfer, a payment, or a deposit in its flagship app — from the fresh wallet.`,
      deepen: `Repeat the core action from a second address you control with the ${deep} tranche, the way a real user of the network would.`,
      weekly: `Make one genuine transaction a week on the chain, so the wallet's history reads as use.`,
      risk: `Bridge risk is the loss here: funds in transit sit in the bridge's contracts, so bridge in tranches and never more than the position needs.`,
    };
  }
  if (c.includes('governance') || c.includes('incentive')) {
    return {
      core: `Deposit ${core} into the incentivised pool ${n} points at on ${chain} and register the wallet wherever its rewards page asks.`,
      deepen: `Take part in one governance vote or gauge weighting with the ${deep} tranche's weight, and keep the vote receipt.`,
      weekly: `Re-check the incentive schedule; programmes re-weight pools without notice, and yesterday's best pool is often tomorrow's diluted one.`,
      risk: `Dilution is the loss here: rewards are shared by everyone farming them, so the real yield is usually a fraction of the headline rate.`,
    };
  }
  // Yield, Farm, Leveraged Farming and everything else: a vault deposit.
  return {
    core: `Deposit ${core} of USDC into ${n}'s flagship vault on ${chain} and keep the vault shares in the wallet.`,
    deepen: `After the first rewards land, claim them once and re-deposit the ${deep} tranche, so the wallet shows a full earn cycle.`,
    weekly: `Compare the vault's realised yield with its advertised rate and check what the strategy currently holds; a silent strategy change is a reason to leave.`,
    risk: `Strategy risk is the loss here: the vault lends or farms the deposit somewhere else, and that somewhere else is where the loss would happen.`,
  };
}

/**
 * A protocol's farm plan: five steps, each an action with a cost and a time, derived from
 * the protocol's own record — its category, its chains, its TVL, its seven-day flow and
 * its age. One capital budget, split 60/40; a step that only reads costs $0. No name is
 * special-cased.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = bestChain(p);
  const capital = capitalFor(p);
  const coreAmt = Math.round(capital * 0.6);
  const deepenAmt = capital - coreAmt;
  const hold = holdDaysFor(age);
  const book = playbookFor(p, coreAmt, deepenAmt, chain);
  const sizeNote =
    p.tvl_usd >= 500_000_000
      ? ` $${capital} into a pool this size buys a rounding-error share of any drop — size this for the yield, not the airdrop.`
      : p.tvl_usd < 50_000_000
        ? ` A pool this small pays a bigger share per dollar, so cap the exposure at $${capital} and expect sharp moves.`
        : '';
  const flowNote =
    p.change_7d !== null && p.change_7d <= -15
      ? ` TVL is down ${Math.abs(p.change_7d).toFixed(1)}% in seven days, so wait for the outflow to slow before adding the second tranche.`
      : p.change_7d !== null && p.change_7d >= 30
        ? ` TVL jumped ${p.change_7d.toFixed(1)}% in a week — check what drove it (a new vault, an incentive?) before adding more.`
        : '';
  return [
    {
      text: `Set up a fresh wallet for ${p.name} alone, fund it on ${chain} with ${gasFor(chain)}, and keep its seed phrase offline.`,
      cost: gasFor(chain),
      time: '10 minutes',
    },
    {
      text: `${book.core}${sizeNote}`,
      cost: `$${coreAmt} of the $${capital} budget, plus under $10 of transaction fees`,
      time: '15 minutes to set up',
    },
    {
      text: `${flowNote.trim() === '' ? '' : `${flowNote.trim()} `}${book.deepen}`,
      cost: 'no new capital — the second tranche of the same budget, plus under $10 of fees',
      time: '15 minutes',
    },
    {
      text: `${book.weekly} Hold the position for at least ${hold} days so the activity spans more than one weekly snapshot, and log every transaction with its date in a farm log.`,
      cost: '$0 to check; under $5 of gas only if you move anything',
      time: `10 minutes a week, ${hold} days total`,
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
  const meta: TableMeta = { growthMedian: growthMedian(snapshot), refTvl: compMedianTvl(snapshot, model) };
  const screen = makeDerivativeScreen(snapshot);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug is covered, whatever the screen below would say.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: the largest pre-token protocols below the floor that pass the quality
  // floor and the derivative screen — no bleeding worse than -35% in seven days, at least
  // one chain recorded, and no wrapped, staked, bridged or versioned product, no exchange,
  // and no deployment of a parent brand.
  const early = snapshot.protocols
    .filter(
      (p) =>
        !chosen.has(p.slug) &&
        isPreToken(p) &&
        !screen(p) &&
        p.tvl_usd < snapshot.floor_usd &&
        p.tvl_usd >= EARLY_MIN_TVL_USD &&
        !(p.change_7d !== null && p.change_7d < EARLY_BLEED_PCT) &&
        p.chains.length > 0,
    )
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const watch = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => ({ p, v: impliedValue(p, snapshot.as_of, table, model, meta) }));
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
    launch_fit: launchFitFor(s.p),
    model: {
      category_multiple: s.v.multiple,
      comps: s.v.comps,
      confidence: s.v.confidence,
      basis: s.v.basis,
      value_low_usd: s.v.low,
      value_high_usd: s.v.high,
      growth_pct: s.v.growthPct,
      momentum_multiplier: s.v.momentumMult,
      maturity_multiplier: s.v.maturityMult,
      attribution_discount: s.v.attribution,
      scale_multiplier: s.v.scaleMult,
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
    growth_median_pct: round4(growthMedian(snapshot)),
    categories,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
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
    if (!(r.model.value_low_usd > 0) || !(r.model.value_high_usd >= r.model.value_low_usd)) return `${r.slug} has a broken value range`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
