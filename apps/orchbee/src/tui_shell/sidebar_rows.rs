//! What an Agent's row shows at its end, kept for this computer: this TUI takes on the kept choice
//! as it starts, and writes each part its person switches. Background steps do all file work, one at
//! a time.

use super::job::Job;
use crate::{
    client_view::{
        ClientView,
        sidebar_rows::{RowEnd, RowEndPart},
    },
    workbench_client::UiWakeup,
};
use orchbee_local_runtime::{DataRoot, SidebarRowEnd, change_sidebar_row_end, sidebar_row_end};
use std::{io, time::Instant};

pub(super) struct SidebarRows {
    wakeup: UiWakeup,
    /// The step at work, which ends with the choice kept then, or nothing where none could be read
    /// or written.
    step: Option<Job<Option<RowEnd>>>,
}

impl SidebarRows {
    pub(super) fn new(wakeup: UiWakeup) -> Self {
        let step = Job::spawn("orchbee-sidebar-rows-read", wakeup.clone(), || {
            data_root().map(|root| shown(sidebar_row_end(&root)))
        })
        .ok();
        Self { wakeup, step }
    }

    /// One loop pass; true when what the view shows changed.
    pub(super) fn tick(&mut self, view: &mut ClientView) -> bool {
        let rows = &mut view.sidebar_rows;
        let mut redraw = false;
        if let Some(kept) = self.step.as_ref().and_then(Job::settled) {
            self.step = None;
            redraw = kept.flatten().is_some_and(|kept| rows.adopt(kept));
        }
        if self.step.is_none() {
            let switched = rows.take_switched();
            if !switched.is_empty() {
                self.step = Job::spawn(
                    "orchbee-sidebar-rows-write",
                    self.wakeup.clone(),
                    move || keep(&switched),
                )
                .ok();
            }
        }
        redraw
    }

    /// Observes the step's end before `deadline`; it ends on its own within seconds.
    pub(super) fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.step
            .as_mut()
            .map_or(Ok(()), |step| step.task.join_before(deadline))
    }
}

fn data_root() -> Option<DataRoot> {
    DataRoot::resolve(|name| std::env::var_os(name)).ok()
}

/// Writes the switched parts alone, so a part that another TUI switched stays as its person left it.
fn keep(switched: &[(RowEndPart, bool)]) -> Option<RowEnd> {
    change_sidebar_row_end(&data_root()?, |end| {
        for (part, shown) in switched {
            match part {
                RowEndPart::Time => end.time = *shown,
                RowEndPart::Agent => end.agent = *shown,
            }
        }
    })
    .ok()
    .map(shown)
}

const fn shown(end: SidebarRowEnd) -> RowEnd {
    RowEnd {
        time: end.time,
        agent: end.agent,
    }
}
