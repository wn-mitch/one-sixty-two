//! Calibration drafters, ported from `scripts/verification-data.ts`: `random` and `best` fill the
//! first open slot the roll can (at random, or by the best-looking line), `vorp` takes the highest
//! runs above replacement on the table, `packs` also adds packs while that pick sits below a
//! quantile of its slot, and `chalk` fills the first open slot with the list's top card by WAR/162.
//! `scarce` places the card furthest above its slot's median and holds out like `packs`. `vorp` is also the greedy
//! draft the scouting grade measures every roster against (see `design/daily/README.md`).
use super::rules::{Draft, Pool, Roll, Rules, SLOTS};
use engine::random::{random_stream, Mulberry32};
use engine::types::Profile;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Policy { Random, Best, Vorp, Packs, Chalk, Scarce }

impl Policy {
    pub fn parse(name: &str) -> Result<Self, String> {
        match name {
            "random" => Ok(Self::Random), "best" => Ok(Self::Best), "vorp" => Ok(Self::Vorp), "packs" => Ok(Self::Packs), "chalk" => Ok(Self::Chalk), "scarce" => Ok(Self::Scarce),
            _ => Err(format!("Unknown policy {name}; use random, best, vorp, packs, chalk or scarce")),
        }
    }
    pub fn name(self) -> &'static str {
        match self { Self::Random => "random", Self::Best => "best", Self::Vorp => "vorp", Self::Packs => "packs", Self::Chalk => "chalk", Self::Scarce => "scarce" }
    }
}

/// Expected OBP + SLG for hitters; times on base allowed per PA for pitchers (lower is better).
fn line_value(profile: &Profile, hitter: bool) -> f64 {
    if hitter {
        let r = profile.batting_rates.expect("hitter without batting rates");
        let at_bat = 1.0 - r[0] - r[1];
        r[0] + r[1] + r[3] + r[4] + r[5] + r[6] + (r[3] + 2.0 * r[4] + 3.0 * r[5] + 4.0 * r[6]) / at_bat
    } else {
        let r = profile.pitching_rates.expect("pitcher without pitching rates");
        r[0] + r[1] + r[3] + r[4] + r[5] + r[6]
    }
}

/// The highest-valued legal placement in one pack, preferring the card's priced slot.
fn valued_pick(draft: &mut Draft, pool: &Pool, pack: usize) -> (usize, usize, f64) {
    let roll = draft.packs[pack].clone();
    let mut best: Option<(usize, usize, f64)> = None;
    for card in draft.available(pool, Some(&roll)) {
        let slots = draft.legal_slots(pool, card);
        let value = pool.cards[card].value;
        if best.is_some_and(|(_, _, top)| value <= top) { continue; }
        let priced = pool.cards[card].priced;
        best = Some((card, if slots.contains(&priced) { priced } else { slots[0] }, value));
    }
    best.expect("a legal pack has a selectable card")
}

/// Maps a roster slot index onto its pricing-role slot (`SP2`/`SP3` -> `SP1`, `RP1..RP3` -> `CL`).
fn pricing_slot(slot: usize) -> usize {
    match slot { 10 | 11 => 9, 13..=15 => 12, _ => slot }
}

/// The placement that rises furthest above what its slot usually offers (the slot's median card), so a
/// deep slot waits for later packs; also holds out with extra packs like `packs`.
fn scarce_pick(draft: &mut Draft, pool: &Pool, pack: usize, slot_values: &[Vec<f64>]) -> (usize, usize, f64) {
    let roll = draft.packs[pack].clone();
    let mut best: Option<(usize, usize, f64)> = None;
    for card in draft.available(pool, Some(&roll)) {
        for slot in draft.legal_slots(pool, card) {
            let sorted = &slot_values[pricing_slot(slot)];
            let typical = if sorted.is_empty() { 0.0 } else { sorted[sorted.len() / 2] };
            let score = pool.cards[card].value - typical;
            if best.is_none_or(|(_, _, top)| score > top) { best = Some((card, slot, score)); }
        }
    }
    best.expect("a legal pack has a selectable card")
}

/// The card the candidate list shows first for `slot` among every pack on the table: the highest
/// WAR/162 for the slot's role, unranked cards last, ties to the lower season id.
pub fn obvious(draft: &mut Draft, pool: &Pool, packs: &[Roll], slot: usize) -> usize {
    let role = usize::from(slot >= 9);
    let mut top: Option<usize> = None;
    for pack in packs {
        for card in draft.available(pool, Some(pack)) {
            if !draft.legal_slots(pool, card).contains(&slot) { continue; }
            let better = top.is_none_or(|top| match (pool.cards[card].war[role], pool.cards[top].war[role]) {
                (Some(war), Some(best)) => war > best || war == best && card < top,
                (Some(_), None) => true,
                (None, Some(_)) => false,
                (None, None) => card < top,
            });
            if better { top = Some(card); }
        }
    }
    top.expect("a filled slot had a legal card on the table")
}

/// (slot, card, from a jackpot) for each pick, in pick order.
pub type Picks = Vec<(usize, usize, bool)>;

/// Per priced slot, every card value ascending, for the `packs` threshold.
pub fn slot_values(pool: &Pool) -> Vec<Vec<f64>> {
    let mut values = vec![Vec::new(); SLOTS.len()];
    for card in &pool.cards { values[card.priced].push(card.value); }
    for list in &mut values { list.sort_by(f64::total_cmp); }
    values
}

/// Drafts one complete roster; returns (slot, card, from a jackpot) in pick order.
pub fn draft(pool: &Pool, profiles: &[&Profile], rules: &Rules, policy: Policy, seed: u32, add_below: f64, slot_values: &[Vec<f64>]) -> Picks {
    let mut draft = Draft::new(seed, rules);
    let mut random: Mulberry32 = random_stream(seed, "verification-policy");
    while draft.picks.len() < SLOTS.len() {
        draft.roll(pool, rules);
        if matches!(policy, Policy::Vorp | Policy::Packs | Policy::Scarce) {
            let best = |draft: &mut Draft| (0..draft.packs.len()).map(|pack| (pack, if policy == Policy::Scarce { scarce_pick(draft, pool, pack, slot_values) } else { valued_pick(draft, pool, pack) }))
                .reduce(|left, right| if right.1 .2 > left.1 .2 { right } else { left }).unwrap();
            let mut top = best(&mut draft);
            while matches!(policy, Policy::Packs | Policy::Scarce) && draft.extras_left(rules) > 0 && {
                let sorted = &slot_values[pricing_slot(top.1 .1)];
                let value = pool.cards[top.1 .0].value;
                !sorted.is_empty() && value < sorted[((add_below * sorted.len() as f64) as usize).min(sorted.len() - 1)]
            } {
                draft.add_pack(pool, rules);
                top = best(&mut draft);
            }
            if draft.packs.len() > 1 { draft.choose_pack(top.0); }
            draft.commit(pool, top.1 .0, top.1 .1);
            continue;
        }
        let available = draft.available(pool, draft.current.clone().as_ref());
        let open = draft.open;
        let (slot, mut choices) = (0..SLOTS.len()).filter(|slot| open & (1 << slot) != 0).find_map(|slot| {
            let fits: Vec<usize> = available.iter().copied().filter(|&card| draft.legal_slots(pool, card).contains(&slot)).collect();
            (!fits.is_empty()).then_some((slot, fits))
        }).expect("a legal roll has a card for an open slot");
        let offered = draft.packs.clone();
        let card = if policy == Policy::Random {
            choices[(random.next() * choices.len() as f64) as usize]
        } else if policy == Policy::Chalk {
            obvious(&mut draft, pool, &offered, slot)
        } else {
            let hitter = slot < 9;
            choices.sort_by(|&a, &b| {
                let (left, right) = (line_value(profiles[a], hitter), line_value(profiles[b], hitter));
                (if hitter { right.total_cmp(&left) } else { left.total_cmp(&right) }).then(a.cmp(&b))
            });
            choices[0]
        };
        draft.commit(pool, card, slot);
    }
    draft.picks
}
