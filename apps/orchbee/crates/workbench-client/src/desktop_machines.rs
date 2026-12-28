//! The desktop window's saved machines, kept by a headless process the window's Main starts: the
//! machine hub held as the TUI holds it, the catalog read each second, Settings › Machines' facts
//! worded in the page's locale, and the page's requests carried out as the TUI's page carries
//! them. `apps/orchbee/docs/machines.md#desktop-machines-process` owns the contract.
//
// module-layer: composition

mod add;
mod intent;
mod login;
mod offer;
mod view;

pub use intent::{Intent, LoginAct, parse_intent, parse_locale};

use add::{Add, Check};

use crate::{
    localization::Locale,
    machine_color::MachineColor,
    machine_discovery::Discovery,
    machine_login::Act,
    machine_picker::ManageProblem,
    machine_settings_exchange::Exchange,
    machine_store::Store,
    machines::{Catalog, Error, Profile},
    ui_wakeup::UiWakeup,
};
use serde_json::Value;
use std::time::{Duration, Instant};

/// How often the catalog is read again, as the TUI reads it.
const REFRESH: Duration = Duration::from_secs(1);

pub struct DesktopMachines {
    profiles: Vec<Profile>,
    /// The catalog's last read failed.
    unreadable: bool,
    refresh: Instant,
    discovery: Discovery,
    settings: Exchange,
    locale: Locale,
    /// The page shows what the machines have free and which terminals other computers run here.
    capacity: bool,
    /// How the last request ended, worded, and its number; the page says each number once.
    notice: Option<(u64, String)>,
    /// Add Machine, from its form opening until it is saved or given up.
    add: Option<Add>,
    /// How an add ended while its form was away, until the page has told it.
    report: Option<view::Report>,
    /// The number of the last such report.
    reports: u64,
}

impl DesktopMachines {
    /// Holds the hub once the catalog holds a machine it can connect, and wakes `wakeup` when the
    /// hub reports a change.
    #[must_use]
    pub fn new(wakeup: UiWakeup, locale: Locale) -> Self {
        let mut discovery = Discovery::new(wakeup);
        // Desktop shows command logins only while it has a window.
        discovery.set_asks(false);
        Self {
            profiles: Vec::new(),
            unreadable: false,
            refresh: Instant::now(),
            discovery,
            settings: Exchange::default(),
            locale,
            capacity: false,
            notice: None,
            add: None,
            report: None,
            reports: 0,
        }
    }

    pub fn set_locale(&mut self, locale: Locale) {
        self.locale = locale;
    }

    /// The page's locale, in which every view is worded.
    #[must_use]
    pub const fn locale(&self) -> Locale {
        self.locale
    }

    /// Whether Desktop has a window, which alone shows the command logins the hub offers.
    pub fn set_window(&mut self, exists: bool) {
        self.discovery.set_asks(exists);
    }

    /// Whether the page shows what the machines have free and which terminals other computers
    /// run here, which are read only meanwhile.
    pub fn watch_capacity(&mut self, watching: bool) {
        self.capacity = watching;
    }

    /// When the next tick is due without a wake.
    #[must_use]
    pub const fn due(&self) -> Instant {
        self.refresh
    }

    /// One pass: the catalog when due, the hub's news, what earlier requests settled, and the
    /// whole view the page shows now.
    pub fn tick(&mut self, now: Instant) -> Value {
        if now >= self.refresh {
            self.refresh = now + REFRESH;
            self.refresh_catalog(Store::configured().and_then(|store| store.read()), now);
        }
        self.discovery.tick(now);
        if let Some(add) = &mut self.add {
            let store = add.running().then(|| Store::configured().ok()).flatten();
            if let Some(catalog) = add.follow(&mut self.discovery, store.as_ref(), now) {
                self.refresh_catalog(Ok(catalog), now);
            }
        }
        self.conclude_add();
        self.settings.settle(&mut self.discovery, now);
        // Only the login the page asked for may ask the person; any other is dismissed.
        self.discovery.wait_for(self.settings.login());
        if self.capacity {
            self.discovery.sample_capacity(now);
            self.settings.sample_lent(&self.discovery, now);
        }
        let facts = self
            .settings
            .facts(&mut self.discovery, &self.profiles, now);
        // The window's notice line says what failed or what is left to know; an outcome that ended
        // as asked shows in place alone, as the window's settings show a routine success, and
        // takes an earlier notice away.
        if let Some(outcome) = &facts.outcome {
            if outcome.routine() {
                self.notice = None;
            } else {
                let number = self.notice.as_ref().map_or(1, |(number, _)| number + 1);
                self.notice = Some((number, self.locale.machine_outcome(outcome)));
            }
        }
        let login = self.discovery.login_presented().map(|presented| {
            login::project(self.locale, &presented, self.label(&presented.machine))
        });
        let offer = self
            .discovery
            .login_offered()
            .map(|offered| offer::project(self.locale, &offered, self.label(&offered.machine)));
        view::project(
            self.locale,
            &facts,
            self.discovery.hub_message(),
            self.unreadable,
            self.notice.as_ref(),
            view::Projected { login, offer },
            (self.add.as_ref(), self.report.as_ref()),
        )
    }

    /// Carries out the page's `intent`; a commit's catalog takes effect at once.
    pub fn carry(&mut self, intent: Intent, now: Instant) {
        let request = match intent {
            Intent::Settings(request) => request,
            Intent::Login {
                login,
                question,
                act,
            } => return self.carry_login((login, question), act),
            Intent::AddOpen => {
                let color = self.default_color();
                let wakeup = self.discovery.wakeup();
                self.add
                    .get_or_insert_with(|| Add::open(now, wakeup, color))
                    .shown = true;
                return;
            }
            Intent::Add { address, color } => {
                let store = Store::configured().ok();
                let wakeup = self.discovery.wakeup().cloned();
                let first = self.default_color();
                self.add
                    .get_or_insert_with(|| Add::open(now, wakeup.as_ref(), first))
                    .start(&mut self.discovery, store.as_ref(), &address, color);
                return;
            }
            Intent::AddRead { address } => {
                if let Some(add) = &mut self.add {
                    add.typed = address;
                }
                return;
            }
            Intent::AddHide => return self.hide_add(),
            Intent::AddSeen { number } => {
                self.report = self.report.take().filter(|report| report.number != number);
                return;
            }
            Intent::AddClose => return self.close_add(),
            Intent::Offer { login, accept } => {
                // A choice on a notice no longer shown changes nothing.
                if let Some(offered) = self
                    .discovery
                    .login_offered()
                    .filter(|offered| offered.login.get() == login)
                {
                    self.discovery.login_offer_act(offered.login, accept);
                }
                return;
            }
        };
        let store = Store::configured().ok();
        let carried = self.settings.carry(
            request,
            &mut self.discovery,
            store.as_ref(),
            &self.profiles,
            now,
        );
        if let Some(catalog) = carried.catalog {
            self.refresh_catalog(Ok(catalog), now);
        }
    }

    /// The page that showed the form is gone: the add goes on in the background.
    pub fn page_gone(&mut self) {
        self.hide_add();
    }

    /// Puts the form away. An add that was never asked for has nothing to go on with.
    fn hide_add(&mut self) {
        let Some(add) = &mut self.add else {
            return;
        };
        add.shown = false;
        if add.address.is_empty() {
            self.close_add();
        }
    }

    /// Takes the end of an add: a saved one is over, and one whose form is away is reported.
    fn conclude_add(&mut self) {
        let Some(add) = &mut self.add else {
            return;
        };
        let Some(saved) = add.ended.take() else {
            return;
        };
        if !add.shown {
            let text = if saved {
                self.locale.machine_add_ready(&add.label)
            } else {
                let why = match &add.check {
                    Some(Check::Failed { stage, .. }) => self.locale.machine_check_failed(*stage),
                    _ => self.locale.machine_manage_problem(&ManageProblem::Save),
                };
                self.locale.machine_add_failed(&add.label, &why)
            };
            self.reports += 1;
            self.report = Some(view::Report {
                number: self.reports,
                saved,
                text,
            });
        }
        if saved {
            self.add = None;
        }
    }

    /// The color a machine added now takes: the one the fewest saved machines use.
    fn default_color(&self) -> MachineColor {
        MachineColor::least_used(self.profiles.iter().map(|profile| profile.color))
    }

    /// The name `machine` is shown by: its record's, or, for the machine being added, the one the
    /// person typed; never its id while either is known.
    fn label<'a>(&'a self, machine: &'a str) -> &'a str {
        self.profiles
            .iter()
            .find(|profile| profile.id.as_str() == machine)
            .map(|profile| profile.draft.label.as_str())
            .or_else(|| {
                self.add
                    .as_ref()
                    .filter(|_| {
                        self.discovery
                            .proposal()
                            .is_some_and(|proposal| proposal.id.as_str() == machine)
                    })
                    .map(|add| add.label.as_str())
            })
            .unwrap_or(machine)
    }

    /// Gives the add up, as one still checking or one whose failure kept its draft for an
    /// install, with its draft, link and login. The person gave it up, so its login closes too
    /// instead of asking to be closed.
    fn close_add(&mut self) {
        if self.add.take().is_none() {
            return;
        }
        let machine = self
            .discovery
            .proposal()
            .map(|proposal| proposal.id.as_str().to_owned());
        self.discovery.discard_add();
        if let Some(presented) = self
            .discovery
            .login_presented()
            .filter(|presented| machine.as_deref() == Some(presented.machine.as_str()))
        {
            self.discovery.login_act(presented.token, Act::Close);
        }
    }

    /// The person's act on the question the view showed; one on a question no longer shown, or an
    /// answer the field cannot take whole, changes nothing.
    fn carry_login(&mut self, ids: (u32, u32), act: LoginAct) {
        let Some(presented) = self
            .discovery
            .login_presented()
            .filter(|presented| presented.token.ids() == ids)
        else {
            return;
        };
        let token = presented.token;
        let act = match act {
            LoginAct::Answer { answer, remember } => {
                presented.field.clear();
                if !answer
                    .characters()
                    .all(|character| presented.field.push(character))
                {
                    presented.field.clear();
                    return;
                }
                // The episode learns the box before the answer leaves.
                if let Some(ticked) = remember {
                    self.discovery.login_remember(token, ticked);
                }
                Act::Submit
            }
            LoginAct::Trust => Act::Trust,
            LoginAct::Cancel => Act::Cancel,
            LoginAct::Close => Act::Close,
        };
        self.discovery.login_act(token, act);
    }

    fn refresh_catalog(&mut self, catalog: Result<Catalog, Error>, now: Instant) {
        match catalog {
            Ok(catalog) => {
                self.profiles = catalog.profiles;
                self.unreadable = false;
                self.discovery
                    .reconcile(&self.profiles, Some(catalog.revision), now);
            }
            Err(_) => {
                self.unreadable = true;
                self.discovery.reconcile(&[], None, now);
            }
        }
    }

    /// Asks the holder to stop; it is not waited for.
    pub fn request_stop(&mut self) {
        self.discovery.request_stop();
    }
}
