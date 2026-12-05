//! Carries "Forget password" to discovery, once per shell tick, and reports how the last forget
//! ended.

// module-layer: workflow

use crate::machine_picker::{Choice, Picker};
use crate::machine_port::MachineLayer;
use crate::remembered_answers::{Forgotten, Remembering};

impl Picker {
    /// Asks discovery to forget the requested Machine's saved password and reports how the last
    /// forget ended. True when the picker changed.
    pub fn exchange_forget(&mut self, discovery: &mut dyn MachineLayer) -> bool {
        let mut changed = false;
        // The store is asked whether it can be used only once a remote row is selected, off the
        // interface thread; the action appears once it answered.
        if self.open && !self.forgettable {
            let selected = self.visible_rows().get(self.selected);
            if selected.is_some_and(|row| matches!(row.choice, Choice::Remote(_))) {
                self.forgettable = discovery
                    .remembering()
                    .is_some_and(|remembering| remembering != Remembering::Unavailable);
                changed |= self.forgettable;
            }
        }
        if let Some(machine) = self.forget_request.take()
            && !discovery.forget_password(&machine)
        {
            self.forget_notice = Some(Forgotten::Failed);
            changed = true;
        }
        if let Some(outcome) = discovery.forgotten() {
            self.forget_notice = Some(outcome);
            changed = true;
        }
        changed
    }
}
