//! Classic draft rules, ported from `src/lib/game/draft.ts` and `draft-analysis.ts` for native
//! calibration: seeded franchise and jackpot rolls, extra packs, and joint player/franchise legality.
//! Rolls follow the same seeded streams as the app; calibration needs the rules, not byte parity.
use engine::random::{random_stream, shuffle, Mulberry32};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Uniqueness { Franchise, Pack, Player }

pub const SLOTS: [&str; 16] = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH", "SP1", "SP2", "SP3", "CL", "RP1", "RP2", "RP3"];
pub const ALL_OPEN: u16 = u16::MAX;

/// Jackpot and extra-pack allowances; the defaults mirror `src/lib/game/rules.ts`.
#[derive(Clone, Copy, Debug)]
pub struct Rules { pub extra_packs: u32, pub guaranteed: usize, pub chance: f64, pub size: usize, pub shortlist: usize }
impl Default for Rules { fn default() -> Self { Self { extra_packs: 2, guaranteed: 2, chance: 0.2, size: 6, shortlist: 8 } } }

/// One draftable season. Index order is season-id order, so sorting indexes sorts by identity.
pub struct Card {
    pub season_id: String,
    pub player: u32,
    pub franchise: u32,
    /// What the roster may hold once besides the player: the franchise in Classic, or a theme's
    /// franchise-decade pack or the card itself (`theme-pool.ts`'s `unique`).
    pub group: u32,
    pub decade: i32,
    /// Bit `i` set when the season may fill `SLOTS[i]`.
    pub slots: u16,
    pub value: f64,
    pub priced: usize,
    /// Composite batting and pitching WAR/162, the candidate list's default order; `None` when unranked.
    pub war: [Option<f64>; 2],
}

/// Draftable seasons, with jackpot candidates pre-ranked: best first, or worst first for a theme's bust packs.
pub struct Pool { pub cards: Vec<Card>, pub jackpot: Vec<usize>, pub unique: Uniqueness }

#[derive(Clone, Debug, PartialEq)]
pub enum Roll { Team { franchise: u32, decade: i32 }, Jackpot(Vec<usize>) }

impl Roll {
    pub fn contains(&self, pool: &Pool, card: usize) -> bool {
        match self {
            Roll::Team { franchise, decade } => pool.cards[card].franchise == *franchise && pool.cards[card].decade == *decade,
            Roll::Jackpot(cards) => cards.contains(&card),
        }
    }
}

/// The legal pool after the current picks: unused seasons for open slots, and cached viability.
/// `witness` is one completed roster, found lazily; most seasons are judged by repairing it.
struct Analysis { unused: Vec<usize>, plentiful: bool, pairs: Pairs, witness: Option<Option<Witness>>, viability: HashMap<(u32, u32, usize), bool> }

pub struct Draft {
    /// (slot, card, from a jackpot) in pick order.
    pub picks: Vec<(usize, usize, bool)>,
    pub open: u16,
    pub packs: Vec<Roll>,
    pub current: Option<Roll>,
    /// Franchise packs set aside for an added pack; later rolls skip them while anything else remains.
    passed: Vec<(u32, i32)>,
    extras_used: u32,
    used_players: HashSet<u32>,
    /// Players any jackpot in this draft has dealt; later jackpots skip them.
    shown: HashSet<u32>,
    used_groups: HashSet<u32>,
    guaranteed: Vec<usize>,
    random: Mulberry32,
    analysis: Option<Analysis>,
}

fn open_slots(open: u16) -> Vec<usize> { (0..SLOTS.len()).filter(|slot| open & (1 << slot) != 0).collect() }

/// Each open slot has `n` distinct players (under `Player` uniqueness) or `n` groups with `n` distinct players apiece.
fn plentiful(pool: &Pool, cards: &[usize], slots: &[usize]) -> bool {
    let n = slots.len();
    if pool.unique == Uniqueness::Player {
        return slots.iter().all(|&slot| {
            let mut players = HashSet::new();
            for &card in cards {
                let item = &pool.cards[card];
                if item.slots & (1 << slot) == 0 { continue; }
                players.insert(item.player);
                if players.len() >= n { return true; }
            }
            false
        });
    }
    slots.iter().all(|&slot| {
        let mut by_franchise: HashMap<u32, HashSet<u32>> = HashMap::new();
        for &card in cards {
            let item = &pool.cards[card];
            if item.slots & (1 << slot) == 0 { continue; }
            let players = by_franchise.entry(item.group).or_default();
            if players.len() < n { players.insert(item.player); }
        }
        by_franchise.values().filter(|players| players.len() >= n).count() >= n
    })
}

type Pairs = HashMap<usize, Vec<(u32, u32)>>;
/// A completed assignment: slot to (group, player).
type Witness = HashMap<usize, (u32, u32)>;

/// Distinct (group, player) options per slot.
fn pairs(pool: &Pool, cards: &[usize], slots: &[usize]) -> Pairs {
    let mut pairs: Pairs = slots.iter().map(|&slot| (slot, Vec::new())).collect();
    for &card in cards {
        let item = &pool.cards[card];
        for &slot in slots {
            if item.slots & (1 << slot) != 0 { pairs.get_mut(&slot).unwrap().push((item.group, item.player)); }
        }
    }
    for list in pairs.values_mut() { list.sort_unstable(); list.dedup(); }
    pairs
}

/// Exact search for distinct players and groups filling `slots`, avoiding the used ones: a full assignment or `None`.
fn search_jointly(pairs: &Pairs, slots: &[usize], players: &mut Vec<u32>, groups: &mut Vec<u32>) -> Option<Witness> {
    type Failed = HashSet<(Vec<usize>, Vec<u32>, Vec<u32>)>;
    fn search(remaining: &[usize], pairs: &Pairs, players: &mut Vec<u32>, groups: &mut Vec<u32>, assigned: &mut Witness, failed: &mut Failed) -> bool {
        if remaining.is_empty() { return true; }
        let (mut sorted_players, mut sorted_groups) = (players.clone(), groups.clone());
        sorted_players.sort_unstable();
        sorted_groups.sort_unstable();
        let key = (remaining.to_vec(), sorted_players, sorted_groups);
        if failed.contains(&key) { return false; }
        let free = |slot: usize, players: &Vec<u32>, groups: &Vec<u32>| -> Vec<(u32, u32)> {
            pairs[&slot].iter().copied().filter(|(group, player)| !groups.contains(group) && !players.contains(player)).collect()
        };
        let mut chosen = remaining[0];
        let mut options = free(chosen, players, groups);
        for &slot in &remaining[1..] {
            let available = free(slot, players, groups);
            if available.len() < options.len() { chosen = slot; options = available; }
        }
        let next: Vec<usize> = remaining.iter().copied().filter(|&slot| slot != chosen).collect();
        for (group, player) in options {
            players.push(player);
            groups.push(group);
            assigned.insert(chosen, (group, player));
            let possible = next.iter().all(|&slot| pairs[&slot].iter().any(|(g, p)| !groups.contains(g) && !players.contains(p)));
            if possible && search(&next, pairs, players, groups, assigned, failed) { return true; }
            players.pop();
            groups.pop();
            assigned.remove(&chosen);
        }
        failed.insert(key);
        false
    }
    let mut assigned = Witness::new();
    search(slots, pairs, players, groups, &mut assigned, &mut HashSet::new()).then_some(assigned)
}

/// Whether `witness` still fills `slots` once `player` and `group` are taken: the clashing slots (at most two)
/// each get another free pair, greedily. False only means "search instead".
fn repairs(pairs: &Pairs, witness: &Witness, slots: &[usize], player: u32, group: u32) -> bool {
    let clash: Vec<usize> = slots.iter().copied().filter(|slot| witness[slot].1 == player || witness[slot].0 == group).collect();
    if clash.is_empty() { return true; }
    let mut players: HashSet<u32> = HashSet::from([player]);
    let mut groups: HashSet<u32> = HashSet::from([group]);
    for slot in slots.iter().filter(|slot| !clash.contains(slot)) {
        players.insert(witness[slot].1);
        groups.insert(witness[slot].0);
    }
    clash.iter().all(|slot| match pairs[slot].iter().find(|(g, p)| !players.contains(p) && !groups.contains(g)) {
        Some(&(g, p)) => { players.insert(p); groups.insert(g); true }
        None => false,
    })
}

impl Draft {
    pub fn new(seed: u32, rules: &Rules) -> Self {
        let mut order: Vec<usize> = (0..SLOTS.len()).collect();
        shuffle(&mut order, &mut random_stream(seed, "jackpot"));
        Self {
            picks: Vec::new(), open: ALL_OPEN, packs: Vec::new(), current: None, passed: Vec::new(), extras_used: 0,
            used_players: HashSet::new(), shown: HashSet::new(), used_groups: HashSet::new(),
            guaranteed: order[..rules.guaranteed.min(SLOTS.len())].to_vec(),
            random: random_stream(seed, "draft"), analysis: None,
        }
    }

    pub fn extras_left(&self, rules: &Rules) -> u32 { rules.extra_packs - self.extras_used }

    fn analysis(&mut self, pool: &Pool) -> &mut Analysis {
        if self.analysis.is_none() {
            let open = self.open;
            let unused: Vec<usize> = (0..pool.cards.len()).filter(|&card| {
                let item = &pool.cards[card];
                item.slots & open != 0 && !self.used_players.contains(&item.player) && !self.used_groups.contains(&item.group)
            }).collect();
            let slots = open_slots(open);
            let plentiful = plentiful(pool, &unused, &slots);
            let pairs = if plentiful { Pairs::new() } else { pairs(pool, &unused, &slots) };
            self.analysis = Some(Analysis { unused, plentiful, pairs, witness: None, viability: HashMap::new() });
        }
        self.analysis.as_mut().unwrap()
    }

    /// Open slots, in roster order, the card can fill while leaving the rest of the roster completable.
    pub fn legal_slots(&mut self, pool: &Pool, card: usize) -> Vec<usize> {
        let open = self.open;
        let analysis = self.analysis(pool);
        let item = &pool.cards[card];
        open_slots(open).into_iter().filter(|&slot| {
            if item.slots & (1 << slot) == 0 { return false; }
            if analysis.plentiful { return true; }
            let key = (item.player, item.group, slot);
            if let Some(&viable) = analysis.viability.get(&key) { return viable; }
            let all = open_slots(open);
            let witness = analysis.witness.get_or_insert_with(|| search_jointly(&analysis.pairs, &all, &mut Vec::new(), &mut Vec::new()));
            let others: Vec<usize> = all.into_iter().filter(|&other| other != slot).collect();
            let viable = witness.as_ref().is_some_and(|witness| repairs(&analysis.pairs, witness, &others, item.player, item.group)
                || search_jointly(&analysis.pairs, &others, &mut vec![item.player], &mut vec![item.group]).is_some());
            analysis.viability.insert(key, viable);
            viable
        }).collect()
    }

    /// Unused seasons with a legal slot, optionally only those the roll deals.
    pub fn available(&mut self, pool: &Pool, roll: Option<&Roll>) -> Vec<usize> {
        let unused = self.analysis(pool).unused.clone();
        unused.into_iter().filter(|&card| roll.is_none_or(|roll| roll.contains(pool, card)) && !self.legal_slots(pool, card).is_empty()).collect()
    }

    /// Deals one best season per player for every open slot, round-robin across seeded slot order.
    fn next_jackpot(&mut self, pool: &Pool, rules: &Rules) -> Option<Roll> {
        let slots = open_slots(self.open);
        let mut options: Vec<Vec<usize>> = (0..slots.len()).map(|_| Vec::new()).collect();
        let mut players: Vec<HashSet<u32>> = (0..slots.len()).map(|_| HashSet::new()).collect();

        // `Pool::jackpot` is pre-ranked by value, so the first card retained for a player is their
        // best legal season at that slot.
        for &card in &pool.jackpot {
            let item = &pool.cards[card];
            if self.used_players.contains(&item.player) || self.used_groups.contains(&item.group) { continue; }
            for slot in self.legal_slots(pool, card) {
                if let Some(index) = slots.iter().position(|&open| open == slot) {
                    if players[index].insert(item.player) { options[index].push(card); }
                }
            }
        }

        let mut options: Vec<Vec<usize>> = options.into_iter().filter(|options| !options.is_empty()).collect();
        if options.is_empty() { return None; }
        shuffle(&mut options, &mut self.random);

        let mut cards = Vec::with_capacity(rules.size);
        while cards.len() < rules.size {
            let mut dealt = false;
            for slot_index in 0..options.len() {
                if cards.len() == rules.size { break; }
                let slot = &options[slot_index];
                let unseen = slot.iter().filter(|&&card| !self.shown.contains(&pool.cards[card].player)).take(rules.shortlist).count();
                let card = if unseen > 0 {
                    slot.iter().filter(|&&card| !self.shown.contains(&pool.cards[card].player)).nth((self.random.next() * unseen as f64) as usize).copied()
                } else {
                    let shortlist = &slot[..slot.len().min(rules.shortlist)];
                    (!shortlist.is_empty()).then(|| shortlist[(self.random.next() * shortlist.len() as f64) as usize])
                };
                let Some(card) = card else { continue };
                let player = pool.cards[card].player;
                cards.push(card);
                for slot in &mut options { slot.retain(|&other| pool.cards[other].player != player); }
                dealt = true;
            }
            if !dealt { break; }
        }
        if cards.is_empty() { return None; }
        cards.sort_unstable();
        self.shown.extend(cards.iter().map(|&card| pool.cards[card].player));
        Some(Roll::Jackpot(cards))
    }

    fn next_roll(&mut self, pool: &Pool, rules: &Rules, forced: bool) -> Roll {
        let all = self.available(pool, None);
        let lucky = self.random.next() < rules.chance;
        if forced || lucky {
            if let Some(jackpot) = self.next_jackpot(pool, rules) { return jackpot; }
        }
        let fresh: Vec<usize> = all.iter().copied().filter(|card| !self.passed.contains(&(pool.cards[*card].franchise, pool.cards[*card].decade))).collect();
        let legal = if fresh.is_empty() { all } else { fresh };
        let teams: Vec<(u32, i32)> = self.packs.iter().filter_map(|roll| match roll { Roll::Team { franchise, decade } => Some((*franchise, *decade)), _ => None }).collect();
        let new_franchises: Vec<usize> = legal.iter().copied().filter(|card| !teams.iter().any(|(f, _)| *f == pool.cards[*card].franchise)).collect();
        let new_decades: Vec<usize> = legal.iter().copied().filter(|card| !teams.contains(&(pool.cards[*card].franchise, pool.cards[*card].decade))).collect();
        let candidates = if !new_franchises.is_empty() { new_franchises } else if !new_decades.is_empty() { new_decades } else { legal };
        let mut franchises: Vec<u32> = candidates.iter().map(|card| pool.cards[*card].franchise).collect();
        franchises.sort_unstable();
        franchises.dedup();
        let franchise = franchises[(self.random.next() * franchises.len() as f64) as usize];
        let mut decades: Vec<i32> = candidates.iter().filter(|card| pool.cards[**card].franchise == franchise).map(|card| pool.cards[*card].decade).collect();
        decades.sort_unstable();
        decades.dedup();
        Roll::Team { franchise, decade: decades[(self.random.next() * decades.len() as f64) as usize] }
    }

    pub fn roll(&mut self, pool: &Pool, rules: &Rules) {
        let forced = self.guaranteed.contains(&self.picks.len());
        let roll = self.next_roll(pool, rules, forced);
        self.packs = vec![roll.clone()];
        self.current = Some(roll);
    }

    pub fn add_pack(&mut self, pool: &Pool, rules: &Rules) {
        assert!(self.extras_left(rules) > 0, "no extra packs left");
        let roll = self.next_roll(pool, rules, false);
        self.packs.push(roll);
        self.current = None;
        self.extras_used += 1;
    }

    pub fn choose_pack(&mut self, pack: usize) {
        let chosen = self.packs[pack].clone();
        for (index, roll) in self.packs.iter().enumerate() {
            if let (true, Roll::Team { franchise, decade }) = (index != pack, roll) { self.passed.push((*franchise, *decade)); }
        }
        self.packs = vec![chosen.clone()];
        self.current = Some(chosen);
    }

    pub fn commit(&mut self, pool: &Pool, card: usize, slot: usize) {
        let roll = self.current.take().expect("roll before picking");
        let item = &pool.cards[card];
        assert!(!self.used_players.contains(&item.player) && !self.used_groups.contains(&item.group) && roll.contains(pool, card) && self.legal_slots(pool, card).contains(&slot), "illegal pick");
        self.picks.push((slot, card, matches!(roll, Roll::Jackpot(_))));
        self.used_players.insert(item.player);
        self.used_groups.insert(item.group);
        self.open &= !(1 << slot);
        self.packs.clear();
        self.analysis = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules() -> Rules { Rules { extra_packs: 0, guaranteed: 16, chance: 1.0, size: 6, shortlist: 8 } }

    fn card(player: u32, franchise: u32, slots: u16, value: f64) -> Card {
        Card {
            season_id: format!("{player:02}:{franchise:02}"),
            player,
            franchise,
            group: franchise,
            decade: 2000,
            slots,
            value,
            priced: 0,
            war: [None, None],
        }
    }

    fn pool(cards: Vec<Card>) -> Pool {
        let mut jackpot: Vec<usize> = (0..cards.len()).collect();
        jackpot.sort_unstable_by(|&left, &right| cards[right].value.total_cmp(&cards[left].value).then_with(|| cards[left].season_id.cmp(&cards[right].season_id)));
        Pool { cards, jackpot, unique: Uniqueness::Franchise }
    }

    fn jackpot(draft: &mut Draft, pool: &Pool, rules: &Rules) -> Vec<usize> {
        draft.roll(pool, rules);
        match draft.current.as_ref() {
            Some(Roll::Jackpot(cards)) => cards.clone(),
            roll => panic!("expected jackpot, got {roll:?}"),
        }
    }

    #[test]
    fn jackpot_deals_six_from_one_open_slot() {
        let pool = pool((0..8).map(|id| card(id, id, 1 << 1, 100.0 - id as f64)).collect());
        let mut draft = Draft::new(7, &rules());
        draft.open = 1 << 1;

        let cards = jackpot(&mut draft, &pool, &rules());

        assert_eq!(cards.len(), 6);
        assert!(cards.iter().all(|&card| pool.cards[card].slots == 1 << 1));
        assert_eq!(cards.iter().map(|&card| pool.cards[card].player).collect::<HashSet<_>>().len(), 6);
    }

    #[test]
    fn jackpot_balances_two_open_slots() {
        let cards = (0..8).map(|id| card(id, id, 1 << 1, 100.0 - id as f64))
            .chain((8..16).map(|id| card(id, id, 1 << 2, 100.0 - id as f64)))
            .collect();
        let pool = pool(cards);
        let mut draft = Draft::new(11, &rules());
        draft.open = (1 << 1) | (1 << 2);

        let cards = jackpot(&mut draft, &pool, &rules());

        assert_eq!(cards.len(), 6);
        assert_eq!(cards.iter().filter(|&&card| pool.cards[card].slots == 1 << 1).count(), 3);
        assert_eq!(cards.iter().filter(|&&card| pool.cards[card].slots == 1 << 2).count(), 3);
    }

    #[test]
    fn jackpot_reuses_shown_players_when_a_slot_has_no_unseen_supply() {
        let pool = pool((0..6).map(|id| card(id, id, (1 << 1) | (1 << 2), 100.0 - id as f64)).collect());
        let mut draft = Draft::new(19, &rules());
        draft.open = (1 << 1) | (1 << 2);

        let first = jackpot(&mut draft, &pool, &rules());
        let shown = draft.shown.clone();
        let picked = &pool.cards[first[0]];
        let (player, franchise) = (picked.player, picked.franchise);
        draft.commit(&pool, first[0], 1);
        let second = jackpot(&mut draft, &pool, &rules());

        assert_eq!(second.len(), 5);
        assert!(second.iter().all(|&card| shown.contains(&pool.cards[card].player)));
        assert!(second.iter().all(|&card| pool.cards[card].player != player && pool.cards[card].franchise != franchise));
    }

    #[test]
    fn jackpot_never_repeats_players_within_a_pack() {
        let mut cards = vec![card(0, 0, 1 << 1, 100.0), card(0, 1, 1 << 1, 99.0)];
        cards.extend((1..8).map(|id| card(id, id + 1, 1 << 1, 100.0 - id as f64)));
        let pool = pool(cards);
        let mut draft = Draft::new(23, &rules());
        draft.open = 1 << 1;

        let cards = jackpot(&mut draft, &pool, &rules());

        assert!(!cards.contains(&1), "only the best season for a player enters the shortlist");
        assert_eq!(cards.iter().map(|&card| pool.cards[card].player).collect::<HashSet<_>>().len(), cards.len());
    }

    #[test]
    fn viability_handles_repair_fallback_dead_ends_and_player_plentifulness() {
        // Two open slots (0 and 1): p0 (group 0) plays 0|1, p1 (group 1) plays 0, p2 (group 2) plays 1 -> both slots viable for p0.
        let swap_pool = pool(vec![
            card(0, 0, (1 << 0) | (1 << 1), 10.0),
            card(1, 1, 1 << 0, 9.0),
            card(2, 2, 1 << 1, 8.0),
        ]);
        let mut draft = Draft::new(1, &rules());
        draft.open = (1 << 0) | (1 << 1);
        assert_eq!(draft.legal_slots(&swap_pool, 0), vec![0, 1]);

        // Without p1 (group 1 at slot 0), p_dead (group 0 at slot 1) blocks p0 (group 0) and leaves nobody for slot 0.
        let dead_pool = pool(vec![
            card(0, 0, (1 << 0) | (1 << 1), 10.0),
            card(2, 2, 1 << 1, 9.0),
            card(3, 0, 1 << 1, 8.0),
        ]);
        let mut dead_draft = Draft::new(2, &rules());
        dead_draft.open = (1 << 0) | (1 << 1);
        assert_eq!(dead_draft.legal_slots(&dead_pool, 0), vec![0]);
        assert_eq!(dead_draft.legal_slots(&dead_pool, 2), Vec::<usize>::new());

        // Under Uniqueness::Player, 2 distinct players per slot is plentiful even when every card has a unique group.
        let mut player_pool = pool(vec![
            card(0, 0, (1 << 0) | (1 << 1), 10.0),
            card(1, 1, (1 << 0) | (1 << 1), 9.0),
        ]);
        player_pool.unique = Uniqueness::Player;
        assert!(plentiful(&player_pool, &[0, 1], &[0, 1]));
    }
}
