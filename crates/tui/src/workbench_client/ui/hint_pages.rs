//! Opens the web page a one-time hint leads to, from the hint, its menu row or its row in Settings ›
//! About. Where no browser opens from this session, About shows the page's address and copies it.

use super::{ClientActionDisposition, WorkbenchClientNotice, WorkbenchClientUi, settings::Landing};
use crate::{
    native_settings::PageRoute,
    one_time_hint::OneTimeHint,
    tui_capabilities::{Capabilities, Capability},
};

pub(super) const fn page_route(capabilities: Capabilities) -> PageRoute {
    if capabilities.supports(Capability::Browser) {
        PageRoute::Open
    } else if capabilities.supports(Capability::Clipboard) {
        PageRoute::Copy
    } else {
        PageRoute::Show
    }
}

impl WorkbenchClientUi {
    /// Opens the page `hint` leads to, or without a browser its row in Settings › About.
    pub(super) fn open_hint_page(&mut self, hint: OneTimeHint) -> ClientActionDisposition {
        let (disposition, reached) = if page_route(self.capabilities) == PageRoute::Open {
            let admitted = self.browse(hint.address());
            (ClientActionDisposition::KeepNavigator, admitted)
        } else {
            let disposition = self.request_settings_at(Landing::HintPage(hint));
            let opened = disposition == ClientActionDisposition::DismissNavigator;
            (disposition, opened)
        };
        if reached {
            self.opened_hint_page = Some(hint);
        }
        disposition
    }

    /// Opens or copies the page the last press on one of About's rows asked for.
    pub(super) fn follow_about_press(&mut self) {
        let Some(hint) = self.settings.editor.take_page() else {
            return;
        };
        let reached = match page_route(self.capabilities) {
            PageRoute::Open => self.browse(hint.address()),
            PageRoute::Copy => self.copy_address(hint.address()),
            PageRoute::Show => false,
        };
        if reached {
            self.opened_hint_page = Some(hint);
        }
    }

    fn copy_address(&mut self, address: &str) -> bool {
        let copied = self.effects.enqueue_chrome(address.to_owned());
        if !copied && let Some(state) = self.state.as_mut() {
            state.set_notice(WorkbenchClientNotice::CopyFailed);
        }
        copied
    }

    /// The hint whose page the person opened since the last call.
    pub(in crate::workbench_client) const fn take_opened_hint_page(
        &mut self,
    ) -> Option<OneTimeHint> {
        self.opened_hint_page.take()
    }
}
