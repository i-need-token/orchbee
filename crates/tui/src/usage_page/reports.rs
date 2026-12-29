//! What the Session's machines said they used, and which of them is asked next. Each is asked on its
//! own, so a slow one holds up no other.

// module-layer: state

use std::sync::Arc;
use std::time::Duration;

use orchbee_client_exchange::time::Instant;
use orchbee_files_protocol::{UsageAnswer, UsageProgress, UsageReport};
use orchbee_workbench_protocol::{UsageFailure, UsageOutcome, WorkbenchPlacement};

use super::count::Source;

/// Until a machine that reads its records for the first time has a first number to show.
const LOOKING: Duration = Duration::from_millis(200);
/// While it reads the rest of them, its sums still grow.
const GROWING: Duration = Duration::from_secs(1);
/// A machine that was read looks through its folders for each question, so it is asked seldom.
const SETTLED: Duration = Duration::from_secs(20);

/// When a machine is asked.
#[derive(Clone, Copy, Debug)]
enum Turn {
    /// As soon as a person sees a page.
    Now,
    At(Instant),
    /// Its answer is on the way.
    Asked,
}

/// What is known of one machine.
#[derive(Clone, Debug)]
pub(crate) struct Reading {
    pub(crate) machine: WorkbenchPlacement,
    /// Its last report, which stays while it does not answer.
    pub(crate) report: Option<Arc<UsageReport>>,
    /// Why its last answer brought none.
    pub(crate) failure: Option<UsageFailure>,
    turn: Turn,
}

impl Reading {
    const fn unread(machine: WorkbenchPlacement) -> Self {
        Self {
            machine,
            report: None,
            failure: None,
            turn: Turn::Now,
        }
    }

    /// How much of its records is read, while some are not.
    fn progress(&self) -> Option<UsageProgress> {
        self.report.as_ref()?.progress
    }

    /// How long it is left alone after its answer.
    fn pause(&self) -> Duration {
        let reads = |report: &&Arc<UsageReport>| report.progress.is_some();
        match self.report.as_ref().filter(reads) {
            Some(report) if report.rows.minute.is_empty() && self.failure.is_none() => LOOKING,
            Some(_) => GROWING,
            None => SETTLED,
        }
    }
}

/// The machines of the Session, this computer first.
#[derive(Clone, Debug)]
pub(crate) struct Reports(Vec<Reading>);

impl Default for Reports {
    fn default() -> Self {
        // Its answer names the others.
        Self(vec![Reading::unread(WorkbenchPlacement::Local)])
    }
}

impl Reports {
    pub(crate) fn readings(&self) -> &[Reading] {
        &self.0
    }

    pub(crate) fn sources(&self) -> Vec<Source> {
        self.0
            .iter()
            .filter_map(|reading| {
                Some(Source {
                    machine: reading.machine.clone(),
                    report: Arc::clone(reading.report.as_ref()?),
                })
            })
            .collect()
    }

    /// How much of all records is read, from 0 to 1, while a machine still reads some; nothing while
    /// nobody has looked how much there is.
    pub(crate) fn progress(&self) -> Option<f64> {
        let (read, total) = self
            .0
            .iter()
            .filter_map(Reading::progress)
            .map(|progress| (progress.read, progress.total))
            .reduce(|(read, total), (more_read, more)| (read + more_read, total + more))?;
        (total > 0).then(|| read as f64 / total as f64)
    }

    /// The machines that did not say anything yet, not even why.
    pub(crate) fn unheard(&self) -> impl Iterator<Item = &WorkbenchPlacement> {
        self.0
            .iter()
            .filter(|reading| reading.report.is_none() && reading.failure.is_none())
            .map(|reading| &reading.machine)
    }

    /// Whether every machine said all it knows, as far as it answers.
    pub(crate) fn complete(&self) -> bool {
        self.unheard().next().is_none() && self.0.iter().all(|reading| reading.progress().is_none())
    }

    /// Whether a page without an amount means that none is found yet, or that it is still added up,
    /// and not that there is none.
    pub(crate) fn looks_for_records(&self) -> bool {
        let mut reports = self.0.iter().filter_map(|reading| reading.report.as_ref());
        self.unheard().next().is_some()
            || reports.any(|report| report.progress.is_some() || !report.rows.minute.is_empty())
    }

    /// The machines to ask at `now`, each with the version of the report it needs not send again.
    pub(crate) fn due(&self, now: Instant) -> Vec<(WorkbenchPlacement, Option<String>)> {
        self.0
            .iter()
            .filter(|reading| match reading.turn {
                Turn::Now => true,
                Turn::At(at) => now >= at,
                Turn::Asked => false,
            })
            .map(|reading| {
                let known = reading.report.as_ref();
                (
                    reading.machine.clone(),
                    known.map(|report| report.version.clone()),
                )
            })
            .collect()
    }

    /// Waits for the answer of `machine`.
    pub(crate) fn note_asked(&mut self, machine: &WorkbenchPlacement) {
        if let Some(reading) = self.0.iter_mut().find(|known| known.machine == *machine) {
            reading.turn = Turn::Asked;
        }
    }

    /// The machines that wait to be asked again, and until when.
    pub(crate) fn turns(&self) -> impl Iterator<Item = (&WorkbenchPlacement, Instant)> {
        self.0.iter().filter_map(|reading| match reading.turn {
            Turn::At(at) => Some((&reading.machine, at)),
            Turn::Now | Turn::Asked => None,
        })
    }

    /// Stops asking: whatever is on the way is not waited for, and every machine is asked as soon as
    /// a person sees a page again.
    pub(crate) fn rest(&mut self) {
        for reading in &mut self.0 {
            reading.turn = Turn::Now;
        }
    }

    /// Takes what became of the question to `machine`; no outcome is an answer that did not come.
    /// Whether that changes what a page shows.
    pub(crate) fn settle(
        &mut self,
        machine: &WorkbenchPlacement,
        outcome: Option<UsageOutcome>,
        now: Instant,
    ) -> bool {
        let (machines, answer, failure) = match outcome {
            Some(UsageOutcome::Answered { machines, answer }) => (machines, Some(*answer), None),
            Some(UsageOutcome::Failed { machines, reason }) => (machines, None, Some(reason)),
            None => (Vec::new(), None, Some(UsageFailure::Unavailable)),
        };
        let mut changed = false;
        if let Some(reading) = self.0.iter_mut().find(|known| known.machine == *machine) {
            changed = reading.failure != failure;
            reading.failure = failure;
            let knew = reading.report.is_some();
            if let Some(UsageAnswer::Report { report }) = answer {
                reading.report = Some(Arc::from(report));
                changed = true;
            }
            // The first report is what the machine knew already, and the next one brings what is new.
            reading.turn = if knew || reading.report.is_none() {
                Turn::At(now + reading.pause())
            } else {
                Turn::Now
            };
        }
        if !machines.is_empty() {
            changed |= self.follow(machines);
        }
        changed
    }

    /// Goes on with `machines`, the ones there are now. Whether they are others than before.
    fn follow(&mut self, machines: Vec<WorkbenchPlacement>) -> bool {
        if machines
            .iter()
            .eq(self.0.iter().map(|known| &known.machine))
        {
            return false;
        }
        let mut known = std::mem::take(&mut self.0);
        self.0 = machines
            .into_iter()
            .map(
                |machine| match known.iter().position(|reading| reading.machine == machine) {
                    Some(at) => known.swap_remove(at),
                    None => Reading::unread(machine),
                },
            )
            .collect();
        true
    }
}
