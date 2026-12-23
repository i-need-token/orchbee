//! A caller's environment identifies a product terminal, never its location or
//! permissions. The single validated snapshot owns the current binding. A command of Codex carries
//! the environment of the server that runs the commands of all its terminals, so its conversation
//! goes before that environment ([`codex`]).

use std::ffi::OsString;

use orchbee_workbench_protocol::{Snapshot, TerminalId, WorkbenchPlacement, WorkerId};
use serde_json::Value;

use super::{Failure, FailureKind, agent_name, results, stage_details, target_details};
use crate::invocation::{Resource, Target, UsageReason};

mod codex;

struct Caller {
    terminal: TerminalId,
    worker: WorkerId,
    basis: Basis,
}

/// Why the terminal of a [`Caller`] is taken for the one the command runs in.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Basis {
    /// The command's environment names it.
    Environment,
    /// The command is one of Codex, whose conversation names it or does not contradict the
    /// environment.
    Codex,
    /// It is not: the command is one of Codex, and nothing tells which terminal that runs in.
    Unknown,
}

pub(super) struct PanelTarget(PanelTargetKind);
enum PanelTargetKind {
    Explicit(Target),
    Caller(Caller),
}

/// The terminal a command runs in, which a listing marks and never selects by.
pub(super) struct CallerTerminal(Caller);

impl CallerTerminal {
    /// No caller means an external CLI; partial or malformed caller metadata fails as it does
    /// where it selects a Panel.
    pub(super) fn read_optional(
        environment: impl FnMut(&str) -> Option<OsString>,
    ) -> Result<Option<Self>, Failure> {
        Ok(Caller::read_optional(environment)?.map(Self))
    }

    /// Whether `row` binds the caller's exact terminal and Worker, so a caller from another
    /// Session, or one whose terminal is gone, matches no row.
    pub(super) fn binds(&self, row: &results::TerminalRow) -> bool {
        self.0.basis != Basis::Unknown
            && row.terminal_id == self.0.terminal.as_str()
            && row.worker_id == self.0.worker.as_str()
    }

    /// The caller's terminal as `snapshot` shows it; none for a caller [`binds`](Self::binds)
    /// matches no row to.
    pub(super) fn row(&self, snapshot: &Snapshot) -> Option<results::TerminalRow> {
        results::terminal_rows(snapshot)
            .into_iter()
            .find(|row| self.binds(row))
    }

    /// The presentation of [`Self::row`].
    pub(super) fn presentation(&self, snapshot: &Snapshot) -> Option<String> {
        self.row(snapshot).map(|row| row.presentation_id)
    }

    /// The failure for a caller no row binds, where the caller chooses what a command reads.
    pub(super) fn stale(&self) -> Failure {
        self.0.stale()
    }
}

impl PanelTarget {
    /// No caller means an external CLI. Partial or malformed caller metadata is never a fallback.
    pub(super) fn prepare_optional(
        environment: impl FnMut(&str) -> Option<OsString>,
    ) -> Result<Option<Self>, Failure> {
        Ok(Caller::read_optional(environment)?.map(|caller| Self(PanelTargetKind::Caller(caller))))
    }

    pub(super) fn prepare(
        explicit: Option<&Target>,
        environment: impl FnMut(&str) -> Option<OsString>,
    ) -> Result<Self, Failure> {
        match explicit {
            Some(target) => Ok(Self(PanelTargetKind::Explicit(target.clone()))),
            None => Caller::read(environment).map(|caller| Self(PanelTargetKind::Caller(caller))),
        }
    }

    pub(super) fn resolve_exact(
        self,
        snapshot: &Snapshot,
    ) -> Result<(Target, Option<TerminalId>), Failure> {
        match self.0 {
            PanelTargetKind::Explicit(target) => Ok((target, None)),
            PanelTargetKind::Caller(caller) => caller
                .panel(snapshot)
                .map(|panel| (panel, Some(caller.terminal))),
        }
    }

    /// Borrowed, so a stale-view retry can resolve the same caller against a fresh snapshot.
    pub(super) fn resolve(&self, snapshot: &Snapshot) -> Result<Target, Failure> {
        match &self.0 {
            PanelTargetKind::Explicit(target) => Ok(target.clone()),
            PanelTargetKind::Caller(caller) => caller.panel(snapshot),
        }
    }
}

impl Caller {
    /// Neither variable means no caller, unless Codex started the command; any other combination
    /// must read as a whole caller.
    fn read_optional(
        mut environment: impl FnMut(&str) -> Option<OsString>,
    ) -> Result<Option<Self>, Failure> {
        let named = match (
            environment("ORCHBEE_TERMINAL_ID"),
            environment("ORCHBEE_WORKER_ID"),
        ) {
            (None, None) => None,
            (Some(terminal), Some(worker)) => Some(Self {
                terminal: TerminalId::parse(terminal.to_str().ok_or_else(invalid_context)?)
                    .map_err(|_| invalid_context())?,
                worker: WorkerId::parse(worker.to_str().ok_or_else(invalid_context)?)
                    .map_err(|_| invalid_context())?,
                basis: Basis::Environment,
            }),
            _ => return Err(invalid_context()),
        };
        let conversation = environment(codex::CONVERSATION).and_then(|id| id.into_string().ok());
        Ok(match conversation {
            Some(conversation) => Self::of_codex(&conversation, named),
            None => named,
        })
    }

    fn read(environment: impl FnMut(&str) -> Option<OsString>) -> Result<Self, Failure> {
        Self::read_optional(environment)?.ok_or_else(invalid_context)
    }

    /// The caller of a command of the Codex conversation `conversation` whose environment gives
    /// `named`.
    fn of_codex(conversation: &str, named: Option<Self>) -> Option<Self> {
        let basis = match codex::decide(conversation, named.as_ref().map(|named| &named.terminal)) {
            codex::Decision::On(binding) => {
                return Some(Self {
                    terminal: binding.terminal_id,
                    worker: binding.worker_id,
                    basis: Basis::Codex,
                });
            }
            codex::Decision::Named => Basis::Codex,
            codex::Decision::Unknown => Basis::Unknown,
        };
        named.map(|named| Self { basis, ..named })
    }

    fn panel(&self, snapshot: &Snapshot) -> Result<Target, Failure> {
        let rows = results::terminal_rows(snapshot);
        let mut matches = rows
            .iter()
            .filter(|row| row.terminal_id == self.terminal.as_str());
        let first = matches.next();
        if matches.next().is_some() {
            return Err(
                Failure::new(FailureKind::ProtocolInvalid).details(stage_details("snapshot"))
            );
        }
        match first {
            Some(row) if self.basis != Basis::Unknown && row.worker_id == self.worker.as_str() => {
                Ok(Target::Id(row.panel_id.clone()))
            }
            _ => Err(self.stale()),
        }
    }

    /// The machine of the terminal the command's environment names. The server of Codex runs on
    /// the machine of every terminal it serves, so this holds where nothing tells which one asked.
    fn machine(&self, snapshot: &Snapshot) -> Option<WorkbenchPlacement> {
        results::terminal_rows(snapshot)
            .into_iter()
            .find(|row| {
                row.terminal_id == self.terminal.as_str() && row.worker_id == self.worker.as_str()
            })
            .and_then(|row| agent_name::machine(snapshot, &row.presentation_id))
    }

    fn stale(&self) -> Failure {
        Failure::new(FailureKind::NotFound)
            .details(target_details(Resource::Terminal, self.terminal.as_str()))
            .stale_caller(self.basis != Basis::Environment)
    }
}

/// The machine this command runs on: that of its terminal, and the Session's own computer for a
/// command in no terminal `snapshot` shows. The folder a command is in and its home are there.
pub(super) fn machine(snapshot: &Snapshot) -> WorkbenchPlacement {
    Caller::read_optional(|name| std::env::var_os(name))
        .ok()
        .flatten()
        .and_then(|caller| caller.machine(snapshot))
        .unwrap_or(WorkbenchPlacement::Local)
}

fn invalid_context() -> Failure {
    let mut failure = Failure::new(FailureKind::InvalidUsage);
    failure.usage = Some(Box::new(UsageReason::CallerContextUnavailable));
    failure
}

pub(super) fn read(
    explicit: Option<&Target>,
    environment: impl FnMut(&str) -> Option<OsString>,
    snapshot: impl FnOnce() -> Result<Snapshot, Failure>,
) -> Result<(Value, results::Projection), Failure> {
    // Explicit mode never consults caller state. Missing/invalid caller state
    // fails before the runtime capability can be invoked.
    let caller = PanelTarget::prepare(explicit, environment)?;
    let snapshot = snapshot()?;
    let source = results::snapshot_source(&snapshot);
    let target = caller
        .resolve(&snapshot)
        .map_err(|error| error.source(source.clone()))?;
    results::project(
        &crate::invocation::QueryCommand::PanelGet(target),
        &snapshot,
    )
    .map(|projection| (source.clone(), projection))
    .map_err(|error| error.source(source))
}

#[cfg(test)]
mod tests;
