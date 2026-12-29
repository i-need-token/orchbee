//! The menu of a page, from the pointer or a key: what its curve can be divided by, and the way to
//! Desktop.

use super::super::WorkbenchClientUi;
use crate::action_menu::MenuTarget;
use crate::usage_page::count::Split;
use crate::usage_page::keys::Act;
use crate::workbench_state::DrawnContentTarget;
use orchbee_workbench_protocol::WorkbenchContentId;

pub(in crate::workbench_client::ui) struct PageMenu {
    pub(in crate::workbench_client::ui) acts: Vec<Act>,
    /// What the curve is divided by.
    pub(in crate::workbench_client::ui) divided: Split,
}

impl WorkbenchClientUi {
    /// The menu of the page `drawn`, while this window has it.
    pub(in crate::workbench_client::ui) fn usage_page_menu(
        &self,
        drawn: &DrawnContentTarget,
    ) -> Option<PageMenu> {
        let page = self.usage.page(drawn)?;
        let mut acts: Vec<Act> = page.splits().into_iter().map(Act::Divide).collect();
        // Desktop is asked only for what the shown Tab holds.
        if self.desktop_focus(drawn).is_some() {
            acts.push(Act::ShowInDesktop);
        }
        (!acts.is_empty()).then(|| PageMenu {
            acts,
            divided: page.choice().split,
        })
    }

    /// Opens the menu of the page `content` in the focused Panel, which a key asked for.
    pub(super) fn open_usage_page_menu(&mut self, content: &WorkbenchContentId) {
        let Some(page) = self
            .focused_content()
            .filter(|page| page.content == content.as_str())
        else {
            return;
        };
        // The way in force is the candidate at once.
        self.open_action_menu_hidden(MenuTarget::UsagePage(page), None, false, false, None);
    }

    /// Does what a person chose in the menu of the page `drawn`.
    pub(in crate::workbench_client::ui) fn run_usage_page_menu(
        &mut self,
        drawn: &DrawnContentTarget,
        act: Act,
    ) {
        match act {
            Act::Divide(split) => {
                if let Some(page) = self.usage.page_mut(drawn) {
                    page.divide(split);
                    self.usage.changed = true;
                }
            }
            Act::ShowInDesktop => self.show_in_desktop(drawn),
        }
    }
}
