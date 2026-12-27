//! The About category's version, update control and pages, which hold no setting and never reach the
//! Server's settings; the download switch beside them is an ordinary setting row. What the Updates
//! row shows mirrors the release update state the host's TUI owns, and a press only records what it
//! asks for, which that TUI takes, or the UI where it asks for a page.
use crate::environment_marker::MarkedEnvironment;
use crate::one_time_hint::OneTimeHint;
use crate::update_status::{UpdateCheck, UpdateRequest};

/// How a press on the row of a web page reaches the page from this session.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) enum PageRoute {
    /// The system browser opens it.
    Open,
    /// No browser opens from here: the row shows the address, and a press copies it.
    Copy,
    /// Nothing copies from here either: the row only shows the address.
    #[default]
    Show,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct About {
    /// The version the Update control offers, while it is Ready.
    update: Option<String>,
    check: UpdateCheck,
    /// What the last press asked for, until the TUI takes it.
    request: Option<UpdateRequest>,
    /// This build's environment, none for a release build, which the Version row names.
    environment: Option<MarkedEnvironment>,
    page_route: PageRoute,
    /// The page the last press asked for, until the UI takes it.
    page: Option<OneTimeHint>,
}

impl About {
    pub(super) fn new(page_route: PageRoute) -> Self {
        Self {
            page_route,
            ..Self::default()
        }
    }

    pub(crate) const fn page_route(&self) -> PageRoute {
        self.page_route
    }

    /// A press on the row of the page `hint` leads to; false where no press reaches it from here.
    pub(super) fn press_page(&mut self, hint: OneTimeHint) -> bool {
        if self.page_route == PageRoute::Show {
            return false;
        }
        self.page = Some(hint);
        true
    }

    pub(super) const fn take_page(&mut self) -> Option<OneTimeHint> {
        self.page.take()
    }

    pub(crate) fn update(&self) -> Option<&str> {
        self.update.as_deref()
    }

    pub(crate) const fn check(&self) -> &UpdateCheck {
        &self.check
    }

    pub(crate) const fn environment(&self) -> Option<MarkedEnvironment> {
        self.environment
    }

    pub(super) const fn configure_environment(&mut self, environment: Option<MarkedEnvironment>) {
        self.environment = environment;
    }

    /// Whether a press on the Updates row can do anything: switch to an offered version, or ask
    /// for a check while one is possible and none is under way.
    pub(super) fn actionable(&self) -> bool {
        self.update.is_some()
            || !(matches!(self.check, UpdateCheck::Unavailable(_)) || self.check.running())
    }

    /// Whether the row shows as available; a check under way stays readable, not disabled.
    pub(super) const fn enabled(&self) -> bool {
        self.update.is_some() || !matches!(self.check, UpdateCheck::Unavailable(_))
    }

    /// A press on the Updates row.
    pub(super) fn press(&mut self) -> bool {
        if !self.actionable() {
            return false;
        }
        self.request = Some(if self.update.is_some() {
            UpdateRequest::Switch
        } else {
            UpdateRequest::Check
        });
        true
    }

    /// Follows the update state; answers whether it changed.
    pub(super) fn observe(&mut self, update: Option<&str>, check: UpdateCheck) -> bool {
        let changed = self.update.as_deref() != update || self.check != check;
        self.update = update.map(str::to_owned);
        self.check = check;
        changed
    }

    pub(super) const fn take_request(&mut self) -> Option<UpdateRequest> {
        self.request.take()
    }
}
