//! Settings › Machines' side of the machine manager: carries the page's request, hands the page its
//! facts, and asks what the machines have free while the page shows.
use super::{Manager, SurfaceSlot};
use crate::{client_view::ClientView, machine_settings::Request, machines::Store};
use std::time::Instant;

impl Manager {
    /// One tick of Settings › Machines, before the picker's exchanges read the outcomes it
    /// settles. `shown` is `None` while Settings is closed, otherwise whether the page shows. True
    /// when anything shown changed.
    pub(super) fn exchange_settings(
        &mut self,
        shown: Option<bool>,
        surface: &mut SurfaceSlot<'_>,
        view: &mut ClientView,
        now: Instant,
    ) -> bool {
        let mut redraw = false;
        self.settings.settle(&mut self.discovery, now);
        if let Some(request) = surface.active().take_machine_settings_request() {
            redraw = true;
            if matches!(request, Request::Add) {
                view.machines.open_add_from_settings();
            } else {
                let store = Store::configured().ok();
                let carried = self.settings.carry(
                    request,
                    &mut self.discovery,
                    store.as_ref(),
                    &self.profiles,
                    now,
                );
                if let Some(catalog) = carried.catalog {
                    self.refresh_catalog(Ok(catalog), view);
                }
            }
        }
        // Add Machine, opened from the page, ended: the picker closed and the page focuses the
        // machine it saved.
        if let Some(added) = view.machines.take_settings_add() {
            redraw = true;
            if let Some(machine) = added {
                self.settings.added(machine);
            }
        }
        if let Some(visible) = shown {
            if visible {
                self.discovery.sample_capacity(now);
                self.settings.sample_lent(&self.discovery, now);
            }
            let facts = self
                .settings
                .facts(&mut self.discovery, &self.profiles, now);
            redraw |= surface.active().observe_machine_settings(facts);
        }
        redraw
    }
}
