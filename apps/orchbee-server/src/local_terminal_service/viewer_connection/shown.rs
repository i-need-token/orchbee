//! The terminals some Client shows: each exact physical terminal that a Client connection holds a
//! viewer of. A Client attaches only the terminals it presents, so its attachments say what a
//! person can see without further protocol; a Client that keeps a hidden terminal attached, as a
//! desktop Panel keeps its recent drawer children warm, has that terminal counted as shown.

use super::super::controller_connection::ControlTarget;
use crate::terminal_coordinator::BindingViewerTarget;
use std::{
    collections::BTreeMap,
    sync::{Mutex, PoisonError},
};

/// How many Client viewers show each terminal. Its lock is taken last and never held across
/// another.
#[derive(Default)]
pub(in crate::local_terminal_service) struct ShownTerminals(Mutex<BTreeMap<ControlTarget, usize>>);

impl ShownTerminals {
    /// Counts one more Client viewer of `target` until the returned share drops.
    pub(super) fn show(&self, target: BindingViewerTarget) -> Shown<'_> {
        let target = ControlTarget::from(target);
        *self
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(target)
            .or_default() += 1;
        Shown {
            terminals: self,
            target,
        }
    }

    pub(in crate::local_terminal_service) fn contains(&self, target: BindingViewerTarget) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains_key(&ControlTarget::from(target))
    }
}

/// One Client viewer's share in showing its terminal, from its attachment until the viewer goes.
pub(super) struct Shown<'service> {
    terminals: &'service ShownTerminals,
    target: ControlTarget,
}

impl Drop for Shown<'_> {
    fn drop(&mut self) {
        let mut counts = self
            .terminals
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(count) = counts.get_mut(&self.target) {
            *count -= 1;
            if *count == 0 {
                counts.remove(&self.target);
            }
        }
    }
}
