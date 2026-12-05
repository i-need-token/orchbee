//! Carries the person's act on the login overlay to discovery, once per shell tick, and shows what
//! discovery presents now.

// module-layer: workflow

use super::LoginOverlay;
use crate::machine_picker::Picker;
use crate::machine_port::MachineLayer;

impl Picker {
    /// Carries the person's act to discovery and shows what discovery presents now. True when the
    /// overlay changed.
    pub fn exchange_login(&mut self, discovery: &mut dyn MachineLayer) -> bool {
        if let Some(login) = self.login.as_mut()
            && let Some((token, act)) = login.act.take()
        {
            // The episode learns the box before the answer leaves.
            if let Some(ticked) = login.ticked() {
                discovery.login_remember(token, ticked);
            }
            discovery.login_act(token, act);
        }
        let presented = discovery.login_presented();
        let before = self.login.clone();
        self.login = match (self.login.take(), presented) {
            // The same question, or the overlay of its login that ended, keeps the overlay: an
            // overlay with a field closes only by the person's act.
            (Some(mut login), Some(presented)) if login.presented.token == presented.token => {
                if login.presented.notice != presented.notice
                    || login.presented.sending != presented.sending
                    || login.presented.outcome != presented.outcome
                {
                    login.type_yes = false;
                }
                login.presented = presented;
                Some(login)
            }
            (_, presented) => presented.map(LoginOverlay::new),
        };
        before != self.login
    }
}
