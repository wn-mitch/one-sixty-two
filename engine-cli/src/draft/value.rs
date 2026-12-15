//! `card-value`: measures what cards are worth in the sim, to check the prepared card values against it.
//! Each card replaces whoever holds its priced slot in a set of context teams; the changed and unchanged
//! teams play the same seeds, and the card's value is the mean change in season run differential.
//! Contexts are the replacement-level roster with its batting order rotated through every spot, or, with
//! `--teams DIR`, the stored replays in DIR (as `/api/replays/{id}` returns them) with their own parks.
use super::rules::{Pool, SLOTS};
use super::{load, request};
use crate::spread::{season_seed, simulation_path};
use engine::season::{draft_team, OpponentMatchups};
use engine::types::{ParkRef, Profile, RosterPick, SeasonRequest};
use engine::{Engine, SeasonOptions};
use rayon::prelude::*;
use serde::Deserialize;
use std::collections::HashSet;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

const USAGE: &str = "Usage: engine card-value [--seasons N] [--seed N] [--teams DIR] < season-ids.txt";

/// The slot's pricing role: starters price as SP1, every reliever as CL.
fn role(slot: usize) -> usize { match slot { 9..=11 => 9, 12..=15 => 12, other => other } }

/// For each slot, the card priced in that role whose value is nearest zero, with no player twice.
fn replacement(pool: &Pool) -> Result<Vec<(usize, usize, bool)>, String> {
    let mut picks = Vec::new();
    let mut players = HashSet::new();
    for (slot, name) in SLOTS.iter().enumerate() {
        let card = (0..pool.cards.len())
            .filter(|&index| {
                let card = &pool.cards[index];
                role(card.priced) == role(slot) && card.slots & (1 << slot) != 0 && !players.contains(&card.player)
            })
            .min_by(|&a, &b| pool.cards[a].value.abs().total_cmp(&pool.cards[b].value.abs()).then(a.cmp(&b)))
            .ok_or(format!("No replacement card for {name}"))?;
        players.insert(pool.cards[card].player);
        picks.push((slot, card, false));
    }
    Ok(picks)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredPick { season_id: String, slot: String }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredReplay {
    model_version: String,
    rules_version: String,
    home_stadium: ParkRef,
    picks: Vec<StoredPick>,
    batting_order: Vec<String>,
    starter_order: Vec<String>,
    relief_roles: Vec<engine::relief::RoleAssignment>,
}

fn card_index(pool: &Pool, id: &str) -> Option<usize> { pool.cards.binary_search_by(|card| card.season_id.as_str().cmp(id)).ok() }

/// Each stored replay in `dir` as a season request.
fn stored_teams(dir: &Path, pool: &Pool, profiles: &[Profile]) -> Result<Vec<SeasonRequest>, String> {
    let mut paths: Vec<PathBuf> = std::fs::read_dir(dir).map_err(|error| format!("{}: {error}", dir.display()))?
        .filter_map(|entry| entry.ok().map(|entry| entry.path())).filter(|path| path.extension().is_some_and(|ext| ext == "json")).collect();
    paths.sort();
    paths.iter().map(|path| {
        let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
        let replay: StoredReplay = serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))?;
        let roster = replay.picks.iter().map(|pick| {
            let card = card_index(pool, &pick.season_id).ok_or(format!("{}: {} is not in the card pool", path.display(), pick.season_id))?;
            Ok(RosterPick { profile: profiles[card].clone(), slot: pick.slot.clone() })
        }).collect::<Result<_, String>>()?;
        Ok(SeasonRequest {
            model_version: replay.model_version, rules_version: replay.rules_version, seed: 0, home_stadium: replay.home_stadium,
            roster, batting_order: replay.batting_order, starter_order: replay.starter_order, relief_roles: replay.relief_roles,
        })
    }).collect()
}

/// `context` with `card` in its priced slot, or None when the card's player is already on the team.
fn swapped(context: &SeasonRequest, pool: &Pool, profiles: &[Profile], card: usize) -> Option<(SeasonRequest, usize)> {
    let profile = &profiles[card];
    if context.roster.iter().any(|pick| pick.profile.player_id == profile.player_id) { return None; }
    let slot = SLOTS[pool.cards[card].priced];
    let mut request = context.clone();
    let pick = request.roster.iter_mut().find(|pick| pick.slot == slot)?;
    let old = std::mem::replace(&mut pick.profile, profile.clone()).season_id;
    for id in request.batting_order.iter_mut().chain(request.starter_order.iter_mut()) { if *id == old { *id = profile.season_id.clone(); } }
    Some((request, card_index(pool, &old)?))
}

/// Context `spot`'s matchups from the unrotated team's. Rows are batter-major, so rotating the challenge
/// batting order left by `spot` rotates each challenge-batting array by that many batters' rows.
fn rotated(base: &[OpponentMatchups], spot: usize) -> Vec<OpponentMatchups> {
    base.iter().map(|matchups| {
        let mut batting = matchups.challenge_batting.clone();
        let pairs = (batting.batter_count * batting.pitcher_count).max(1);
        let rows = spot * batting.pitcher_count;
        let width = |len: usize| rows * len / pairs;
        let (a, b, c, d) = (width(batting.non_contact_cdf.len()), width(batting.region_cdf.len()), width(batting.shift.len()), width(batting.side.len()));
        batting.non_contact_cdf.rotate_left(a);
        batting.region_cdf.rotate_left(b);
        batting.shift.rotate_left(c);
        batting.side.rotate_left(d);
        OpponentMatchups { challenge_batting: batting, opponent_batting: matchups.opponent_batting.clone() }
    }).collect()
}

pub fn card_value(arguments: &[String]) -> Result<(), String> {
    let (mut seasons, mut base, mut teams) = (180u32, 162u32, None);
    let mut rest = arguments.iter();
    while let Some(flag) = rest.next() {
        let value = rest.next().ok_or(USAGE)?;
        match flag.as_str() {
            "--teams" => teams = Some(PathBuf::from(value)),
            "--seasons" | "--seed" => {
                let number = value.parse::<u32>().map_err(|_| USAGE)?;
                if flag == "--seed" { base = number } else if number > 1 { seasons = number } else { return Err(USAGE.into()) }
            }
            _ => return Err(USAGE.into()),
        }
    }
    let engine = Engine::from_json(&std::fs::read_to_string(simulation_path(Path::new("."))?).map_err(|error| error.to_string())?)?;
    let (pool, profiles, park) = load(Path::new("."), None)?;
    let ids: Vec<String> = std::io::stdin().lock().lines().map(|line| line.map_err(|error| error.to_string()))
        .filter(|line| line.as_ref().map_or(true, |text| !text.trim().is_empty()))
        .map(|line| line.map(|text| text.trim().to_string())).collect::<Result<_, _>>()?;
    let tested: Vec<usize> = ids.iter().map(|id| card_index(&pool, id).ok_or(format!("{id} is not a draftable card"))).collect::<Result<_, _>>()?;
    let contexts: Vec<SeasonRequest> = match &teams {
        Some(dir) => stored_teams(dir, &pool, &profiles)?,
        None => {
            let baseline = replacement(&pool)?;
            for &(slot, card, _) in &baseline { eprintln!("[card-value] replacement {:>3}: {} ({:+.1})", SLOTS[slot], pool.cards[card].season_id, pool.cards[card].value); }
            let request = request(&baseline, &pool, &profiles, &park);
            (0..9).map(|spot| { let mut rotated = request.clone(); rotated.batting_order.rotate_left(spot); rotated }).collect()
        }
    };
    let per_context = seasons.div_ceil(contexts.len() as u32);

    // Variant 0 of each context is the unchanged team; variant c + 1 holds tested card c, when it fits.
    let variants: Vec<Vec<Option<(SeasonRequest, usize)>>> = contexts.iter().map(|context| {
        std::iter::once(Some((context.clone(), usize::MAX))).chain(tested.iter().map(|&card| swapped(context, &pool, &profiles, card))).collect()
    }).collect();
    let rosters = variants.iter().flatten().filter(|variant| variant.is_some()).count();
    eprintln!("[card-value] {} contexts, playing {per_context} seasons for each of {rosters} rosters", contexts.len());
    // The replacement contexts are one roster in rotated batting orders, so each variant's matchups are fitted
    // once and rotated; stored teams differ, so each fits its own.
    let rotations = teams.is_none();
    // Per variant and context: each season's run differential, and the tested card's summed line (PA, times on
    // base, total bases, AB, batting runs, steal runs, SB, CS) over those seasons. Variants, contexts and
    // seasons all run in parallel, so the last rosters don't leave cores idle.
    type Played = Option<(Vec<f64>, [f64; 8])>;
    let played: Vec<Vec<Played>> = (0..=tested.len()).into_par_iter().map(|v| {
        let shared = match (rotations, &variants[0][v]) {
            (true, Some((request, _))) => Some(engine.season_matchups(&draft_team(request, &engine.data.bullpen, "challenge", "Your team")?)?),
            _ => None,
        };
        let tested_id = (v > 0).then(|| profiles[tested[v - 1]].season_id.clone());
        (0..contexts.len()).into_par_iter().map(|k| {
            let Some((request, _)) = &variants[k][v] else { return Ok(None) };
            let team = draft_team(request, &engine.data.bullpen, "challenge", "Your team")?;
            let matchups = match &shared { Some(base) => rotated(base, k), None => engine.season_matchups(&team)? };
            let seasons: Vec<(f64, [f64; 8])> = (0..per_context).into_par_iter().map(|season| {
                let seeded = SeasonRequest { seed: season_seed(base, k as u32 * per_context + season), ..request.clone() };
                let result = engine.simulate_prepared(&seeded, &team, &matchups, SeasonOptions::FAST, &mut |_| {})?;
                let mut line = [0.0; 8];
                if let Some(b) = tested_id.as_ref().and_then(|id| result.batting.iter().find(|b| &b.season_id == id)) {
                    let singles = b.h - b.doubles - b.triples - b.hr;
                    line = [b.pa as f64, (b.h + b.bb + b.hbp) as f64, (singles + 2 * b.doubles + 3 * b.triples + 4 * b.hr) as f64, b.ab as f64, b.batting_runs, b.steal_runs, b.sb as f64, b.cs as f64];
                }
                Ok((f64::from(result.runs_for - result.runs_against), line))
            }).collect::<Result<_, String>>()?;
            let mut line = [0.0; 8];
            for (_, season) in &seasons { for (sum, value) in line.iter_mut().zip(season) { *sum += value; } }
            Ok(Some((seasons.into_iter().map(|(runs, _)| runs).collect(), line)))
        }).collect::<Result<_, String>>()
    }).collect::<Result<_, String>>()?;

    let mut output = std::io::BufWriter::new(std::io::stdout().lock());
    for (position, &card) in tested.iter().enumerate() {
        let (mut deltas, mut replaced, mut line) = (Vec::new(), Vec::new(), [0.0; 8]);
        for k in 0..contexts.len() {
            let (Some((test, test_line)), Some((unchanged, _))) = (&played[position + 1][k], &played[0][k]) else { continue };
            replaced.push(pool.cards[variants[k][position + 1].as_ref().unwrap().1].value);
            for (sum, value) in line.iter_mut().zip(test_line) { *sum += value; }
            deltas.extend(test.iter().zip(unchanged).map(|(test, base)| test - base));
        }
        if deltas.len() < 2 {
            writeln!(output, "{}", serde_json::json!({ "seasonId": pool.cards[card].season_id, "contexts": 0 })).map_err(|error| error.to_string())?;
            continue;
        }
        let mean = deltas.iter().sum::<f64>() / deltas.len() as f64;
        let variance = deltas.iter().map(|delta| (delta - mean) * (delta - mean)).sum::<f64>() / (deltas.len() - 1) as f64;
        let price = pool.cards[card].value - replaced.iter().sum::<f64>() / replaced.len() as f64;
        writeln!(output, "{}", serde_json::json!({
            "seasonId": pool.cards[card].season_id, "slot": SLOTS[pool.cards[card].priced], "contexts": replaced.len(),
            "priceRuns": (price * 10.0).round() / 10.0,
            "simRuns": (mean * 10.0).round() / 10.0, "se": ((variance / deltas.len() as f64).sqrt() * 10.0).round() / 10.0,
            "line": line.iter().map(|value| (value / deltas.len() as f64 * 100.0).round() / 100.0).collect::<Vec<_>>(),
        })).map_err(|error| error.to_string())?;
    }
    Ok(())
}
