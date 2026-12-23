//! The one-time hints at work in this TUI: once the person uses it, counts the day and looks for the
//! desktop app, and shows a hint that is due as soon as the status line has room for it and this
//! TUI won its claim. Every Client of the data root shares the record, so background steps do all
//! file work.

use super::job::Job;
use crate::{client_view::ClientView, one_time_hint::OneTimeHint, workbench_client::UiWakeup};
use orchbee_local_runtime::{
    DataRoot, OneTimeHint as RecordedHint, claim_one_time_hint, count_day_of_use,
    desktop_app_present, local_day,
};
use std::{
    io,
    time::{Duration, Instant},
};

/// How often the date is read again, and the least time between two looks.
const LOOK_EVERY: Duration = Duration::from_mins(1);
/// How long this TUI runs before a hint may show: whoever just opened it came to do something.
const SETTLING: Duration = Duration::from_mins(3);

/// What one look found.
#[derive(Default)]
struct Look {
    desktop_app_missing: bool,
    due: Option<OneTimeHint>,
}

pub(super) struct OneTimeHints {
    wakeup: UiWakeup,
    earliest: Instant,
    /// The local date a shown hint leaves with.
    today: i64,
    next_look: Instant,
    /// Whether the person's next use starts a look.
    look_again: bool,
    look: Option<Job<Look>>,
    due: Option<OneTimeHint>,
    claim: Option<(OneTimeHint, Job<bool>)>,
    /// Records a hint whose page the person opened, so it never shows later.
    opened: Option<Job<bool>>,
}

impl OneTimeHints {
    pub(super) fn new(wakeup: UiWakeup) -> Self {
        let now = Instant::now();
        Self {
            wakeup,
            earliest: now + SETTLING,
            today: local_day(),
            next_look: now + LOOK_EVERY,
            look_again: true,
            look: None,
            due: None,
            claim: None,
            opened: None,
        }
    }

    /// One loop pass; true when what the view shows changed.
    pub(super) fn tick(&mut self, view: &mut ClientView, now: Instant) -> bool {
        let hints = &mut view.one_time_hints;
        let shown = hints.shown();
        let mut redraw = false;
        if now >= self.next_look {
            self.next_look = now + LOOK_EVERY;
            self.look_again = true;
            let today = local_day();
            if self.today != today {
                self.today = today;
                self.due = None;
                hints.close();
            }
        }
        if hints.take_use() && self.look_again && self.look.is_none() {
            self.look_again = false;
            self.look = Job::spawn("orchbee-hint-look", self.wakeup.clone(), look).ok();
        }
        if let Some(look) = self.look.as_ref().and_then(Job::settled) {
            self.look = None;
            let look = look.unwrap_or_default();
            redraw |= hints.observe_desktop_app(look.desktop_app_missing);
            self.due = look.due;
        }
        if let Some(hint) = hints.take_opened() {
            self.opened = Job::spawn("orchbee-hint-opened", self.wakeup.clone(), move || {
                claim(hint)
            })
            .ok();
        }
        if self.claim.is_none()
            && now >= self.earliest
            && hints.has_room()
            && let Some(hint) = self.due.take()
        {
            self.claim = Job::spawn("orchbee-hint-claim", self.wakeup.clone(), move || {
                claim(hint)
            })
            .ok()
            .map(|job| (hint, job));
        }
        if let Some((hint, won)) = self
            .claim
            .as_ref()
            .and_then(|(hint, job)| job.settled().map(|won| (*hint, won)))
        {
            self.claim = None;
            if won == Some(true) {
                hints.show(hint);
            }
        }
        redraw || hints.shown() != shown
    }

    /// Observes every step's end before `deadline`; each ends on its own within seconds.
    pub(super) fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        let look = self.look.as_mut().map(|job| &mut job.task);
        let claim = self.claim.as_mut().map(|(_, job)| &mut job.task);
        let opened = self.opened.as_mut().map(|job| &mut job.task);
        [look, claim, opened]
            .into_iter()
            .flatten()
            .map(|task| task.join_before(deadline))
            .fold(Ok(()), io::Result::and)
    }
}

fn data_root() -> Option<DataRoot> {
    DataRoot::resolve(|name| std::env::var_os(name)).ok()
}

/// Whether the desktop app could open on this computer's own screen and is not here yet.
fn desktop_app_missing(root: &DataRoot) -> bool {
    crate::tui_capabilities::desktop_session()
        && !desktop_app_present(root, |name| std::env::var_os(name))
}

/// Counts today, on which the person used this TUI, and answers the hint that is due.
fn look() -> Look {
    data_root().map_or_else(Look::default, |root| {
        let desktop_app_missing = desktop_app_missing(&root);
        let due = count_day_of_use(&root, desktop_app_missing).map(|due| match due {
            RecordedHint::DesktopApp => OneTimeHint::DesktopApp,
            RecordedHint::Star => OneTimeHint::Star,
        });
        Look {
            desktop_app_missing,
            due,
        }
    })
}

/// Whether this TUI is the one Client that shows `hint`, which counts as shown from now on. The
/// desktop app may have arrived since it was looked for.
fn claim(hint: OneTimeHint) -> bool {
    data_root().is_some_and(|root| match hint {
        OneTimeHint::DesktopApp => {
            desktop_app_missing(&root) && claim_one_time_hint(&root, RecordedHint::DesktopApp)
        }
        OneTimeHint::Star => claim_one_time_hint(&root, RecordedHint::Star),
    })
}
