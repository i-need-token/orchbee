//! The order of the terminals and of the processes inside each. What they use changes with every
//! reading, so a row passes the one before it only when it is ahead by more than noise, and none
//! moves while a person holds one.

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::hash::Hash;

use orchbee_workbench_protocol::{
    ListedProcess, ProcessReference, TerminalPresentationId, TerminalProcesses,
};

use super::values::{Names, Sort};

/// One percent of a core, in tenths of a percent. Below it a program idles, and one reading of an
/// idle program is many times another.
const IDLE: u32 = 10;

/// The last figure of the memory a row shows, in bytes.
const SLIGHT: u64 = 1024 * 1024;

/// What a row is ordered by.
#[derive(Clone, Debug, Eq, PartialEq)]
enum Value {
    Name(String),
    /// Unix milliseconds of its start.
    Started(u64),
    /// Tenths of a percent of a core, none for an idle one; `None` until two readings saw it.
    Processor(Option<u32>),
    Memory,
}

/// What a row is ordered by, and the memory that puts equal ones in order.
#[derive(Clone, Debug, Eq, PartialEq)]
struct Weight {
    value: Value,
    memory: u64,
}

impl Weight {
    /// How the two stand by what they are ordered by.
    fn by_value(&self, other: &Self, reversed: bool) -> Ordering {
        let order = match (&self.value, &other.value) {
            (Value::Name(one), Value::Name(two)) => one.cmp(two),
            (Value::Started(one), Value::Started(two)) => one.cmp(two),
            // What is not known yet stands last in either direction.
            (Value::Processor(None), Value::Processor(Some(_))) => return Ordering::Greater,
            (Value::Processor(Some(_)), Value::Processor(None)) => return Ordering::Less,
            (Value::Processor(one), Value::Processor(two)) => two.cmp(one),
            (Value::Memory, Value::Memory) => other.memory.cmp(&self.memory),
            _ => Ordering::Equal,
        };
        if reversed { order.reverse() } else { order }
    }

    /// How the two stand when nothing holds an order yet.
    fn strict(&self, other: &Self, reversed: bool) -> Ordering {
        self.by_value(other, reversed)
            .then(other.memory.cmp(&self.memory))
    }

    /// Whether a row passes the `other` directly before it.
    fn passes(&self, other: &Self, reversed: bool) -> bool {
        match self.by_value(other, reversed) {
            Ordering::Greater => false,
            Ordering::Equal => {
                self.memory > other.memory && differ(self.memory, other.memory, SLIGHT)
            }
            Ordering::Less => match (&self.value, &other.value) {
                (Value::Processor(Some(one)), Value::Processor(Some(two))) => {
                    differ(u64::from(*one), u64::from(*two), u64::from(IDLE))
                }
                (Value::Memory, Value::Memory) => differ(self.memory, other.memory, SLIGHT),
                _ => true,
            },
        }
    }
}

/// Whether the two differ by more than noise: by at least `least`, and by more than five percent.
const fn differ(one: u64, two: u64, least: u64) -> bool {
    let apart = one.abs_diff(two);
    apart >= least && apart.saturating_mul(20) > if one < two { one } else { two }
}

/// How a person wants the rows, and whether they may move now.
#[derive(Clone, Copy, Debug)]
pub(super) struct Wish {
    pub(super) sort: Sort,
    /// Against the direction `sort` has at first.
    pub(super) reversed: bool,
    /// Nothing changes place; what is new comes last.
    pub(super) held: bool,
}

/// The order the rows stand in, which the next report starts from.
#[derive(Clone, Debug, Default)]
pub(super) struct Order {
    terminals: Vec<TerminalPresentationId>,
    processes: HashMap<TerminalPresentationId, Vec<ProcessReference>>,
}

impl Order {
    /// Adopts what `listed` names.
    pub(super) fn settle(&mut self, listed: &[TerminalProcesses], names: &Names, wish: Wish) {
        settle(
            &mut self.terminals,
            listed
                .iter()
                .map(|terminal| {
                    let id = terminal.presentation_id.clone();
                    let processes = &terminal.processes;
                    let value = match wish.sort {
                        Sort::Name => Value::Name(
                            names
                                .terminals
                                .get(&id)
                                .map(|named| named.name.to_lowercase())
                                .unwrap_or_default(),
                        ),
                        Sort::Running => Value::Started(started(processes)),
                        Sort::Processor => Value::Processor(busy(processor(processes))),
                        Sort::Memory => Value::Memory,
                    };
                    let memory = memory(processes);
                    (id, Weight { value, memory })
                })
                .collect(),
            wish,
        );
        let mut before = std::mem::take(&mut self.processes);
        for terminal in listed {
            let mut order = before.remove(&terminal.presentation_id).unwrap_or_default();
            settle(
                &mut order,
                terminal
                    .processes
                    .iter()
                    .map(|process| {
                        let value = match wish.sort {
                            Sort::Name => Value::Name(process.program.to_lowercase()),
                            Sort::Running => Value::Started(process.started_at),
                            Sort::Processor => Value::Processor(busy(process.processor)),
                            Sort::Memory => Value::Memory,
                        };
                        let memory = process.memory;
                        (process.process, Weight { value, memory })
                    })
                    .collect(),
                wish,
            );
            self.processes
                .insert(terminal.presentation_id.clone(), order);
        }
    }

    pub(super) fn terminals(&self) -> &[TerminalPresentationId] {
        &self.terminals
    }

    pub(super) fn processes(&self, terminal: &TerminalPresentationId) -> &[ProcessReference] {
        self.processes.get(terminal).map_or(&[], Vec::as_slice)
    }
}

fn settle<K: Clone + Eq + Hash>(order: &mut Vec<K>, listed: Vec<(K, Weight)>, wish: Wish) {
    let first = order.is_empty();
    let known: HashSet<K> = order.iter().cloned().collect();
    let new: Vec<K> = listed
        .iter()
        .filter(|(key, _)| !known.contains(key))
        .map(|(key, _)| key.clone())
        .collect();
    let weights: HashMap<K, Weight> = listed.into_iter().collect();
    order.retain(|key| weights.contains_key(key));
    order.extend(new);
    if first {
        order.sort_by(|one, two| weights[one].strict(&weights[two], wish.reversed));
        return;
    }
    if wish.held {
        return;
    }
    for start in 1..order.len() {
        let mut at = start;
        while at > 0 && weights[&order[at]].passes(&weights[&order[at - 1]], wish.reversed) {
            order.swap(at, at - 1);
            at -= 1;
        }
    }
}

/// `share`, with an idle program's as none.
fn busy(share: Option<u32>) -> Option<u32> {
    share.map(|share| if share < IDLE { 0 } else { share })
}

/// The processor time the terminal's processes use together; `None` until one of them has two
/// readings.
pub(super) fn processor(processes: &[ListedProcess]) -> Option<u32> {
    processes
        .iter()
        .filter_map(|process| process.processor)
        .reduce(u32::saturating_add)
}

pub(super) fn memory(processes: &[ListedProcess]) -> u64 {
    processes
        .iter()
        .fold(0, |sum, process| sum.saturating_add(process.memory))
}

/// When the terminal's oldest process started.
pub(super) fn started(processes: &[ListedProcess]) -> u64 {
    processes
        .iter()
        .map(|process| process.started_at)
        .min()
        .unwrap_or(u64::MAX)
}
