//! Shared projection text uses the same rows as its machine document.
use super::{Inspection, List};
use crate::cli_text::{
    CliText,
    escape::{display_width, unquoted},
};
use crate::{
    cli::{
        output::{Bounded, TooLarge},
        present::{table_rows, truncate_folder_cell, truncate_terminal_cell},
        session_machines::is_away,
    },
    invocation::QueryCommand,
    localization::Locale,
};

/// The widest name an aligned list keeps whole: the longest one `agent start --name` gives.
const MAXIMUM_NAME_WIDTH: usize = crate::invocation::MAXIMUM_AGENT_NAME;
/// The widest program and machine an aligned list keeps whole.
const MAXIMUM_LABEL_WIDTH: usize = 12;
/// The widest Workspace name an aligned list keeps whole.
const MAXIMUM_WORKSPACE_WIDTH: usize = 16;
/// The narrowest directory column the aligned list keeps.
const MINIMUM_CWD_WIDTH: usize = 12;

/// The human Agent list. `*` marks the Agent that runs the command, and the machine is a column only
/// where some Agent runs on another one, as the Workspace is where they stand in several and there is
/// room for it. Handles are never cut, nor are names `agent start` gives.
pub(in crate::cli) fn render_list(
    out: &mut Bounded,
    list: &List,
    locale: Locale,
) -> Result<(), TooLarge> {
    let text = CliText::new(locale);
    let marked = list.items.iter().any(|item| item.caller);
    let mark = |caller: bool, cell: &str| match (marked, caller) {
        (false, _) => cell.to_owned(),
        (true, true) => format!("* {cell}"),
        (true, false) => format!("  {cell}"),
    };
    let elsewhere = list
        .items
        .iter()
        .filter_map(|item| item.machine.as_ref())
        .any(|machine| machine.token != list.here.as_str());
    let [name, handle, agent, state, machine, workspace, cwd] = text.cli_projection_headers();
    let name = mark(false, name);
    let mut headers = vec![name.as_str(), handle, agent, state];
    headers.extend(elsewhere.then_some(machine));
    let mut rows = list
        .items
        .iter()
        .map(|item| {
            let name =
                truncate_terminal_cell(item.name.as_deref().unwrap_or("-"), MAXIMUM_NAME_WIDTH);
            let mut cells = vec![
                mark(item.caller, &name),
                item.handle.clone().unwrap_or_else(|| "-".into()),
                truncate_terminal_cell(item.row.provider(), MAXIMUM_LABEL_WIDTH),
                text.cli_projection_status(item.row.status()).to_owned(),
            ];
            cells.extend(elsewhere.then(|| {
                let machine = item.machine.as_ref();
                let Some(machine) = machine.filter(|on| on.token != list.here.as_str()) else {
                    return "-".to_owned();
                };
                let named = machine.label.as_deref().unwrap_or(&machine.token);
                let named = truncate_terminal_cell(named, MAXIMUM_LABEL_WIDTH);
                // What the row says of an Agent there is what was last heard of it.
                match machine.state.filter(|state| is_away(*state)) {
                    Some(_) => {
                        let state = text.cli_machine_hub_machine_state(machine.state);
                        format!("{named} ({state})")
                    }
                    None => named,
                }
            }));
            cells
        })
        .collect::<Vec<_>>();
    // 80 cells less the other columns and their two-cell gaps. A directory without room beside
    // them stays whole, and the table turns to records where it no longer fits.
    let width = |header: &str, cells: &mut dyn Iterator<Item = usize>| {
        2 + cells.fold(display_width(header), usize::max)
    };
    let mut taken: usize = headers
        .iter()
        .enumerate()
        .map(|(column, header)| {
            width(
                header,
                &mut rows.iter().map(|cells| display_width(&cells[column])),
            )
        })
        .sum();
    let workspaces: Vec<_> = list
        .items
        .iter()
        .map(|item| {
            let label = item.workspace.as_deref().unwrap_or("-");
            truncate_terminal_cell(label, MAXIMUM_WORKSPACE_WIDTH)
        })
        .collect();
    let workspace_width = width(
        workspace,
        &mut workspaces.iter().map(|cell| display_width(cell)),
    );
    if workspaces.iter().any(|other| *other != workspaces[0])
        && taken + workspace_width + MINIMUM_CWD_WIDTH <= 80
    {
        taken += workspace_width;
        headers.push(workspace);
        for (cells, workspace) in rows.iter_mut().zip(workspaces) {
            cells.push(workspace);
        }
    }
    let cwd_width = 80usize.saturating_sub(taken);
    for (cells, item) in rows.iter_mut().zip(&list.items) {
        let directory = item.cwd.as_deref().unwrap_or("-");
        cells.push(if cwd_width < MINIMUM_CWD_WIDTH {
            unquoted(directory)
        } else {
            truncate_folder_cell(directory, cwd_width)
        });
    }
    headers.push(cwd);
    table_rows(out, &headers, &rows)?;
    if let Some(cursor) = &list.next {
        out.push(&text.cli_agent_next_cursor(cursor.as_str()))?;
    }
    Ok(())
}
pub(in crate::cli) fn render_inspection(
    out: &mut Bounded,
    doc: &Inspection,
    command: &QueryCommand,
    locale: Locale,
) -> Result<(), TooLarge> {
    let [_, _, agent, state, ..] = CliText::new(locale).cli_projection_headers();
    out.write(format_args!(
        "{}: {}\n{}: {}\n",
        agent,
        unquoted(doc.row.provider()),
        state,
        CliText::new(locale).cli_projection_status(doc.row.status()),
    ))?;
    crate::cli::present::render(out, &doc.detail, command, locale)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        agent_projection::tests::{rows, state},
        cli::agent_projection::{Item, ItemMachine},
    };
    use orchbee_workbench_protocol::WorkbenchPlacement;

    fn local() -> ItemMachine {
        ItemMachine {
            token: "local".into(),
            label: None,
            state: None,
        }
    }

    #[test]
    fn list_text_and_json_share_global_number_provider_state_and_nullable_directory() {
        let row = rows(Vec::new(), vec![state(12, Some("grok-build"))]).remove(0);
        let list = List {
            items: vec![Item {
                ordinal: 51,
                row,
                handle: Some("panel:0xb".into()),
                name: Some("reviewer".into()),
                caller: true,
                machine: Some(local()),
                workspace: Some("shop".into()),
                cwd: Some("C:\\项目\\very-long-directory-which-is-clipped\\at-its-start".into()),
                client: None,
            }],
            revision: orchbee_agent_observation_protocol::AgentSafeInteger::new(2),
            next: None,
            client: None,
            here: WorkbenchPlacement::Local,
        };
        let json = list.document();
        assert_eq!(json["items"][0]["ordinal"], 51);
        assert_eq!(json["items"][0]["provider"], "grok");
        assert_eq!(json["items"][0]["source"], "terminal");
        assert_eq!(json["items"][0]["name"], "reviewer");
        assert!(json["items"][0]["canonical"].is_null());
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let text = String::from_utf8(
                crate::cli::output::render_text(|out| render_list(out, &list, locale)).unwrap(),
            )
            .unwrap();
            assert!(text.contains("panel:0xb"));
            assert!(text.contains("grok"));
            assert!(text.contains("reviewer"));
            assert!(text.contains(CliText::new(locale).cli_projection_status("idle")));
            assert_eq!(text.lines().count(), 2);
            assert!(
                text.lines()
                    .all(|line| crate::cli_text::escape::display_width(line) <= 80),
                "{text}"
            );
            assert!(
                !text.contains("shop"),
                "one Workspace needs no column: {text}"
            );
            // A folder that does not fit keeps its end, which names it.
            assert!(!text.contains("C:\\项目"), "{text}");
            assert!(text.contains("-is-clipped\\at-its-start\n"), "{text}");
        }
    }

    #[test]
    fn a_sub_agent_lists_the_handle_that_selects_it_and_not_its_main_agent() {
        use crate::{
            cli::results::{self, Projection},
            invocation::Target,
        };
        use orchbee_workbench_protocol::{PanelNode, TerminalId};
        // The fixture's first Tab is Panel 11: presentation 12 is its main terminal and 13 a child
        // terminal, here with a full-width ID as the Host mints them.
        let mut snapshot = orchbee_workbench_client::test_support::machine_agents::fixture();
        let PanelNode::Panel(found_panel) = &mut snapshot.terminal_contexts[0].tabs[0].root else {
            unreachable!("the fixture's Tab is one Panel");
        };
        let Some(found_terminal) = found_panel.sole_terminal_mut() else {
            unreachable!("the fixture's Tab is one Panel");
        };
        let child_presentations = &mut found_terminal.child_presentations;
        child_presentations[0]
            .binding
            .as_mut()
            .expect("the fixture's child terminal is bound")
            .terminal_id = TerminalId::parse(&"f".repeat(32)).unwrap();
        let items = rows(
            Vec::new(),
            vec![state(12, Some("claude")), state(13, Some("claude"))],
        )
        .into_iter()
        .enumerate()
        .map(|(index, row)| Item {
            ordinal: index + 1,
            handle: super::super::handle(&snapshot, &row),
            row,
            name: None,
            caller: false,
            machine: Some(local()),
            workspace: Some(format!("shop {index}")),
            cwd: Some("C:\\work\\a-directory-too-long-to-sit-beside-a-terminal-handle".into()),
            client: None,
        })
        .collect::<Vec<_>>();
        for item in &items {
            let handle = item.handle.clone().expect("a placed Agent has a handle");
            // Select as an Agent target does: a Panel by its main terminal, a terminal by itself.
            let target = Target::Selector(handle.clone());
            let presentation = if handle.starts_with("panel:0x") {
                let Ok(Projection::PanelGet(panel)) =
                    results::project(&QueryCommand::PanelGet(target), &snapshot)
                else {
                    panic!("{handle} selects no Panel");
                };
                panel
                    .primary_presentation
                    .expect("a placed Agent's Panel has a main terminal")
                    .presentation_id
            } else {
                results::terminal_select(&snapshot, &target)
                    .unwrap()
                    .presentation_id
            };
            let selected = items
                .iter()
                .filter(|other| other.row.in_presentation(&presentation))
                .map(|other| other.ordinal)
                .collect::<Vec<_>>();
            assert_eq!(selected, [item.ordinal], "{handle}");
        }
        let list = List {
            items,
            revision: orchbee_agent_observation_protocol::AgentSafeInteger::new(2),
            next: None,
            client: None,
            here: WorkbenchPlacement::Local,
        };
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let text = String::from_utf8(
                crate::cli::output::render_text(|out| render_list(out, &list, locale)).unwrap(),
            )
            .unwrap();
            for item in &list.items {
                assert!(text.contains(item.handle.as_deref().unwrap()), "{text}");
            }
            assert!(
                text.contains("C:\\work\\a-directory-too-long-to-sit-beside-a-terminal-handle"),
                "{text}"
            );
            assert!(
                text.lines()
                    .all(|line| crate::cli_text::escape::display_width(line) <= 80),
                "{text}"
            );
        }
    }
}
