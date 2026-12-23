//! The record of which Agent started which, so that an Agent's last answer goes only to the Agent
//! that started it and waits for its result. A start names two terminals and the run in each. It
//! ends when either Agent leaves its terminal, when another run takes its place there, and with the
//! started Agent's terminal; the binding record hands it to the Server that takes the Session over.
//! It holds nothing an Agent said.

use crate::binding_record::{RecordedRun, RecordedStart};
use orchbee_agent_records::RunAnchor;
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

/// How long the Agent of a start may take to be seen in its terminal.
const SEEN_WITHIN: Duration = Duration::from_mins(1);

/// A terminal, as process samples are keyed.
pub(super) type Terminal = (String, String);

/// The starts of Agents by other Agents, by the started Agent's terminal.
pub(super) struct Starts(BTreeMap<Terminal, Start>);

/// The start of one Agent by another.
struct Start {
    starter: (Terminal, RunAnchor),
    agent: Started,
}

enum Started {
    /// Its Agent has not been seen in its terminal since then.
    Awaited(Instant),
    Seen(RunAnchor),
}

/// What one committed sample tells of the published run of its terminal.
pub(super) struct Sampled {
    /// The run before it.
    pub(super) before: Option<RunAnchor>,
    /// The run it shows; it may show none for a while without the end of one.
    pub(super) run: Option<RunAnchor>,
    /// Whether it shows that one ended.
    pub(super) ended: bool,
}

impl Sampled {
    /// The run `seen` earlier, as the sample leaves it: itself, or the process of its own it handed
    /// off to; none once it ended or another took its place.
    fn follow(&self, seen: RunAnchor) -> Option<RunAnchor> {
        match self.run {
            _ if self.ended => None,
            None => Some(seen),
            Some(run) => (run == seen || self.before == Some(seen)).then_some(run),
        }
    }
}

impl Start {
    /// Follows the started Agent through `sample` of its terminal, and tells whether the start
    /// stands. The first run seen there is that Agent's.
    fn follow_started(&mut self, sample: &Sampled, now: Instant) -> bool {
        let seen = match self.agent {
            Started::Seen(seen) => sample.follow(seen),
            Started::Awaited(since) if now.duration_since(since) > SEEN_WITHIN => None,
            Started::Awaited(_) => match sample.run {
                Some(run) => Some(run),
                None => return true,
            },
        };
        if let Some(run) = seen {
            self.agent = Started::Seen(run);
        }
        seen.is_some()
    }

    /// Follows the starter through `sample` of its terminal, and tells whether the start stands.
    fn follow_starter(&mut self, sample: &Sampled) -> bool {
        let seen = sample.follow(self.starter.1);
        if let Some(run) = seen {
            self.starter.1 = run;
        }
        seen.is_some()
    }
}

impl Starts {
    pub(super) const fn new() -> Self {
        Self(BTreeMap::new())
    }

    /// Records that the Agent `starter` started the one in the terminal `started`, which runs as
    /// `run` there, or is not seen there yet.
    pub(super) fn record(
        &mut self,
        started: Terminal,
        run: Option<RunAnchor>,
        starter: (Terminal, RunAnchor),
        now: Instant,
    ) {
        let agent = run.map_or(Started::Awaited(now), Started::Seen);
        self.0.insert(started, Start { starter, agent });
    }

    /// Whether the Agent `starter` started the one that runs as `run` in the terminal `started`.
    pub(super) fn names(
        &self,
        started: &Terminal,
        run: RunAnchor,
        starter: (&Terminal, RunAnchor),
    ) -> bool {
        self.0.get(started).is_some_and(|start| {
            matches!(start.agent, Started::Seen(seen) if seen == run)
                && start.starter.0 == *starter.0
                && start.starter.1 == starter.1
        })
    }

    /// Follows the starts the Agent of `terminal` has part in through one committed `sample` of it.
    pub(super) fn follow(&mut self, terminal: &Terminal, sample: &Sampled, now: Instant) {
        self.0.retain(|started, start| {
            (started != terminal || start.follow_started(sample, now))
                && (start.starter.0 != *terminal || start.follow_starter(sample))
        });
    }

    /// Drops the starts whose started Agent's terminal `retained` no longer names.
    pub(super) fn retain(&mut self, retained: impl Fn(&Terminal) -> bool) {
        self.0.retain(|terminal, _| retained(terminal));
    }

    pub(super) fn clear(&mut self) {
        self.0.clear();
    }

    /// Takes up the starts a binding record kept.
    pub(super) fn carry(&mut self, recorded: &[RecordedStart]) {
        let terminal = |run: &RecordedRun| (run.worker_id.clone(), run.terminal_id.clone());
        self.0.extend(recorded.iter().map(|recorded| {
            (
                terminal(&recorded.started),
                Start {
                    starter: (terminal(&recorded.starter), recorded.starter.run),
                    agent: Started::Seen(recorded.started.run),
                },
            )
        }));
    }

    /// Every start whose Agent has been seen, as the binding record keeps them.
    pub(super) fn recorded(&self) -> Vec<RecordedStart> {
        let recorded = |(worker_id, terminal_id): &Terminal, run| RecordedRun {
            worker_id: worker_id.clone(),
            terminal_id: terminal_id.clone(),
            run,
        };
        self.0
            .iter()
            .filter_map(|(terminal, start)| match start.agent {
                Started::Seen(run) => Some(RecordedStart {
                    started: recorded(terminal, run),
                    starter: recorded(&start.starter.0, start.starter.1),
                }),
                Started::Awaited(_) => None,
            })
            .collect()
    }
}
