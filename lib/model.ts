// Token Launch Radar model: derives category-calibrated implied valuations and chain-aware
// farm plans solely from the frozen DefiLlama snapshot. No protocol name is special-cased.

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  global_median_multiple: number;
  shrinkage_prior: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_bonus_per_extra: number;
  max_extra_chains: number;
}

export const MODEL_VERSION = 'radar-2.0';
export const EARLY_ROWS = 240;
export const LIVE_ROWS = 40;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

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
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  readiness_score: number;
  model: {
    category_multiple: number;
    category_peers: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  readiness_score: number;
  category_multiple: number;
  category_peers: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl_ratio: number | null;
}

export interface CategoryBenchmark {
  category: string;
  live_peers: number;
  median_multiple: number;
  shrunk_multiple: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_pre_tvl_usd: number;
  categories: CategoryBenchmark[];
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function median(values: number[]): number {
  if (values.length === 0) return 0.25;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/**
 * Derive empirical category Mcap/TVL multiples from the snapshot's own live-token protocols,
 * shrunk toward the global median so small-sample categories remain stable.
 */
export function calibrateModel(snapshot: Snapshot): {
  model: ModelConstants;
  categoryMultiples: Map<string, { multiple: number; peers: number; rawMedian: number }>;
  benchmarks: CategoryBenchmark[];
} {
  const allRatios: number[] = [];
  const byCat = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      allRatios.push(ratio);
      if (p.category) {
        const list = byCat.get(p.category) ?? [];
        list.push(ratio);
        byCat.set(p.category, list);
      }
    }
  }
  const globalMedian = round4(clamp(median(allRatios), 0.1, 0.8));
  const model: ModelConstants = {
    global_median_multiple: globalMedian,
    shrinkage_prior: 5,
    multiple_floor: 0.10,
    multiple_cap: 0.55,
    growth_weight: 0.45,
    growth_floor: -50,
    growth_cap: 150,
    maturity_floor: 0.65,
    maturity_range: 0.45,
    maturity_days: 1095,
    unknown_age_days: 365,
    chain_bonus_per_extra: 0.04,
    max_extra_chains: 5,
  };

  const categoryMultiples = new Map<string, { multiple: number; peers: number; rawMedian: number }>();
  const benchmarks: CategoryBenchmark[] = [];
  for (const [category, ratios] of byCat.entries()) {
    const rawMedian = median(ratios);
    const shrunk = (ratios.length * rawMedian + model.shrinkage_prior * globalMedian) / (ratios.length + model.shrinkage_prior);
    const clamped = round4(clamp(shrunk, model.multiple_floor, model.multiple_cap));
    categoryMultiples.set(category, { multiple: clamped, peers: ratios.length, rawMedian: round4(rawMedian) });
    benchmarks.push({
      category,
      live_peers: ratios.length,
      median_multiple: round4(rawMedian),
      shrunk_multiple: clamped,
    });
  }
  benchmarks.sort((a, b) => b.live_peers - a.live_peers || a.category.localeCompare(b.category));
  return { model, categoryMultiples, benchmarks };
}

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  categoryMultiples: Map<string, { multiple: number; peers: number; rawMedian: number }>,
): {
  implied: number;
  catMult: number;
  catPeers: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
  readiness: number;
} {
  const catInfo = protocol.category ? categoryMultiples.get(protocol.category) : undefined;
  const catMult = catInfo ? catInfo.multiple : model.global_median_multiple;
  const catPeers = catInfo ? catInfo.peers : 0;

  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;

  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;

  const extraChains = clamp(Math.max(protocol.chains.length - 1, 0), 0, model.max_extra_chains);
  const chainMult = 1 + extraChains * model.chain_bonus_per_extra;

  const implied = Math.max(1, Math.round(protocol.tvl_usd * catMult * growthMult * maturityMult * chainMult));

  // Readiness score (0-100): TVL scale (0-40) + 7d momentum (0-25) + maturity (0-20) + multi-chain (0-15).
  const tvlScore = clamp((Math.log10(Math.max(protocol.tvl_usd, 1e6)) - 6.7) / 2.8, 0, 1) * 40;
  const momScore = clamp((growthPct + 20) / 100, 0, 1) * 25;
  const matScore = clamp(ageForModel / 730, 0, 1) * 20;
  const chScore = clamp(protocol.chains.length / 5, 0, 1) * 15;
  const readiness = Math.round(tvlScore + momScore + matScore + chScore);

  return {
    implied,
    catMult: round4(catMult),
    catPeers,
    growthPct,
    growthMult: round4(growthMult),
    maturityMult: round4(maturityMult),
    chainMult: round4(chainMult),
    age,
    readiness,
  };
}

function gasProfile(chain: string): { label: string; txUsd: number } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { label: 'Ethereum mainnet', txUsd: 6 };
  if (c === 'bitcoin') return { label: 'Bitcoin', txUsd: 4 };
  if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'hyperliquid l1') return { label: chain, txUsd: 0.05 };
  return { label: chain, txUsd: 0.25 };
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 300;
  if (p.tvl_usd >= 500_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 35;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function primaryActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} USDC as collateral on ${name} (${chain}) and borrow 30% against it to register both supply and borrow volume.`;
  }
  if (c.includes('perpetual') || c.includes('derivative')) {
    return `Deposit $${capital} USDC margin on ${name} (${chain}) and execute 2-3 delta-neutral or low-leverage trades to build volume.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('aggregator')) {
    return `Provide $${capital} of balanced liquidity to ${name}'s primary pool on ${chain} and route one swap through its frontend.`;
  }
  if (c.includes('basis')) {
    return `Allocate $${capital} USDC into ${name}'s basis vault on ${chain} to accrue continuous funding-rate and points exposure.`;
  }
  if (c.includes('curator') || c.includes('allocator')) {
    return `Deposit $${capital} into a curated ${name} vault on ${chain} and hold the receipt shares across multiple epoch snapshots.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} USDC to ${chain} via ${name} in two separate transfers to qualify for bridge-count and volume tiers.`;
  }
  if (c.includes('rwa')) {
    return `Mint or subscribe to $${capital} of ${name}'s yield-bearing RWA token on ${chain} and hold it in your farming wallet.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the native asset via ${name} on ${chain} and keep the liquid receipt token active in DeFi.`;
  }
  return `Deposit $${capital} USDC into ${name}'s core vault on ${chain} and interact with its primary contract.`;
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Verify contract address before signing.`;
  return s;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its primary chain';
  const gas = gasProfile(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeklyGas = Math.max(0.1, round4(gas.txUsd * 2));
  const setupGas = Math.max(0.1, round4(gas.txUsd * 2));
  const gasFmt = (v: number) => (v < 1 ? `$${v.toFixed(2)}` : `$${Math.round(v)}`);

  return [
    {
      text: `Isolate a dedicated farming wallet on ${gas.label} funded with $${capital + Math.ceil(setupGas + weeklyGas * 4)} to cover capital and gas.`,
      cost: `${gasFmt(gas.txUsd)} transfer gas`,
      time: '5 minutes',
    },
    {
      text: primaryActionFor(p, capital, chain),
      cost: `$${capital} capital + ~${gasFmt(setupGas)} gas`,
      time: '15 minutes',
    },
    {
      text: `Perform 1-2 qualifying on-chain actions weekly on ${nameOr(p)} (rebalance, claim/compound, or swap) to avoid single-tx sybil filters.`,
      cost: `~${gasFmt(weeklyGas)}/week in ${gas.label} gas`,
      time: '10 minutes/week',
    },
    {
      text: `Maintain the active position for at least ${hold} days across ${p.chains.length > 1 ? `at least 2 chains (${p.chains.slice(0, 2).join(', ')})` : chain} to capture multi-snapshot weighting.`,
      cost: `$${capital} locked capital (withdrawable)`,
      time: `${hold} days`,
    },
    {
      text: `Check ${p.name}'s official documentation and points dashboard weekly; verify all claim URLs against official announcements before signing.`,
      cost: '$0 (read-only verification)',
      time: '5 minutes/week',
    },
  ];
}

function nameOr(p: SnapshotProtocol): string {
  return p.name;
}

export function buildBoard(snapshot: Snapshot): {
  board: BoardRow[];
  model: ModelConstants;
  benchmarks: CategoryBenchmark[];
} {
  const { model, categoryMultiples, benchmarks } = calibrateModel(snapshot);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlistSet = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();

  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({
    p,
    val: impliedValue(p, snapshot.as_of, model, categoryMultiples),
  }));

  scored.sort((a, b) => b.val.implied - a.val.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const board: BoardRow[] = scored.map((s, i) => ({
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
    token_status: 'pre-token',
    watchlist: watchlistSet.has(s.p.slug),
    age_days: s.val.age,
    implied_value_usd: s.val.implied,
    readiness_score: s.val.readiness,
    model: {
      category_multiple: s.val.catMult,
      category_peers: s.val.catPeers,
      growth_pct: s.val.growthPct,
      growth_multiplier: s.val.growthMult,
      maturity_multiplier: s.val.maturityMult,
      chain_multiplier: s.val.chainMult,
      age_days: s.val.age,
    },
    farm_steps: farmSteps(s.p, s.val.age).map(stepText),
  }));

  return { board, model, benchmarks };
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0)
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
      mcap_tvl_ratio: p.tvl_usd > 0 && p.mcap_usd !== null ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    watchlist: row.watchlist,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    readiness_score: row.readiness_score,
    category_multiple: row.model.category_multiple,
    category_peers: row.model.category_peers,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
  };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, model, benchmarks } = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.watchlist).length;
  const totalPreTvl = board.reduce((acc, r) => acc + r.tvl_usd, 0);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_pre_tvl_usd: totalPreTvl,
    categories: benchmarks,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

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

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
