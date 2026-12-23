//! The menu of one row of a page, from the pointer or a key: what the row offers, titled by what it
//! is about.

use super::super::{WorkbenchClientUi, WorkbenchClientView};
use crate::action_menu::{DrawnProcessesRow, MenuAnchor, MenuTarget};
use crate::processes_page::values::{Act, Body, Row, RowKey, offers};
use crate::terminal_text::sanitize_terminal_text;
use orchbee_workbench_protocol::WorkbenchContentId;

pub(in crate::workbench_client::ui) struct RowMenu {
    pub(in crate::workbench_client::ui) title: String,
    pub(in crate::workbench_client::ui) acts: Vec<Act>,
}

impl WorkbenchClientUi {
    /// The row a menu names, while its page lists it.
    pub(in crate::workbench_client::ui) fn drawn_processes_row(
        &self,
        drawn: &DrawnProcessesRow,
    ) -> Option<(&WorkbenchContentId, &Row)> {
        let (content, page) = self
            .processes
            .pages
            .iter()
            .find(|(content, _)| content.as_str() == drawn.page.content)?;
        Some((content, page.row(&drawn.row)?))
    }

    /// The menu of the row `drawn`; none where the row offers nothing.
    pub(in crate::workbench_client::ui) fn processes_row_menu(
        &self,
        drawn: &DrawnProcessesRow,
    ) -> Option<RowMenu> {
        let (_, row) = self.drawn_processes_row(drawn)?;
        let acts: Vec<Act> = offers(row).into_iter().map(|(act, _)| act).collect();
        (!acts.is_empty()).then(|| RowMenu {
            title: row_title(&row.body),
            acts,
        })
    }

    /// Opens the menu of the row `key` of the page `content`, which a key or a press asked for,
    /// under the row where the last frame shows it.
    pub(super) fn open_processes_row_menu(&mut self, content: &WorkbenchContentId, key: &RowKey) {
        let Some(page) = self
            .focused_content()
            .filter(|page| page.content == content.as_str())
        else {
            return;
        };
        let anchor = self
            .processes
            .pages
            .get(content)
            .and_then(|page| page.shown_at(key))
            .map(|(column, row)| MenuAnchor::Pointer { column, row });
        let target = MenuTarget::ProcessesRow(DrawnProcessesRow {
            page,
            row: key.clone(),
        });
        // Its first row is the candidate at once: the row was chosen, not only pointed at.
        self.open_action_menu_hidden(target, anchor, false, false, None);
    }

    /// Does what a person chose in the menu of the row `drawn`.
    pub(in crate::workbench_client::ui) fn run_processes_row_menu(
        &mut self,
        drawn: &DrawnProcessesRow,
        act: Act,
    ) {
        let Some(content) = self
            .drawn_processes_row(drawn)
            .map(|(content, _)| content.clone())
        else {
            return;
        };
        self.act_on_processes_row(&content, &drawn.row, act);
        self.relist_processes(&content);
    }
}

impl WorkbenchClientView<'_> {
    /// The row of the page `content` whose menu is open.
    pub(crate) fn processes_menu_row(&self, content: &str) -> Option<&RowKey> {
        let (MenuTarget::ProcessesRow(drawn), _) = self.action_menu_root()? else {
            return None;
        };
        (drawn.page.content == content).then_some(&drawn.row)
    }
}

/// What a person calls the row: what it is found by in the list.
fn row_title(body: &Body) -> String {
    let named = |name: &str, port| format!("{} {port}", sanitize_terminal_text(name));
    match body {
        Body::Service(service) => named(&service.program, service.port),
        Body::Other(other) => match &other.program {
            Some(program) => named(program, other.port),
            None => other.port.to_string(),
        },
        Body::Forward { local, .. } => format!("localhost:{local}"),
        Body::Terminal(terminal) => sanitize_terminal_text(&terminal.name).into_owned(),
        Body::Process(process) => sanitize_terminal_text(&process.program).into_owned(),
        _ => String::new(),
    }
}
