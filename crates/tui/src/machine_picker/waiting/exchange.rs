//! Carries the person's choice on a command login's notice to discovery, once per shell tick, and
//! shows the offer discovery presents now.

// module-layer: workflow

use super::{ARMING, WaitingNotice};
use crate::machine_picker::Picker;
use crate::machine_port::MachineLayer;
use orchbee_client_exchange::time::Instant;

impl Picker {
    /// Carries the person's choice on the notice the last frame showed to discovery. The shell
    /// calls it before discovery takes the hub's news, so a login another interface claimed in
    /// the meantime still counts as accepted here and its notice says why it closed.
    pub fn carry_waiting(&mut self, discovery: &mut dyn MachineLayer) {
        if let Some((login, accept)) = self.waiting.as_mut().and_then(|notice| notice.act.take()) {
            discovery.login_offer_act(login, accept);
        }
    }

    /// Carries the person's choice to discovery and shows the offer discovery presents now: as a
    /// notice unless `held`, in which case one not shown yet waits and the status line names its
    /// Machine. True when anything shown changed.
    pub fn exchange_waiting(
        &mut self,
        discovery: &mut dyn MachineLayer,
        held: bool,
        now: Instant,
    ) -> bool {
        self.carry_waiting(discovery);
        let before = (self.waiting.clone(), self.waiting_deferred.clone());
        let offered = discovery.login_offered();
        self.waiting = match (self.waiting.take(), offered.clone()) {
            // Shown, the notice stays whatever holds the keyboard; one that ended arms anew.
            (Some(mut notice), Some(offered)) if notice.offered.login == offered.login => {
                if notice.offered.ended != offered.ended {
                    notice.disarm();
                }
                notice.offered = offered;
                Some(notice)
            }
            (_, Some(offered)) if !held => Some(WaitingNotice::new(offered)),
            _ => None,
        };
        self.waiting_deferred = match (&self.waiting, offered) {
            (None, Some(offered)) => Some(self.machine_label(&offered.machine).to_owned()),
            _ => None,
        };
        if let Some(notice) = self.waiting.as_mut() {
            if notice.drawn {
                let since = *notice.since.get_or_insert(now);
                notice.armed = now.saturating_duration_since(since) >= ARMING;
            } else {
                notice.since = None;
                notice.armed = false;
            }
        }
        before != (self.waiting.clone(), self.waiting_deferred.clone())
    }
}
