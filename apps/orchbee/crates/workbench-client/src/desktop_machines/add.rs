//! Add Machine for the desktop page, as the TUI's form adds: the address or `ssh` command reads as
//! a machine named by its host, the eight checks run on one draft connection through the hub, a
//! failed check names itself and gives the add up, and the record is saved once every check
//! passed. The add goes on whether or not the page shows its form; this keeps how it stands, what
//! was last typed and the SSH config hosts offered for the address.
//
// module-layer: workflow

use crate::{
    machine_add::{Adding, Proposal, Stage},
    machine_address::{self, AddressError},
    machine_color::MachineColor,
    machine_discovery::Discovery,
    machine_host_read::HostRead,
    machine_picker::ManageProblem,
    machine_status::{self, Explanation},
    machine_store::{Store, new_profile_id},
    machines::{Catalog, Draft, added_label},
    ui_wakeup::UiWakeup,
};
use std::{sync::Arc, time::Instant};

/// The session a new machine's Workspaces run in, as the TUI's form saves it.
const SESSION: &str = "default";

/// How the add in progress stands.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Check {
    /// Asked for; discovery has not reported a check yet.
    Starting,
    Checking(Stage),
    /// This computer's Orchbee is being installed there; the lines say how far.
    Installing(Explanation),
    Failed {
        stage: Option<Stage>,
        explanation: Explanation,
        /// Add asks again; the design offers no way past a changed host key or an unsupported
        /// system until the address changes.
        retry: bool,
    },
    /// Every check passed and the record is being saved.
    Saving,
}

/// The one add: from the form opening until it is saved or given up.
pub(super) struct Add {
    /// The SSH config hosts the address can be chosen from, once read.
    pub(super) hosts: Arc<[String]>,
    reading: Option<HostRead>,
    pub(super) check: Option<Check>,
    pub(super) problem: Option<ManageProblem>,
    /// The host name the add in progress will be saved with, which its login and lines name.
    pub(super) label: String,
    /// The page shows the form; otherwise the add is in the background.
    pub(super) shown: bool,
    /// How the last check ended, until it is told: saved, or not.
    pub(super) ended: Option<bool>,
    /// The color of the add, at first the one the fewest saved machines use.
    pub(super) color: MachineColor,
    /// The address of the add in progress, or of the last one, as typed; empty before the first.
    pub(super) address: String,
    /// What the address field last held, which the view reads back to the person.
    pub(super) typed: String,
    /// The address whose failed check offered to install this computer's Orchbee there: adding it
    /// again, which that check's button does, is the person's consent.
    offered: Option<String>,
}

impl Add {
    /// The form as it opens: the hosts are read once, off this thread. A unit test never reads
    /// the person's configuration.
    pub(super) fn open(now: Instant, wakeup: Option<&UiWakeup>, color: MachineColor) -> Self {
        #[cfg(not(test))]
        let home = crate::machine_ssh_config::ssh_home();
        #[cfg(test)]
        let home = None;
        Self {
            hosts: Arc::from([]),
            reading: Some(crate::machine_ssh_config::read_hosts(
                home,
                now,
                wakeup.cloned(),
            )),
            check: None,
            problem: None,
            label: String::new(),
            shown: true,
            ended: None,
            color,
            address: String::new(),
            typed: String::new(),
            offered: None,
        }
    }

    /// Whether the checks run, so the fields wait and Cancel gives the add up.
    pub(super) const fn running(&self) -> bool {
        matches!(
            self.check,
            Some(Check::Starting | Check::Checking(_) | Check::Installing(_) | Check::Saving)
        )
    }

    /// Starts adding `text`, an address or a command, in `color`, named by its host, once it reads
    /// as a machine; a fresh
    /// id each time, so a retry never reuses the id of the add it replaces. The name is changed on
    /// the machine's page once it is saved.
    pub(super) fn start(
        &mut self,
        discovery: &mut Discovery,
        store: Option<&Store>,
        text: &str,
        color: Option<MachineColor>,
    ) {
        if self.running() {
            return;
        }
        let install = self.offered.take().is_some_and(|offered| offered == text);
        self.check = None;
        self.problem = None;
        text.clone_into(&mut self.typed);
        let address = match machine_address::parse(text) {
            Ok(address) => address,
            Err(wrong) => {
                self.problem = Some(ManageProblem::Address(wrong));
                return;
            }
        };
        let Some(label) = added_label(&address.target) else {
            self.problem = Some(ManageProblem::Name);
            return;
        };
        let proposal = Draft::of(&label, &address, SESSION)
            .ok_or(ManageProblem::Address(AddressError::Address))
            .and_then(|draft| {
                let catalog = store
                    .ok_or(ManageProblem::Save)?
                    .read()
                    .map_err(|_| ManageProblem::Save)?;
                let mut proposal = new_profile_id()
                    .and_then(|id| Proposal::new(id, draft, &catalog))
                    .map_err(|_| ManageProblem::Save)?;
                self.color = color.unwrap_or_else(|| catalog.default_color());
                proposal.color = Some(self.color);
                Ok(proposal)
            });
        match proposal {
            Ok(proposal) => {
                self.label = label;
                text.clone_into(&mut self.address);
                self.check = Some(Check::Starting);
                discovery.add(proposal, install);
            }
            Err(problem) => self.problem = Some(problem),
        }
    }

    /// Follows the hosts' read and the add in progress; once every check passed, saves the
    /// record and returns the catalog it left.
    pub(super) fn follow(
        &mut self,
        discovery: &mut Discovery,
        store: Option<&Store>,
        now: Instant,
    ) -> Option<Catalog> {
        if let Some(hosts) = self.reading.as_ref().and_then(|read| read.poll(now)) {
            self.hosts = hosts;
            self.reading = None;
        }
        if !matches!(
            self.check,
            Some(Check::Starting | Check::Checking(_) | Check::Installing(_))
        ) {
            return None;
        }
        match discovery.adding()? {
            Adding::Checking(stage) => {
                self.check = Some(Check::Checking(stage));
                None
            }
            Adding::Installing(explanation) => {
                self.check = Some(Check::Installing(explanation));
                None
            }
            Adding::Failed {
                stage, explanation, ..
            } => {
                let retry =
                    explanation.action.is_some() || matches!(stage, None | Some(Stage::Reach));
                self.offered = matches!(
                    explanation.action,
                    Some(machine_status::Action::Install | machine_status::Action::Update)
                )
                .then(|| self.address.clone());
                self.ended = Some(false);
                self.check = Some(Check::Failed {
                    stage,
                    explanation,
                    retry,
                });
                // A failed add is given up at once: its draft, link, login and remembered
                // answers go. One that offers to install keeps its draft, which the consent then
                // installs on, so the hub copies at once.
                if self.offered.is_none() {
                    discovery.discard_add();
                }
                None
            }
            Adding::Passed => {
                self.check = Some(Check::Saving);
                let proposal = discovery.proposal()?.clone();
                if let Some(Ok((catalog, _))) = store.map(|store| store.save(&proposal)) {
                    discovery.add_saved(catalog.revision);
                    self.ended = Some(true);
                    Some(catalog)
                } else {
                    discovery.discard_add();
                    self.check = None;
                    self.problem = Some(ManageProblem::Save);
                    self.ended = Some(false);
                    None
                }
            }
        }
    }
}
