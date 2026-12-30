//! What the Agents of this machine used, which the Server asks for while a Client shows a usage
//! page, and what their providers still allow, which it asks for more often. It reads the records
//! the Agents keep here themselves, and no file with credentials: nothing goes over the network and
//! no Agent is started, but for the one run that a Client asks for (`press`). What it adds up is
//! kept in the data root, so a later start reads only what is new, and what an Agent deleted still
//! counts.

mod accounts;
mod agy;
mod allowances;
mod inbox;
mod keeper;
mod known;
mod ledger;
mod places;
mod press;
mod prices;
mod programs;
mod report;
mod scan;
#[cfg(test)]
mod scratch;
mod source;
mod stamp;
mod status_line;
mod store;
#[cfg(test)]
mod tests;
mod titles;

pub(crate) use agy::antigravity;
pub(crate) use status_line::status_line;
use std::{path::PathBuf, sync::Arc, thread, time::Instant};

use orchbee_files_protocol::{CallId, UsageAnswer, UsageQuestion};
use orchbee_local_runtime::DataRoot;

use self::{
    allowances::Allowances,
    inbox::{Ask, Inbox},
    keeper::{Keeper, answered},
};
use crate::outbound::Outbound;

/// The usage questions of one link and the thread that answers those about the ledger.
pub(crate) struct Usage {
    outbound: Arc<Outbound>,
    inbox: Arc<Inbox>,
    folder: Option<PathBuf>,
    allowances: Arc<Allowances>,
}

impl Usage {
    /// Reads nothing until it is asked. Without a data `root` every process starts from nothing.
    pub(crate) fn new(outbound: Arc<Outbound>, root: Option<&DataRoot>) -> Self {
        let folder = root.map(DataRoot::usage);
        Self {
            outbound,
            inbox: Arc::default(),
            allowances: Arc::new(Allowances::new(root)),
            folder,
        }
    }

    /// Takes `question`, whose answer goes out as what the ask `call` found.
    pub(crate) fn ask(&self, call: CallId, question: UsageQuestion) {
        match question {
            UsageQuestion::Limits { known } => {
                self.tell(call, move |allowances| allowances.answer(known.as_deref()));
            }
            UsageQuestion::Ask {
                agent,
                account,
                id,
                by,
            } => {
                self.tell(call, move |allowances| {
                    allowances.press(&agent, &account, id.as_deref(), by)
                });
            }
            UsageQuestion::Report { .. } | UsageQuestion::Titles { .. } => {
                self.count(call, question);
            }
        }
    }

    /// Has a thread of its own give what `answer` makes of what is known without the ledger.
    fn tell(
        &self,
        call: CallId,
        answer: impl FnOnce(&Arc<Allowances>) -> UsageAnswer + Send + 'static,
    ) {
        let (allowances, outbound) = (Arc::clone(&self.allowances), Arc::clone(&self.outbound));
        // Where no thread starts, the Server gives the question up at its deadline.
        let _started = thread::Builder::new()
            .name("orchbee-files-limits".into())
            .spawn(move || {
                let answer = serde_json::to_vec(&answer(&allowances));
                answered(&outbound, call, &answer.unwrap_or_default());
            });
    }

    /// Hands `question` to the thread that keeps the ledger, which starts with the first one.
    fn count(&self, call: CallId, question: UsageQuestion) {
        let at = Instant::now();
        if !self.inbox.ask(Ask { call, question, at }) {
            return;
        }
        let (inbox, outbound) = (Arc::clone(&self.inbox), Arc::clone(&self.outbound));
        let (folder, allowances) = (self.folder.clone(), Arc::clone(&self.allowances));
        let started = thread::Builder::new()
            .name("orchbee-files-usage".into())
            .spawn(move || Keeper::new(inbox, outbound, folder, allowances).run());
        if started.is_err() {
            // The Server gives the question up at its deadline, and the next one starts a thread.
            self.inbox.abandon();
        }
    }

    /// Ends the counting and saves it, for which it gets until `deadline`. A run that a press started
    /// is not stopped: an Agent that is ended while it renews its sign-in loses it. On Windows it ends
    /// with this process all the same.
    pub(crate) fn end_before(&self, deadline: Instant) {
        self.inbox.drain();
        self.inbox.ended_before(deadline);
    }
}
