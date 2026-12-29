//! What the Agents of this machine used, which the Server asks for while a Client shows a usage
//! page. It reads the records the Agents keep here themselves: nothing goes over the network, no
//! Agent is started and no file with credentials is opened. What it adds up is kept in the data
//! root, so a later start reads only what is new, and what an Agent deleted still counts.

mod accounts;
mod inbox;
mod keeper;
mod ledger;
mod places;
mod prices;
mod report;
mod scan;
#[cfg(test)]
mod scratch;
mod source;
mod store;
#[cfg(test)]
mod tests;
mod titles;

use std::{path::PathBuf, sync::Arc, thread, time::Instant};

use orchbee_files_protocol::{CallId, UsageQuestion};
use orchbee_local_runtime::DataRoot;

use self::{
    inbox::{Ask, Inbox},
    keeper::Keeper,
};
use crate::outbound::Outbound;

/// The usage questions of one link and the thread that answers them.
pub(crate) struct Usage {
    outbound: Arc<Outbound>,
    inbox: Arc<Inbox>,
    folder: Option<PathBuf>,
}

impl Usage {
    /// Reads nothing until it is asked. Without a data `root` every process starts from nothing.
    pub(crate) fn new(outbound: Arc<Outbound>, root: Option<&DataRoot>) -> Self {
        Self {
            outbound,
            inbox: Arc::default(),
            folder: root.map(DataRoot::usage),
        }
    }

    /// Takes `question`, whose answer goes out as what the ask `call` found.
    pub(crate) fn ask(&self, call: CallId, question: UsageQuestion) {
        let at = Instant::now();
        if !self.inbox.ask(Ask { call, question, at }) {
            return;
        }
        let (inbox, outbound) = (Arc::clone(&self.inbox), Arc::clone(&self.outbound));
        let folder = self.folder.clone();
        let started = thread::Builder::new()
            .name("orchbee-files-usage".into())
            .spawn(move || Keeper::new(inbox, outbound, folder).run());
        if started.is_err() {
            // The Server gives the question up at its deadline, and the next one starts a thread.
            self.inbox.abandon();
        }
    }

    /// Ends the counting and saves it, for which it gets until `deadline`.
    pub(crate) fn end_before(&self, deadline: Instant) {
        self.inbox.drain();
        self.inbox.ended_before(deadline);
    }
}
