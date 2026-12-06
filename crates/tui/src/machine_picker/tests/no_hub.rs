//! A machine layer that never holds a hub, as a native discovery made with `Default` is: every add
//! fails at once with nothing reported, answers cannot be remembered, and the test plays the hub's
//! login notices on its episodes.

use crate::machine_add::{Adding, Proposal};
use crate::machine_host_read::HostRead;
use crate::machine_login::{Act, Logins, Offered, Presented, Token};
use crate::machine_port::MachineLayer;
use crate::machine_status::{Explanation, Here};
use crate::machines::ProfileId;
use crate::remembered_answers::{Forgotten, Remembering};
use orchbee_machine_protocol::Id;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

#[derive(Default)]
pub(in crate::machine_picker) struct NoHub {
    logins: Logins,
    adding: Option<Proposal>,
}

impl NoHub {
    /// The episodes, for a test that plays the hub's login notices.
    pub(in crate::machine_picker) const fn logins_mut(&mut self) -> &mut Logins {
        &mut self.logins
    }

    /// Whether a login of `machine` waits for the person.
    pub(in crate::machine_picker) fn login_active(&self, machine: &ProfileId) -> bool {
        self.logins.active(machine.as_str())
    }

    /// The Machine whose selection the person waits on now; the add form's login asks first.
    pub(in crate::machine_picker) fn wait_for(&mut self, machine: Option<&ProfileId>) {
        let machine = self
            .adding
            .as_ref()
            .map(|proposal| &proposal.id)
            .or(machine);
        let _effects = self.logins.wait_for(machine.map(ProfileId::as_str));
    }
}

impl MachineLayer for NoHub {
    fn explanations(&self, _now: Instant) -> Vec<(ProfileId, Explanation)> {
        Vec::new()
    }
    fn add(&mut self, mut proposal: Proposal, install: bool) {
        let continued = self.adding.take_if(|adding| {
            install
                && adding.draft.ssh_target() == proposal.draft.ssh_target()
                && adding.draft.session == proposal.draft.session
        });
        match continued {
            Some(adding) => proposal.id = adding.id,
            None => self.discard_add(),
        }
        self.adding = Some(proposal);
    }
    fn adding(&self) -> Option<Adding> {
        self.adding.as_ref().map(|_| Adding::Failed {
            stage: None,
            word: None,
            explanation: Explanation::default(),
        })
    }
    fn proposal(&self) -> Option<&Proposal> {
        self.adding.as_ref()
    }
    fn discard_add(&mut self) {
        if let Some(proposal) = self.adding.take() {
            let _effects = self.logins.abandon(proposal.id.as_str());
        }
    }
    fn add_saved(&mut self, _revision: u64) {
        self.adding = None;
    }
    fn disconnect(&mut self, machine: &ProfileId) {
        let _effects = self.logins.abandon(machine.as_str());
    }
    fn forget_removed(&self, _machine: &ProfileId) {}
    fn remembering(&mut self) -> Option<Remembering> {
        if self.logins.remembering().is_none() {
            self.logins.set_remembering(Remembering::Unavailable);
        }
        self.logins.remembering()
    }
    fn forget_password(&mut self, _machine: &ProfileId) -> bool {
        false
    }
    fn forgotten(&mut self) -> Option<Forgotten> {
        None
    }
    fn login_remember(&mut self, token: Token, ticked: bool) {
        self.logins.remember(token, ticked);
    }
    fn login_act(&mut self, token: Token, act: Act) {
        let _effects = self.logins.act(token, act);
    }
    fn login_presented(&self) -> Option<Presented> {
        self.logins.presented()
    }
    fn login_offer_act(&mut self, login: Id, accept: bool) {
        let _effects = if accept {
            self.logins.accept(login)
        } else {
            self.logins.decline(login)
        };
    }
    fn login_offered(&self) -> Option<Offered> {
        self.logins.offered()
    }
    /// A test build, which is never a release; with no hub no time is ever reported to read.
    fn here(&self) -> Here {
        Here {
            release: false,
            clock: |_| None,
        }
    }
    fn read_hosts(&self, now: Instant) -> HostRead {
        HostRead::new(
            Arc::new(OnceLock::from(Arc::from([]))),
            now + Duration::from_secs(1),
        )
    }
}
