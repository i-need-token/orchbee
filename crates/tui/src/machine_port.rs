//! What the machine picker asks of the machine layer, which links and logs in to remote Machines
//! and keeps their records: discovery's add, links, logins and remembered answers, what a
//! Machine's words read from this computer, the SSH config hosts an add form suggests, and the
//! saved-machine store. The native machine layer implements both traits; a host without one never
//! runs the picker's exchanges.

// module-layer: workflow

use crate::machine_add::{Adding, Proposal};
use crate::machine_host_read::HostRead;
use crate::machine_login::{Act, Offered, Presented, Token};
use crate::machine_status::{Explanation, Here};
use crate::machines::{Catalog, Edit, Error, ProfileId};
use crate::remembered_answers::{Forgotten, Remembering};
use orchbee_client_exchange::time::Instant;
use orchbee_machine_protocol::Id;

/// Discovery and the host facts that the picker's exchanges ask for, once per shell tick.
pub trait MachineLayer {
    /// One explanation per Machine: why it reads its word, and the action that helps.
    fn explanations(&self, now: Instant) -> Vec<(ProfileId, Explanation)>;
    /// Starts adding `proposal`; with `install` the person consented to installing this
    /// computer's Orchbee there.
    fn add(&mut self, proposal: Proposal, install: bool);
    /// How the add in progress stands; `None` when nothing is being added.
    fn adding(&self) -> Option<Adding>;
    /// The machine being added, while it is.
    fn proposal(&self) -> Option<&Proposal>;
    /// Gives up the add in progress: its draft, link, login and remembered answers go.
    fn discard_add(&mut self);
    /// The add in progress was saved in the catalog of `revision`.
    fn add_saved(&mut self, revision: u64);
    /// Ends `machine`'s link and login, without a confirmation; its record stays.
    fn disconnect(&mut self, machine: &ProfileId);
    /// A removed Machine's remembered answers go with it, unless another Session still saves it.
    fn forget_removed(&self, machine: &ProfileId);
    /// Whether answers can be remembered here, and for how long, once known.
    fn remembering(&mut self) -> Option<Remembering>;
    /// Starts forgetting both remembered answers of `machine`; false when it cannot start now.
    fn forget_password(&mut self, machine: &ProfileId) -> bool;
    /// How the forget in flight ended, once it has.
    fn forgotten(&mut self) -> Option<Forgotten>;
    /// The person ticked or cleared the remember box of the question `token` names.
    fn login_remember(&mut self, token: Token, ticked: bool);
    /// The person's act on the question `token` names.
    fn login_act(&mut self, token: Token, act: Act);
    /// What the login overlay shows now: the open question, or the last one of a login that
    /// ended without the person.
    fn login_presented(&self) -> Option<Presented>;
    /// The person accepts the notice of `login` (`true`) or declines it.
    fn login_offer_act(&mut self, login: Id, accept: bool);
    /// The notice of a command login offered to this TUI, while no login question is shown.
    fn login_offered(&self) -> Option<Offered>;
    /// What a Machine's words read from this computer.
    fn here(&self) -> Here;
    /// Starts reading the SSH config hosts an add form's address can be chosen from, off the
    /// interface thread, or joins the read still running.
    fn read_hosts(&self, now: Instant) -> HostRead;
}

/// The saved-machine store, which the shell hands an exchange that may write it.
pub trait MachineStore {
    /// The catalog as the store holds it now.
    fn read(&self) -> Result<Catalog, Error>;
    /// Applies `edit` under the writer lock: the catalog it left, and whether it changed.
    fn commit(&self, edit: &Edit) -> Result<(Catalog, bool), Error>;
    /// Saves `proposal`'s record once its draft is online.
    fn save(&self, proposal: &Proposal) -> Result<(Catalog, bool), Error>;
    /// A fresh id for a new machine's record.
    fn new_id(&self) -> Result<ProfileId, Error>;
}
