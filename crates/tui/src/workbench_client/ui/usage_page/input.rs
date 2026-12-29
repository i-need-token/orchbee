//! Keys and pointer presses on a page. The focused Panel's page has every key no binding took, as a
//! terminal in its place would, and a press on any page acts on what it reaches and moves the focus
//! there.

use super::super::{ClientActionDisposition, WorkbenchClientUi};
use crate::tui_hit_map::{UsagePageTarget, UsagePart};
use crate::usage_page::Stop;
use crate::usage_page::count::ListKey;
use crate::usage_page::keys::{Command, command};
use crate::workbench_client::input::{PageGesture, TextEntry};
use crate::workbench_projection::ShownContent;
use orchbee_workbench_protocol::WorkbenchContentId;

/// How far one notch of the wheel turns the page, as it turns every list.
const WHEEL_ROWS: u16 = 3;

impl WorkbenchClientUi {
    /// The page the focused Panel shows.
    pub(super) fn focused_usage_page(&self) -> Option<WorkbenchContentId> {
        let state = self.state.as_ref()?;
        let active = state.active()?;
        let tab = state.cache().tabs().get(active.index())?;
        match state.shown_content(tab.panel(active.panel_index())?)? {
            ShownContent::Usage(content) => Some(content.clone()),
            _ => None,
        }
    }

    /// A key or a paste for the page the focused Panel shows, which has them all; false without
    /// one, and while the focus is on its way somewhere else.
    pub(in crate::workbench_client::ui) fn usage_entry(&mut self, entry: TextEntry<'_>) -> bool {
        if self.navigation_pending() || self.modal_owns_input() || self.retirement_failure.is_some()
        {
            return false;
        }
        let Some(content) = self.focused_usage_page() else {
            return false;
        };
        self.observe_keyboard();
        let TextEntry::Key(event) = entry else {
            return true;
        };
        match command(event) {
            Some(Command::Menu) => self.open_usage_page_menu(&content),
            Some(command) => {
                if let Some(page) = self.usage.pages.get_mut(&content) {
                    page.command(command);
                    self.usage.changed = true;
                }
            }
            None => {}
        }
        true
    }

    /// What the pointer does over one part of a page. Only a press moves the focus and the cursor.
    pub(in crate::workbench_client::ui) fn usage_gesture(
        &mut self,
        target: &UsagePageTarget,
        gesture: PageGesture,
    ) -> ClientActionDisposition {
        let refused = self.modal_owns_input() || self.retirement_failure.is_some();
        let Some(page) = self.usage.page_mut(&target.page) else {
            return ClientActionDisposition::KeepNavigator;
        };
        match gesture {
            PageGesture::Move => return ClientActionDisposition::KeepNavigator,
            PageGesture::Scroll { up } => {
                self.usage.changed |= page.scroll(up, WHEEL_ROWS);
                return ClientActionDisposition::KeepNavigator;
            }
            PageGesture::Press if refused => return ClientActionDisposition::KeepNavigator,
            PageGesture::Press => {}
        }
        match &target.part {
            UsagePart::Preset(preset) => page.show_preset(*preset),
            UsagePart::Step { later } => page.step_time(*later),
            UsagePart::Leave => page.leave(),
            UsagePart::Metric(metric) => page.count_by(*metric),
            UsagePart::Point(span) => page.press_point(*span),
            UsagePart::Series(dimension, key) | UsagePart::Chip(dimension, key) => {
                page.toggle(*dimension, key);
            }
            UsagePart::ShowAll => page.widen_all(),
            UsagePart::Row(ListKey::Members(dimension), key) => {
                page.select(Stop::Row(ListKey::Members(*dimension), key.clone()));
                page.toggle(*dimension, key);
            }
            UsagePart::Split(split) => page.divide(*split),
            UsagePart::Order(column) => page.sort(*column),
            UsagePart::Allowance(account, length) => {
                page.select(Stop::Allowance(account.clone(), *length));
                page.show_cycle(account, *length);
            }
            UsagePart::Fold(section) => page.fold(*section),
            UsagePart::Row(ListKey::Kinds, _) | UsagePart::Body => {}
        }
        self.usage.changed = true;
        self.focus_page(&target.page, target.area.as_ref())
    }
}
