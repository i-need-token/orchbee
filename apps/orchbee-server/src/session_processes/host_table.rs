//! The samples of one Terminal Host: the pages of the sample being read, the image and command of
//! every process the Host already described, and the processor time of the sample before, from
//! which rates come.

use super::program::Program;
use orchbee_terminal_protocol::{
    ProcessFacts, ProcessIdentity, ProcessPage, ProcessPageCursor, ProcessRow, ProcessSampleFacts,
    ReadProcesses,
};
use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
};

/// A sample read whole.
pub(super) struct HostSample {
    pub(super) facts: ProcessSampleFacts,
    pub(super) rows: Vec<ProcessRow>,
    programs: HashMap<ProcessIdentity, Arc<Program>>,
    /// Whether a sample before it gave its processes rates.
    rated: bool,
    rates: HashMap<ProcessIdentity, u32>,
}

impl HostSample {
    pub(super) fn program(&self, process: &ProcessFacts) -> Option<&Arc<Program>> {
        self.programs.get(&process.identity)
    }

    /// The processor time `process` used between this sample and the one before, in tenths of a
    /// percent of one core.
    pub(super) fn rate(&self, process: &ProcessFacts) -> Option<u32> {
        self.rates.get(&process.identity).copied()
    }
}

#[derive(Default)]
pub(crate) struct HostTable {
    latest: Option<HostSample>,
    /// The pages of a newer sample read so far.
    reading: Option<(ProcessSampleFacts, Vec<ProcessRow>)>,
}

/// What a page left to do.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Taken {
    /// Another page of the same sample follows.
    More,
    /// A newer sample is whole.
    Whole,
    /// The Host has none newer yet.
    Nothing,
}

impl HostTable {
    /// The read that goes on from what is here.
    pub(crate) fn next_read(&self, others: bool) -> ReadProcesses {
        ReadProcesses {
            after: self
                .reading
                .as_ref()
                .map(|(facts, rows)| ProcessPageCursor {
                    sample: facts.sequence,
                    offset: u32::try_from(rows.len()).unwrap_or(u32::MAX),
                }),
            known: self.latest.as_ref().map(|sample| sample.facts.sequence),
            others,
        }
    }

    /// Drops a half-read sample, whose Host may not answer its next page.
    pub(crate) fn abandon(&mut self) {
        self.reading = None;
    }

    pub(super) fn latest(&self) -> Option<&HostSample> {
        self.latest.as_ref()
    }

    /// Whether the latest sample has rates, which come with the second one.
    pub(super) fn rated(&self) -> bool {
        self.latest.as_ref().is_some_and(|sample| sample.rated)
    }

    /// Takes a page `next_read(others)` asked for.
    pub(crate) fn take(&mut self, page: ProcessPage, others: bool) -> Taken {
        let Some(facts) = page.sample else {
            self.reading = None;
            return Taken::Nothing;
        };
        let read_whole = self
            .latest
            .as_ref()
            .is_some_and(|sample| sample.facts.sequence == facts.sequence);
        if read_whole || (others && !facts.others) {
            self.reading = None;
            return Taken::Nothing;
        }
        let mut rows = match self.reading.take() {
            Some((reading, rows)) if reading.sequence == facts.sequence => rows,
            _ => Vec::new(),
        };
        rows.extend(page.rows);
        if page.next.is_some() {
            self.reading = Some((facts, rows));
            return Taken::More;
        }
        self.finish(facts, rows);
        Taken::Whole
    }

    fn finish(&mut self, facts: ProcessSampleFacts, mut rows: Vec<ProcessRow>) {
        let mut programs = self
            .latest
            .as_mut()
            .map(|sample| std::mem::take(&mut sample.programs))
            .unwrap_or_default();
        let mut listed = HashSet::new();
        let mut rates = HashMap::new();
        let before = self.latest.as_ref().map(|sample| {
            let used: HashMap<ProcessIdentity, u64> = sample
                .rows
                .iter()
                .filter_map(|row| match row {
                    ProcessRow::Process(process) => {
                        Some((process.identity, process.processor_microseconds))
                    }
                    _ => None,
                })
                .collect();
            (sample.facts.clock, used)
        });
        for row in &mut rows {
            let ProcessRow::Process(process) = row else {
                continue;
            };
            listed.insert(process.identity);
            if let Some(text) = process.program.take() {
                programs.insert(process.identity, Arc::new(Program::read(&text)));
            }
            if let Some((clock, used)) = &before
                && let Some(earlier) = used.get(&process.identity)
                && let Some(elapsed) = facts.clock.checked_sub(*clock).filter(|time| *time > 0)
            {
                let spent = process.processor_microseconds.saturating_sub(*earlier);
                rates.insert(
                    process.identity,
                    u32::try_from(spent.saturating_mul(1000) / elapsed).unwrap_or(u32::MAX),
                );
            }
        }
        programs.retain(|identity, _| listed.contains(identity));
        self.latest = Some(HostSample {
            facts,
            rows,
            programs,
            rated: before.is_some(),
            rates,
        });
    }
}
