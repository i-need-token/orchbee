//! Shared projection text uses the same rows and ordinals as its machine document.
use super::{Inspection, Item, List};
use crate::cli_text::CliText;
use crate::{
    cli::{
        output::{Bounded, TooLarge},
        present::{compact_table, table_rows, truncate_terminal_cell},
    },
    invocation::QueryCommand,
    localization::Locale,
};

/// The narrowest directory column the aligned list keeps.
const MINIMUM_CWD_WIDTH: usize = 12;

pub(in crate::cli) fn render_list(
    out: &mut Bounded,
    list: &List,
    locale: Locale,
) -> Result<(), TooLarge> {
    let headers = CliText::new(locale).cli_projection_headers();
    let handle_width = list
        .items
        .iter()
        .filter_map(|i| i.handle.as_ref())
        .map(String::len)
        .max()
        .unwrap_or(0)
        .max(crate::cli_text::escape::display_width(headers[1]));
    let name_width = list
        .items
        .iter()
        .filter_map(|i| i.name.as_deref())
        .map(crate::cli_text::escape::display_width)
        .max()
        .unwrap_or(0)
        .clamp(crate::cli_text::escape::display_width(headers[3]), 12);
    // 80 cells less the fixed columns (#, AGENT, STATE) and five two-cell gaps.
    let cwd_width = 45usize.saturating_sub(handle_width + name_width);
    let cells = |item: &Item, cwd_width: Option<usize>| {
        let cwd = item.cwd.as_deref().unwrap_or("-");
        vec![
            item.ordinal.to_string(),
            item.handle.clone().unwrap_or_else(|| "-".into()),
            truncate_terminal_cell(item.row.provider(), 12),
            truncate_terminal_cell(item.name.as_deref().unwrap_or("-"), name_width),
            CliText::new(locale)
                .cli_projection_status(item.row.status())
                .into(),
            cwd_width.map_or_else(
                || crate::cli_text::escape::unquoted(cwd),
                |width| truncate_terminal_cell(cwd, width),
            ),
        ]
    };
    if cwd_width < MINIMUM_CWD_WIDTH {
        // A child terminal's handle is never cut, so the directory gets no room beside it: the
        // rows keep every cell whole, aligned when they still fit 80 cells and as records if not.
        let rows = list
            .items
            .iter()
            .map(|item| cells(item, None))
            .collect::<Vec<_>>();
        table_rows(out, &headers, &rows)?;
    } else {
        compact_table(
            out,
            &headers,
            &[4, handle_width, 12, name_width, 9, cwd_width],
            &list.items,
            |item| cells(item, Some(cwd_width)),
        )?;
    }
    if let Some(cursor) = &list.next {
        out.push(&CliText::new(locale).cli_agent_next_cursor(cursor.as_str()))?;
    }
    Ok(())
}
pub(in crate::cli) fn render_inspection(
    out: &mut Bounded,
    doc: &Inspection,
    command: &QueryCommand,
    locale: Locale,
) -> Result<(), TooLarge> {
    let headers = CliText::new(locale).cli_projection_headers();
    out.write(format_args!(
        "{}: {}\n{}: {}\n",
        headers[2],
        crate::cli_text::escape::unquoted(doc.row.provider()),
        headers[4],
        CliText::new(locale).cli_projection_status(doc.row.status()),
    ))?;
    crate::cli::present::render(out, &doc.detail, command, locale)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_projection::tests::{rows, state};

    #[test]
    fn list_text_and_json_share_global_number_provider_state_and_nullable_directory() {
        let row = rows(Vec::new(), vec![state(12, Some("grok-build"))]).remove(0);
        let list = List {
            items: vec![Item {
                ordinal: 51,
                row,
                handle: Some("@panel:0xb".into()),
                name: Some("reviewer".into()),
                cwd: Some("C:\\项目\\very-long-directory-which-is-clipped".into()),
                client: None,
            }],
            revision: orchbee_agent_observation_protocol::AgentSafeInteger::new(2),
            next: None,
            client: None,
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
            assert!(text.contains("@panel:0xb"));
            assert!(text.contains("grok"));
            assert!(text.contains("reviewer"));
            assert!(text.contains(CliText::new(locale).cli_projection_status("idle")));
            assert_eq!(text.lines().count(), 2);
            assert!(
                text.lines()
                    .all(|line| crate::cli_text::escape::display_width(line) <= 80),
                "{text}"
            );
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
        let Some(found_terminal) = found_panel
            .contents
            .iter_mut()
            .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
        else {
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
            cwd: Some("C:\\work\\a-directory-too-long-to-sit-beside-a-terminal-handle".into()),
            client: None,
        })
        .collect::<Vec<_>>();
        for item in &items {
            let handle = item.handle.clone().expect("a placed Agent has a handle");
            // Select as an Agent target does: a Panel by its main terminal, a terminal by itself.
            let target = Target::Selector(handle.clone());
            let presentation = if handle.starts_with("@panel:") {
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
