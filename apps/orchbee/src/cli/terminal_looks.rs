//! The looks a list takes at its terminals, one after the other. A terminal on another machine has
//! a limited time, and a machine that did not answer within it is asked for none of its others, so
//! it holds up neither the list nor the terminals elsewhere.

use super::{
    Failure, FailureKind, agent_name, query, results,
    terminal_observation::{Observation, Read},
};
use crate::{invocation::Target, local_client::LocalClient};
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{Snapshot, WorkbenchMachineId};
use std::time::{Duration, Instant};

/// How long a terminal on another machine has to answer a list.
const ANSWERS: Duration = Duration::from_secs(2);
/// A look at another machine ends this long before the command does, which leaves the rest of the
/// list its time.
const RESERVE: Duration = Duration::from_secs(1);

pub(super) struct Looks {
    /// The command's.
    deadline: Instant,
    /// The machines that did not answer this command.
    silent: Vec<WorkbenchMachineId>,
}

impl Looks {
    pub(super) const fn until(deadline: Instant) -> Self {
        Self {
            deadline,
            silent: Vec::new(),
        }
    }

    /// What the terminal `id` shows. A look that ran out of time, if only while it let go of the
    /// terminal, ended `client`'s connection, so `client` is then connected again.
    pub(super) fn take(
        &mut self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        id: &str,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Observation, Failure> {
        let target = Target::Id(id.to_owned());
        let row = results::terminal_select(snapshot, &target)?;
        let elsewhere = agent_name::machine(snapshot, &row.presentation_id)
            .and_then(|placement| placement.machine().cloned());
        let Some(machine) = elsewhere else {
            return observation(query::terminal_metadata::read(
                client,
                snapshot,
                &target,
                self.deadline,
                wake,
            ));
        };
        let limit = (Instant::now() + ANSWERS)
            .min(self.deadline.checked_sub(RESERVE).unwrap_or(self.deadline));
        if self.silent.contains(&machine) || Instant::now() >= limit {
            return Ok(Observation::Unavailable);
        }
        let seen = match query::terminal_metadata::read(client, snapshot, &target, limit, wake) {
            Err(failure)
                if failure.kind != FailureKind::Cancelled
                    && (failure.kind == FailureKind::Timeout || Instant::now() >= limit) =>
            {
                self.silent.push(machine);
                Observation::Unavailable
            }
            read => observation(read)?,
        };
        if client.generation().is_none() {
            *client = query::reconnect_until(self.deadline, wake)?;
        }
        Ok(seen)
    }
}

fn observation(read: Result<Read, Failure>) -> Result<Observation, Failure> {
    match read {
        Ok(read) => Ok(Observation::Observed(Box::new(read))),
        Err(failure) if failure.kind == FailureKind::ServiceUnavailable => {
            Ok(Observation::Unavailable)
        }
        Err(failure) => Err(failure),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_look_leaves_out_only_a_terminal_that_cannot_be_seen() {
        let look = |kind| observation(Err(Failure::new(kind)));
        assert!(matches!(
            look(FailureKind::ServiceUnavailable),
            Ok(Observation::Unavailable)
        ));
        for kind in [FailureKind::Denied, FailureKind::TransportLoss] {
            assert_eq!(look(kind).unwrap_err().kind, kind);
        }
    }
}
