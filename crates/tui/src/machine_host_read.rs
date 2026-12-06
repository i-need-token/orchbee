//! The SSH config hosts an add form suggests, as the form holds their read: the hosts the reading
//! thread sets once, and the bound after which the form offers none. `machine_ssh_config` starts
//! the read.

// module-layer: state

use orchbee_client_exchange::time::Instant;
use std::{
    fmt,
    sync::{Arc, OnceLock},
};

/// The hosts one read finds, set once as it ends.
pub type Hosts = Arc<OnceLock<Arc<[String]>>>;

/// The suggestions one form reads, on a thread of its own: it never holds the input thread, and a
/// read that fails, cannot start or outlasts its bound offers none, silently.
#[derive(Clone)]
pub struct HostRead {
    hosts: Hosts,
    deadline: Instant,
}

impl HostRead {
    /// The read whose thread sets `hosts`, which the form waits for until `deadline`.
    pub const fn new(hosts: Hosts, deadline: Instant) -> Self {
        Self { hosts, deadline }
    }

    /// The suggestions once the read ended, or none once its bound passed; `None` while it runs.
    pub fn poll(&self, now: Instant) -> Option<Arc<[String]>> {
        if now >= self.deadline {
            return Some(Arc::from([]));
        }
        self.hosts.get().cloned()
    }
}

impl PartialEq for HostRead {
    fn eq(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.hosts, &other.hosts) && self.deadline == other.deadline
    }
}

impl Eq for HostRead {}

impl fmt::Debug for HostRead {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("HostRead")
            .field("ended", &self.hosts.get().is_some())
            .finish_non_exhaustive()
    }
}
