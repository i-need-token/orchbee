//! What runs in the Session's terminals, machine by machine: the services that listen on a port,
//! the processes of each terminal and the other holders of a port. [`HostTable`] keeps the samples
//! a Terminal Host sends, [`MachineTable`] joins the Hosts of one machine to the Session's
//! terminals and decides what is a service, who started it and what stopping it ends, and
//! [`SessionProcesses`] keeps the latest of each machine for as long as somebody looks.
//!
//! Nothing here reaches a machine: the terminal service's readers do, one thread per machine that
//! lives only while an [`Interest`] is held and a little longer, so a Session nobody looks at reads
//! nothing.

mod host_table;
mod listing;
mod machine_table;
mod program;
mod reports;

pub(crate) use host_table::{HostTable, Taken};
pub(crate) use machine_table::{End, MachineTable, SessionTerminal, StopPlan, StopRefusal};
pub(crate) use reports::{Interest, MachineStanding, SessionProcesses};

#[cfg(test)]
mod tests;
