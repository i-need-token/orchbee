//! Text presentation for query results: fixed-width tables with escaped,
//! width-bounded labels, and field blocks for `get` commands. Everything is
//! written piece by piece into the bounded preparation sink, so an oversized
//! render aborts at the 8 MiB bound instead of assembling the full body.

use crate::cli_text::{CliLabels, CliText};
use crate::terminal_title::{display_name, program_name};
use serde_json::Value;

use orchbee_agent_observation_protocol::AgentListOutcome;
use orchbee_agent_observation_protocol::{AgentGetOutcome, AgentSessionDetail};
use orchbee_workbench_protocol::{
    LaunchProfileEntry, TerminalRuntimeState, WorktreeEntry, WorktreeEntryText,
};
use unicode_segmentation::UnicodeSegmentation;

use super::output::{Bounded, TooLarge};
use super::results::{
    AgentWaitDoc, ContentRow, ContextRef, LaunchProfileCatalogSelection, PanelDoc, PanelRow,
    PresentationRow, Projection, StatusDoc, TerminalRow, local_report::CheckReport,
};
use crate::cli_text::escape::{
    display_width, escape, quoted, table_label, table_label_width, unquoted,
};
use crate::invocation::QueryCommand;
use crate::localization::{Locale, RuntimeText};

/// Render one table under the bound: header plus aligned rows. Column widths
/// are measured on per-row cells — the only intermediate allocation is one
/// row at a time, never the whole body. A table with no rows is just its
/// header — an empty result set is a successful answer.
fn table<Row>(
    out: &mut Bounded,
    headers: &[&str],
    rows: &[Row],
    cells: impl Fn(&Row) -> Vec<String>,
) -> Result<(), TooLarge> {
    let mut widths: Vec<usize> = headers.iter().map(|header| display_width(header)).collect();
    for row in rows {
        for (index, cell) in cells(row).iter().enumerate() {
            widths[index] = widths[index].max(display_width(cell));
        }
    }
    // Full IDs remain copyable. Wide tables degrade to labeled records instead
    // of pushing the important columns beyond an ordinary 80-cell terminal.
    if widths.iter().sum::<usize>() + headers.len().saturating_sub(1) * 2 > 80 && !rows.is_empty() {
        for (index, row) in rows.iter().enumerate() {
            if index > 0 {
                out.push("\n")?;
            }
            for (header, cell) in headers.iter().zip(cells(row)) {
                field(out, header, &cell)?;
            }
        }
        return Ok(());
    }
    let render_row = |cells: &[String], out: &mut Bounded| -> Result<(), TooLarge> {
        for (index, cell) in cells.iter().enumerate() {
            if index > 0 {
                out.push("  ")?;
            }
            out.push(cell)?;
            if index + 1 < cells.len() {
                let padding = widths[index].saturating_sub(display_width(cell));
                out.push(&" ".repeat(padding))?;
            }
        }
        out.push("\n")
    };
    render_row(
        &headers
            .iter()
            .map(|header| (*header).to_owned())
            .collect::<Vec<_>>(),
        out,
    )?;
    for row in rows {
        render_row(&cells(row), out)?;
    }
    Ok(())
}

/// `rows` as [`table`] renders them: aligned under `headers`, or as labeled records when the table
/// would be wider than 80 cells.
pub(crate) fn table_rows(
    out: &mut Bounded,
    headers: &[&str],
    rows: &[Vec<String>],
) -> Result<(), TooLarge> {
    table(out, headers, rows, Clone::clone)
}

/// Render a compact, localized list table. Callers reserve the full width of
/// selector cells and bound all display labels before they reach this sink.
pub(super) fn compact_table<Row>(
    out: &mut Bounded,
    headers: &[&str],
    widths: &[usize],
    rows: &[Row],
    cells: impl Fn(&Row) -> Vec<String>,
) -> Result<(), TooLarge> {
    let render_row = |cells: &[String], out: &mut Bounded| -> Result<(), TooLarge> {
        for (index, cell) in cells.iter().enumerate() {
            if index > 0 {
                out.push("  ")?;
            }
            out.push(cell)?;
            if index + 1 < cells.len() {
                out.push(&" ".repeat(widths[index].saturating_sub(display_width(cell))))?;
            }
        }
        out.push("\n")
    };
    render_row(
        &headers
            .iter()
            .map(|header| (*header).to_owned())
            .collect::<Vec<_>>(),
        out,
    )?;
    for row in rows {
        render_row(&cells(row), out)?;
    }
    Ok(())
}

fn workspace_list(
    out: &mut Bounded,
    rows: &[super::results::WorkspaceRow],
    text: &CliLabels,
    locale: Locale,
) -> Result<(), TooLarge> {
    const NAME_WIDTH: usize = 18;
    const PROJECT_WIDTH: usize = 14;
    let handle_width = rows
        .iter()
        .map(|row| display_width(&row.handle))
        .max()
        .unwrap_or(0)
        .max(display_width(text.workspace_headers[0]));
    let widths = [handle_width, NAME_WIDTH, PROJECT_WIDTH];
    compact_table(out, &text.workspace_headers, &widths, rows, |row| {
        let project = match (&row.project_id, &row.project_label) {
            (None, _) => CliText::new(locale).cli_ungrouped(),
            (Some(_), Some(label)) => label.as_str(),
            (Some(_), None) => "-",
        };
        vec![
            row.handle.clone(),
            table_label_width(&row.label, NAME_WIDTH),
            table_label_width(project, PROJECT_WIDTH),
        ]
    })
}

/// Where a Tab's label stops in the lists that name it, so they name a Tab alike.
const TAB_NAME_WIDTH: usize = 18;

fn tab_list(
    out: &mut Bounded,
    rows: &[super::results::TabRow],
    text: &CliLabels,
) -> Result<(), TooLarge> {
    const PANELS_WIDTH: usize = 6;
    const WORKSPACE_WIDTH: usize = 13;
    let handle_width = rows
        .iter()
        .map(|row| display_width(&row.handle))
        .max()
        .unwrap_or(0)
        .max(display_width(text.tab_headers[0]));
    let widths = [handle_width, TAB_NAME_WIDTH, PANELS_WIDTH, WORKSPACE_WIDTH];
    compact_table(out, &text.tab_headers, &widths, rows, |row| {
        let owner = table_label_width(&row.context.workspace_label, WORKSPACE_WIDTH);
        vec![
            row.handle.clone(),
            table_label_width(&row.label, TAB_NAME_WIDTH),
            row.panel_count.to_string(),
            owner,
        ]
    })
}

/// Label/value rows aligned on the widest label.
fn aligned(out: &mut Bounded, rows: &[(&str, String)]) -> Result<(), TooLarge> {
    let width = rows
        .iter()
        .map(|(label, _)| display_width(label))
        .max()
        .unwrap_or(0);
    for (label, value) in rows {
        out.write(format_args!(
            "{label}{}{value}\n",
            " ".repeat(width - display_width(label) + 2)
        ))?;
    }
    Ok(())
}

pub(super) fn field(out: &mut Bounded, name: &str, value: &str) -> Result<(), TooLarge> {
    let padding = 14_usize.saturating_sub(display_width(name)).max(2);
    out.write(format_args!("{name}{}{value}\n", " ".repeat(padding)))
}

/// The owning Workspace as a person names it, with its ID for targeting.
fn workspace_text(context: &ContextRef) -> String {
    format!(
        "{} ({})",
        quoted(&context.workspace_label),
        context.workspace_id
    )
}

/// The bound terminal, or why a restore holds the Presentation without one.
fn terminal_cell(terminal: Option<&String>, held: Option<&String>, text: &CliLabels) -> String {
    match (terminal, held) {
        (Some(terminal), _) => terminal.clone(),
        (None, Some(_)) => text.directory_unavailable.to_owned(),
        (None, None) => "-".to_owned(),
    }
}

/// A Presentation's terminal as `panel get` shows it: its terminal, or why a restore held it
/// without one.
fn presentation_cell(row: &PresentationRow, locale: Locale) -> String {
    match row.ended_before_restart {
        Some(end) if row.terminal_id.is_none() => {
            CliText::new(locale).cli_ended_before_restart(end)
        }
        _ => terminal_cell(
            row.terminal_id.as_ref(),
            row.unavailable_directory.as_ref(),
            CliText::new(locale).cli_labels(),
        ),
    }
}

/// The human terminal table: location handles, the state and the path are
/// never cut; only the title, Agent and Tab labels stop at their declared widths.
/// When the caller's own terminal is listed, `*` marks its row.
fn terminal_table(
    out: &mut Bounded,
    text: &CliLabels,
    doc: &super::results::TerminalListDocument,
    locale: Locale,
) -> Result<(), TooLarge> {
    const LABEL_LIMITS: [(usize, usize); 2] = [(1, 24), (2, 14)];
    let headers = &text.terminal_list_headers;
    let fallback = terminal_handles(&doc.rows);
    let rows: Vec<Vec<String>> = doc
        .rows
        .iter()
        .enumerate()
        .map(|(index, _row)| terminal_list_cells(&fallback[index], doc.details.get(index), locale))
        .collect();
    let caller = |index: usize| doc.details.get(index).is_some_and(|details| details.caller);
    let marked = (0..rows.len()).any(caller);
    let mut widths: Vec<usize> = headers.iter().map(|header| display_width(header)).collect();
    for cells in &rows {
        for (column, cell) in cells.iter().enumerate() {
            let limit = LABEL_LIMITS
                .iter()
                .find(|(label, _)| *label == column)
                .map_or(usize::MAX, |(_, limit)| *limit);
            widths[column] = widths[column].max(terminal_cell_width(cell).min(limit));
        }
    }

    let render_row = |marker: &str, cells: &[String], out: &mut Bounded| -> Result<(), TooLarge> {
        if marked {
            out.push(marker)?;
        }
        for (index, (cell, width)) in cells.iter().zip(&widths).enumerate() {
            if index > 0 {
                out.push("  ")?;
            }
            let cell = if LABEL_LIMITS.iter().any(|(label, _)| *label == index) {
                truncate_terminal_cell(cell, *width)
            } else {
                unquoted(cell)
            };
            out.push(&cell)?;
            if index + 1 < cells.len() {
                out.push(&" ".repeat(width.saturating_sub(display_width(&cell))))?;
            }
        }
        out.push("\n")
    };

    render_row(
        "  ",
        &headers
            .iter()
            .map(|header| (*header).to_owned())
            .collect::<Vec<_>>(),
        out,
    )?;
    for (index, cells) in rows.iter().enumerate() {
        render_row(if caller(index) { "* " } else { "  " }, cells, out)?;
    }
    Ok(())
}

fn terminal_list_cells(
    fallback_handle: &str,
    details: Option<&super::results::TerminalListDetails>,
    locale: Locale,
) -> Vec<String> {
    let empty = super::results::TerminalListDetails::default();
    let details = details.unwrap_or(&empty);
    let words = CliText::new(locale);
    let state = details
        .state
        .map(|state| words.cli_terminal_list_state(state))
        .unwrap_or("-");
    let placement = details.placement.as_ref();
    let tab = placement.map_or_else(
        || "-".to_owned(),
        |placement| {
            format!(
                "{} {}",
                placement.tab,
                table_label_width(&placement.tab_label, TAB_NAME_WIDTH)
            )
        },
    );
    let position = placement
        .map(|placement| {
            placement
                .position
                .iter()
                .map(|side| words.cli_panel_side(*side))
                .collect::<Vec<_>>()
                .join("/")
        })
        .filter(|position| !position.is_empty())
        .unwrap_or_else(|| "-".to_owned());
    vec![
        placement.map_or_else(|| fallback_handle.to_owned(), |p| p.handle.clone()),
        placement
            .and_then(|placement| placement.custom_label.clone())
            .or_else(|| {
                details
                    .title
                    .as_deref()
                    .and_then(|title| display_name(title, locale))
            })
            .or_else(|| {
                placement
                    .and_then(|placement| placement.program.as_deref())
                    .and_then(|program| program_name(program, locale))
            })
            .unwrap_or_else(|| "-".to_owned()),
        details.agent.clone().unwrap_or_else(|| "-".to_owned()),
        state.to_owned(),
        placement.map_or_else(|| "-".to_owned(), |p| p.workspace.clone()),
        tab,
        position,
        placement.map_or_else(|| "-".to_owned(), |p| p.panel.clone()),
        details.cwd.clone().unwrap_or_else(|| "-".to_owned()),
    ]
}

/// Print stable compact identities when no snapshot placement was attached.
fn terminal_handles(rows: &[TerminalRow]) -> Vec<String> {
    crate::invocation::handles::stable(
        "terminal",
        &rows
            .iter()
            .map(|r| r.terminal_id.as_str())
            .collect::<Vec<_>>(),
    )
}

pub(super) fn truncate_terminal_cell(value: &str, width: usize) -> String {
    if terminal_cell_width(value) <= width {
        return unquoted(value);
    }
    if width == 0 {
        return String::new();
    }

    let mut rendered = String::new();
    let mut used = 0;
    for grapheme in value.graphemes(true) {
        let fragment = unquoted(grapheme);
        let fragment_width = display_width(&fragment);
        if used + fragment_width > width.saturating_sub(1) {
            rendered.push('…');
            return rendered;
        }
        rendered.push_str(&fragment);
        used += fragment_width;
    }
    rendered
}

/// The folder `path` in at most `width` cells. A longer one loses its start: its end names the
/// folder and tells it from the others.
pub(super) fn truncate_folder_cell(path: &str, width: usize) -> String {
    if terminal_cell_width(path) <= width {
        return unquoted(path);
    }
    let mut kept = Vec::new();
    let mut used = 1;
    for grapheme in path.graphemes(true).rev() {
        let fragment = unquoted(grapheme);
        used += display_width(&fragment);
        if used > width {
            break;
        }
        kept.push(fragment);
    }
    kept.extend((width > 0).then(|| "…".to_owned()));
    kept.into_iter().rev().collect()
}

fn terminal_cell_width(value: &str) -> usize {
    value
        .graphemes(true)
        .map(|grapheme| display_width(&unquoted(grapheme)))
        .sum()
}

/// Non-UTF-8 values render as `hex:`-prefixed lowercase hex; UTF-8 paths and
/// refs pass through the same escaping as every other user-controlled value.
fn worktree_path(value: &WorktreeEntryText) -> String {
    match value {
        WorktreeEntryText::Utf8(text) => crate::native_path::display(text),
        WorktreeEntryText::Bytes(bytes) => format!("hex:{}", crate::hex::encode(bytes)),
    }
}

fn worktree_text(value: &WorktreeEntryText) -> String {
    match value {
        WorktreeEntryText::Utf8(text) => quoted(text),
        WorktreeEntryText::Bytes(bytes) => format!("hex:{}", crate::hex::encode(bytes)),
    }
}

fn worktree_state(entry: &WorktreeEntry) -> String {
    let mut flags = Vec::new();
    if entry.bare {
        flags.push("bare");
    }
    if entry.detached {
        flags.push("detached");
    }
    if entry.locked {
        flags.push("locked");
    }
    if entry.prunable {
        flags.push("prunable");
    }
    if flags.is_empty() {
        "-".to_owned()
    } else {
        flags.join(",")
    }
}

/// One catalog row: the minted id, the escaped name, and the launch spelled
/// as the exec plus its verbatim arguments on one escaped cell.
fn launch_profile_cells(entry: &LaunchProfileEntry) -> Vec<String> {
    let mut launch = entry.launch.executable().to_owned();
    for argument in entry.launch.arguments() {
        launch.push(' ');
        launch.push_str(argument);
    }
    vec![
        entry.profile_id.as_str().to_owned(),
        table_label(entry.name.as_str()),
        escape(&launch),
    ]
}

fn worktree_cells(entry: &WorktreeEntry) -> Vec<String> {
    vec![
        worktree_path(&entry.path),
        entry.head.clone().unwrap_or_else(|| "-".to_owned()),
        entry
            .branch
            .as_ref()
            .map(worktree_text)
            .unwrap_or_else(|| "-".to_owned()),
        worktree_state(entry),
    ]
}

pub(crate) fn render(
    out: &mut Bounded,
    projection: &Projection,
    command: &QueryCommand,
    locale: Locale,
) -> Result<(), TooLarge> {
    let text = CliText::new(locale).cli_labels();
    match projection {
        Projection::WorkbenchQuery(doc) => doc.render(out, command, locale),
        Projection::Status(doc) => status(out, doc, text, locale),
        Projection::ProjectList(rows) => table(out, &text.project_headers, rows, |row| {
            vec![
                row.handle.clone(),
                table_label(&row.label),
                row.directory_count.to_string(),
                row.workspace_count.to_string(),
            ]
        }),
        Projection::ProjectGet(doc) => {
            field(out, text.project, &quoted(&doc.row.label))?;
            field(out, text.id, &doc.row.project_id)?;
            out.write(format_args!("{}\n", text.directories))?;
            table(
                out,
                &text.directory_headers,
                &doc.directories,
                |directory| vec![directory.directory_id.clone(), quoted(&directory.path)],
            )?;
            out.write(format_args!("{}\n", text.workspaces))?;
            table(
                out,
                &text.workspace_ref_headers,
                &doc.workspaces,
                |workspace| {
                    vec![
                        workspace.workspace_id.clone(),
                        table_label(&workspace.label),
                    ]
                },
            )
        }
        Projection::WorkspaceList(rows) => workspace_list(out, rows, text, locale),
        Projection::WorkspaceGet(doc) => {
            use crate::cli_text::DetailLabel;
            let row = &doc.row;
            out.push(&CliText::new(locale).cli_workspace_summary(
                &quoted(&row.label),
                row.number,
                row.tab_count,
                row.panel_count,
            ))?;
            let project = match (&row.project_id, &row.project_label) {
                (Some(id), Some(label)) => format!("{} ({id})", quoted(label)),
                (Some(id), None) => id.clone(),
                (None, _) => CliText::new(locale).cli_ungrouped().to_owned(),
            };
            aligned(
                out,
                &[
                    (
                        CliText::new(locale).cli_detail_label(DetailLabel::Id),
                        row.workspace_id.clone(),
                    ),
                    (
                        CliText::new(locale).cli_detail_label(DetailLabel::Project),
                        project,
                    ),
                    (
                        CliText::new(locale).cli_detail_label(DetailLabel::Directory),
                        doc.primary_directory_path
                            .as_deref()
                            .map_or_else(|| "-".to_owned(), unquoted),
                    ),
                ],
            )?;
            out.write(format_args!(
                "{}\n",
                CliText::new(locale).cli_detail_label(DetailLabel::Tabs)
            ))?;
            table(out, &text.tab_ref_headers, &doc.tabs, |tab| {
                vec![tab.tab_id.clone(), table_label(&tab.label)]
            })
        }
        Projection::TabList(rows) => tab_list(out, rows, text),
        Projection::TabGet(doc) => {
            field(out, text.tab, &quoted(&doc.row.label))?;
            field(out, text.number, &doc.row.number.to_string())?;
            field(out, text.panels_word, &doc.row.panel_count.to_string())?;
            field(out, text.id, &doc.row.tab_id)?;
            field(out, text.pinned, &doc.row.pinned.to_string())?;
            field(out, text.group, doc.row.group_id.as_deref().unwrap_or("-"))?;
            // The split tree and the internal context stay in JSON.
            field(out, text.workspace, &workspace_text(&doc.row.context))
        }
        Projection::PanelList(rows) => table(out, &text.panel_headers, rows, |row| {
            vec![
                row.panel_id.clone(),
                table_label(panel_label(row, locale)),
                row.workspace_id.clone(),
                row.tab_id.clone(),
                terminal_cell(
                    row.primary_terminal_id.as_ref(),
                    row.primary_unavailable_directory.as_ref(),
                    text,
                ),
            ]
        }),
        Projection::PanelGet(doc) => panel_doc(out, doc, locale),
        Projection::PanelProcessInfo(doc) => {
            panel_process(out, doc, Some(doc.server.identity), locale)
        }
        Projection::TerminalList(doc) => terminal_table(out, text, doc, locale),
        Projection::TerminalOutput(doc) => doc.render(out, command, locale),
        #[cfg(test)]
        Projection::TerminalRead(doc) => {
            match &doc.lines {
                Some(lines) => {
                    for line in lines {
                        out.push(&unquoted(&line.text))?;
                        out.push("\n")?;
                    }
                }
                None => {
                    for row in &doc.rows {
                        out.push(&unquoted(&row.text))?;
                        out.push("\n")?;
                    }
                }
            }
            if let Some(tail) = &doc.tail
                && tail.omitted > 0
            {
                out.push(
                    &CliText::new(locale).cli_read_tail_omitted(tail.omitted, doc.lines.is_some()),
                )?;
            }
            if doc.omitted_rows > 0 {
                out.push(&CliText::new(locale).cli_read_truncated(doc.omitted_rows))?;
            }
            Ok(())
        }
        // `terminal read --source recent` prints the retained rows the same way:
        // escaped text, one line per emitted row (or joined logical line
        // under `--source recent-unwrapped`), then the localized markers.
        #[cfg(test)]
        Projection::TerminalHistory(doc) => {
            match &doc.lines {
                Some(lines) => {
                    for line in lines {
                        out.push(&unquoted(&line.text))?;
                        out.push("\n")?;
                    }
                }
                None => {
                    for row in &doc.rows {
                        out.push(&unquoted(&row.text))?;
                        out.push("\n")?;
                    }
                }
            }
            if let Some(tail) = &doc.tail
                && tail.omitted > 0
            {
                out.push(
                    &CliText::new(locale).cli_read_tail_omitted(tail.omitted, doc.lines.is_some()),
                )?;
            }
            if doc.omitted_rows > 0 {
                out.push(
                    &CliText::new(locale).cli_read_truncated(
                        usize::try_from(doc.omitted_rows).unwrap_or(usize::MAX),
                    ),
                )?;
            }
            Ok(())
        }
        // `terminal wait-output` prints the matching logical line's excerpt:
        // the bounded slice that always contains the complete pattern,
        // escaped like every other user-controlled value.
        Projection::TerminalWaitOutput(doc) => {
            out.push(&unquoted(&doc.matched.excerpt))?;
            out.push("\n")?;
            Ok(())
        }
        Projection::TerminalGet(doc) => {
            use crate::cli_text::DetailLabel;
            let row = &doc.terminal;
            out.push(&CliText::new(locale).cli_terminal_summary(&row.panel_id))?;
            let launch = super::results::launch_fact_json(&doc.launch);
            let state =
                CliText::new(locale).cli_launch_state(launch["state"].as_str().unwrap_or_default());
            let launch = match (
                launch["geometry"]["columns"].as_u64(),
                launch["geometry"]["rows"].as_u64(),
            ) {
                (Some(columns), Some(rows)) => format!("{state} ({columns}x{rows})"),
                _ => state.to_owned(),
            };
            let mut rows = vec![
                (
                    CliText::new(locale).cli_detail_label(DetailLabel::Id),
                    row.terminal_id.clone(),
                ),
                (
                    CliText::new(locale).cli_detail_label(DetailLabel::Panel),
                    row.panel_id.clone(),
                ),
                (
                    CliText::new(locale).cli_detail_label(DetailLabel::Tab),
                    row.tab_id.clone(),
                ),
                (
                    CliText::new(locale).cli_detail_label(DetailLabel::Launch),
                    launch,
                ),
            ];
            if let Some(selection) = &doc.launch_selection {
                rows.push((text.launch_program, unquoted(selection.executable())));
                rows.push((
                    text.launch_arguments,
                    serde_json::json!(selection.arguments()).to_string(),
                ));
            }
            // A profile-launched terminal names the profile it came from.
            if let Some(provenance) = &doc.launch_profile {
                rows.push((text.launch_profile, provenance.profile_id().to_owned()));
            }
            aligned(out, &rows)
        }
        // `worktree list` prints the resolved identity block, then one row
        // per observed Git worktree: the escaped path (or its hex byte
        // form), the verbatim HEAD (an all-zero value stays exactly as Git
        // reported it), the verbatim branch ref, and the flag column.
        Projection::WorktreeList(doc) => {
            field(out, text.directory_id, &doc.directory_id)?;
            field(out, text.path, &crate::native_path::display(&doc.path))?;
            table(out, &text.worktree_headers, &doc.entries, worktree_cells)
        }
        // `launch-profile list` prints one row per entry, or how to create
        // the first one; the catalog revision stays in JSON. `get` renders the resolved entry as the same
        // name/value members the machine document carries.
        Projection::LaunchProfileCatalog(doc) => match &doc.selection {
            LaunchProfileCatalogSelection::List(entries) if entries.is_empty() => {
                out.push(CliText::new(locale).cli_launch_profile_empty())
            }
            LaunchProfileCatalogSelection::List(entries) => table(
                out,
                &text.launch_profile_headers,
                entries,
                launch_profile_cells,
            ),
            LaunchProfileCatalogSelection::Profile(entry) => {
                name_value_block(out, &super::results::launch_profile_entry_json(entry))
            }
        },
        // `api snapshot` answers a machine document in every format; the text
        // projection is unreachable by contract, not a second surface.
        Projection::ApiSnapshot(_) => {
            unreachable!("api snapshot success always takes the document arm")
        }
        // Agent text renders only ever see the success outcome — refusals
        // leave the query layer as failures before projection.
        Projection::AgentList(outcome) => agent_list(out, outcome, text, locale),
        Projection::UnifiedAgentList(doc) | Projection::UnifiedAgentInspection(doc) => {
            doc.render(out, command, locale)
        }
        Projection::AgentGet { outcome, .. } => agent_get(out, outcome, text, locale),
        Projection::AgentTerminalInspection {
            terminal,
            semantic,
            client_view,
            ..
        } => {
            super::terminal_observation::render(out, terminal, locale)?;
            reported_agent(
                out,
                &serde_json::json!({"view":semantic.observation.view}),
                locale,
            )?;
            if let Some(client) = client_view {
                out.push(&CliText::new(locale).cli_terminal_agent_client_view(
                    client.client_id.as_str(),
                    client.status,
                    client.seen,
                ))?;
            }
            Ok(())
        }
        Projection::AgentInspection(doc) => {
            agent_get(
                out,
                &AgentGetOutcome::Found {
                    revision: doc.revision,
                    session: doc.session.clone(),
                },
                text,
                locale,
            )?;
            out.push(&CliText::new(locale).cli_agent_management(&doc.management.management))?;
            if let Some(client) = &doc.client {
                out.push(&CliText::new(locale).cli_agent_client_view(client))?;
            }
            if let Some(terminal) = &doc.terminal {
                super::terminal_observation::render(out, terminal, locale)?;
                reported_agent(out, &terminal["reportedAgent"], locale)?;
            }
            match &doc.runtime {
                super::results::AgentRuntimeDoc::Unavailable(reason) => {
                    out.push(&CliText::new(locale).cli_agent_runtime(None, Some(reason)))
                }
                super::results::AgentRuntimeDoc::Observed {
                    processes,
                    prompt_ready,
                    ..
                } => {
                    out.push(&CliText::new(locale).cli_agent_runtime(Some(*prompt_ready), None))?;
                    panel_process(out, processes, None, locale)
                }
            }
        }
        Projection::AgentWait(doc) => agent_wait(out, doc, locale),
        Projection::AgentTerminalWait(doc) => {
            let text = CliText::new(locale);
            out.push(&match &doc.shown {
                Some(shown) => text.cli_agents_waited(std::slice::from_ref(&shown.agent)),
                None => text.cli_agent_terminal_wait_matched(
                    &doc.conditions
                        .iter()
                        .map(|c| c.as_str())
                        .collect::<Vec<_>>()
                        .join(", "),
                ),
            })
        }
    }
}

/// `agent wait`: the single matched line — session identity, the matched
/// conditions in requested order, the satisfied revision, and the honest
/// elapsed milliseconds. The session detail itself stays in the machine
/// document; the text surface is the wait's own verdict.
fn agent_wait(out: &mut Bounded, doc: &AgentWaitDoc, locale: Locale) -> Result<(), TooLarge> {
    let revision = doc
        .history
        .as_ref()
        .and_then(|history| history.matched_change.as_ref())
        .map_or(doc.revision, |change| change.revision);
    let conditions = doc
        .matched
        .iter()
        .map(|condition| condition.as_str())
        .collect::<Vec<_>>()
        .join(",");
    out.push(&CliText::new(locale).cli_agent_wait_matched(
        doc.session.snapshot.session_id.as_str(),
        &conditions,
        revision.value(),
        doc.elapsed_ms,
    ))?;
    if let Some(client) = doc
        .history
        .as_ref()
        .and_then(|history| history.client.as_ref())
    {
        out.push(&CliText::new(locale).cli_agent_client_view(client))?;
    }
    Ok(())
}

/// `agent list`: the SESSION/AGENT/STATE table, an empty notice instead of an
/// empty table, and a pagination hint whenever the page is not the last one.
/// Observation freshness and the execution location stay in JSON.
fn agent_list(
    out: &mut Bounded,
    outcome: &AgentListOutcome,
    text: &CliLabels,
    locale: Locale,
) -> Result<(), TooLarge> {
    let AgentListOutcome::Listed {
        items, next_cursor, ..
    } = outcome
    else {
        unreachable!("agent list projection holds only the listed outcome")
    };
    if items.is_empty() {
        out.push(CliText::new(locale).cli_agent_empty())?;
    } else {
        table(out, &text.agent_headers, items, |row| {
            vec![
                row.session_id.as_str().to_owned(),
                row.provider_id.as_str().to_owned(),
                CliText::new(locale).cli_agent_status(&row.status),
            ]
        })?;
    }
    if let Some(cursor) = next_cursor {
        out.push(&CliText::new(locale).cli_agent_next_cursor(cursor.as_str()))?;
    }
    Ok(())
}

/// `agent get`: labeled fields for the session's own snapshot plus its
/// derived status — identity, provider, lifecycle, status, the last outcome
/// and the kinds of pending requests. Observation coordinates, capabilities,
/// request identities and presentation attachments stay in JSON.
fn agent_get(
    out: &mut Bounded,
    outcome: &AgentGetOutcome,
    text: &CliLabels,
    locale: Locale,
) -> Result<(), TooLarge> {
    let AgentGetOutcome::Found { session, .. } = outcome else {
        unreachable!("agent get projection holds only the found outcome")
    };
    agent_session_fields(out, session, text, locale)
}

fn agent_session_fields(
    out: &mut Bounded,
    session: &AgentSessionDetail,
    text: &CliLabels,
    locale: Locale,
) -> Result<(), TooLarge> {
    let snapshot = &session.snapshot;
    field(out, text.agent_session, snapshot.session_id.as_str())?;
    field(out, text.agent_provider, snapshot.provider_id.as_str())?;
    field(
        out,
        text.agent_lifecycle,
        CliText::new(locale).cli_agent_lifecycle(snapshot.lifecycle),
    )?;
    field(
        out,
        text.agent_status,
        &CliText::new(locale).cli_agent_status(&session.status),
    )?;
    field(
        out,
        text.agent_last_outcome,
        snapshot
            .last_outcome
            .as_ref()
            .map_or(text.agent_none, |outcome| {
                CliText::new(locale).cli_agent_outcome_kind(outcome.kind)
            }),
    )?;
    let pending = snapshot
        .pending_requests
        .iter()
        .map(|request| CliText::new(locale).cli_agent_attention_kind(request.kind))
        .collect::<Vec<_>>();
    field(
        out,
        text.agent_pending_requests,
        &if pending.is_empty() {
            text.agent_none.to_owned()
        } else {
            pending.join(", ")
        },
    )
}

fn status_field(
    out: &mut Bounded,
    indent: usize,
    label: &str,
    value: &str,
    label_width: usize,
) -> Result<(), TooLarge> {
    let padding = label_width.saturating_sub(display_width(label)) + 2;
    out.write(format_args!(
        "{}{label}{}{value}\n",
        " ".repeat(indent),
        " ".repeat(padding)
    ))
}

fn status(
    out: &mut Bounded,
    doc: &StatusDoc,
    text: &CliLabels,
    locale: Locale,
) -> Result<(), TooLarge> {
    // Each process is one line named by its role, as `status server` prints it.
    let processes = doc
        .server
        .as_ref()
        .map(|server| super::runtime_status::process_lines(server, locale))
        .unwrap_or_default();
    let label_width = [
        text.status_session,
        text.status_session_name,
        text.status_client_version,
        text.projects_word,
        text.workspaces_word,
        text.tabs_word,
        text.panels_word,
        text.bound_terminals_word,
    ]
    .into_iter()
    .chain(doc.terminal_runtime.map(|_| text.status_terminals))
    .chain(
        doc.terminal_machines
            .as_ref()
            .filter(|machines| !machines.is_empty())
            .map(|_| text.status_machine),
    )
    .chain(processes.iter().map(|(label, _)| *label))
    .map(display_width)
    .max()
    .unwrap_or(0);

    status_field(
        out,
        0,
        text.status_session,
        text.status_running,
        label_width,
    )?;
    if let Some(session_name) = &doc.session_name {
        status_field(out, 0, text.status_session_name, session_name, label_width)?;
    }
    // A Server without the terminal-runtime read keeps the lines it had.
    if let Some(state) = doc.terminal_runtime {
        let value = match state {
            TerminalRuntimeState::Serving => text.status_terminals_serving,
            TerminalRuntimeState::Reconnecting => text.status_terminals_reconnecting,
            TerminalRuntimeState::GivenUp => text.status_terminals_given_up,
        };
        status_field(out, 0, text.status_terminals, value, label_width)?;
    }
    // Each machine whose node serves none of the Session's terminals, by its saved label.
    for machine in doc.terminal_machines.iter().flatten() {
        let state = text.machine_state(machine.state);
        let name = machine
            .label
            .as_deref()
            .map_or_else(|| machine.machine.clone(), escape);
        status_field(
            out,
            0,
            text.status_machine,
            &format!("{name} · {state}"),
            label_width,
        )?;
    }
    status_field(
        out,
        0,
        text.status_client_version,
        &doc.client_version,
        label_width,
    )?;
    for (label, value) in &processes {
        status_field(out, 0, label, value, label_width)?;
    }
    out.write(format_args!("  {}\n", text.counts))?;
    status_field(
        out,
        2,
        text.projects_word,
        &doc.projects.to_string(),
        label_width,
    )?;
    status_field(
        out,
        2,
        text.workspaces_word,
        &doc.workspaces.to_string(),
        label_width,
    )?;
    status_field(out, 2, text.tabs_word, &doc.tabs.to_string(), label_width)?;
    status_field(
        out,
        2,
        text.panels_word,
        &doc.panels.to_string(),
        label_width,
    )?;
    status_field(
        out,
        2,
        text.bound_terminals_word,
        &doc.bound_terminals.to_string(),
        label_width,
    )
}

/// The label text names a Panel by. The page of ports and processes has none in the documents, since
/// each Client names it in its own language.
pub(super) fn panel_label(panel: &PanelRow, locale: Locale) -> &str {
    match panel.content {
        ContentRow::Processes { .. } => CliText::new(locale).cli_processes_page_name(),
        ContentRow::Terminal { .. } | ContentRow::File { .. } | ContentRow::Web { .. } => {
            &panel.display_label
        }
    }
}

/// `panel get`: the Panel's name, where it sits and its terminal, then each child
/// terminal a restore held, which has no terminal for `terminal list` to list, with
/// why, or the file or page it holds instead. The split position and the other members stay
/// in JSON; `terminal list --panel` lists every terminal of the Panel.
fn panel_doc(out: &mut Bounded, doc: &PanelDoc, locale: Locale) -> Result<(), TooLarge> {
    let cli = CliText::new(locale);
    let text = cli.cli_labels();
    let mut fields = vec![
        (text.id, doc.row.panel_id.clone()),
        (text.name, quoted(panel_label(&doc.row, locale))),
        (text.workspace, workspace_text(&doc.context)),
        (text.tab, doc.row.tab_id.clone()),
        (
            text.terminal,
            doc.primary_presentation.as_ref().map_or_else(
                || "-".to_owned(),
                |primary| presentation_cell(primary, locale),
            ),
        ),
    ];
    fields.extend(
        doc.child_presentations
            .iter()
            .filter(|child| {
                child.terminal_id.is_none()
                    && (child.unavailable_directory.is_some()
                        || child.ended_before_restart.is_some())
            })
            .map(|child| {
                let cell = presentation_cell(child, locale);
                (
                    text.child_terminal,
                    cli.cli_child_terminal(&quoted(&child.display_label), &cell),
                )
            }),
    );
    // A terminal is shown above; a file or a page gets a line of its own.
    match &doc.row.content {
        ContentRow::Terminal { .. } => {}
        ContentRow::File { label, path, .. } => fields.push((
            text.file,
            path.as_deref().map_or_else(
                || quoted(label),
                |path| cli.cli_child_terminal(&quoted(label), &quoted(path)),
            ),
        )),
        ContentRow::Web { title, url, .. } => fields.push((
            text.page,
            match url.as_deref() {
                None => text.blank_page.to_owned(),
                Some(url) if title.is_empty() => quoted(url),
                Some(url) => cli.cli_child_terminal(&quoted(title), &quoted(url)),
            },
        )),
        ContentRow::Processes { .. } => {
            fields.push((text.page, cli.cli_processes_page_name().to_owned()));
        }
    }
    // The values start where `field` starts them, or past a longer label such as Child terminal.
    let label_width = fields
        .iter()
        .map(|(label, _)| display_width(label))
        .fold(12, usize::max);
    for (label, value) in &fields {
        status_field(out, 0, label, value, label_width)?;
    }
    Ok(())
}

/// Aligned columns with a heading row and no width degradation, for text
/// views assembled outside a bounded sink. The last column is never padded.
pub(crate) fn columns(headers: &[&str], rows: &[Vec<String>]) -> String {
    let mut widths: Vec<usize> = headers.iter().map(|header| display_width(header)).collect();
    for row in rows {
        for (width, cell) in widths.iter_mut().zip(row) {
            *width = (*width).max(display_width(cell));
        }
    }
    let mut text = String::new();
    let heading = headers
        .iter()
        .map(|header| (*header).to_owned())
        .collect::<Vec<_>>();
    for row in std::iter::once(&heading).chain(rows) {
        for (index, cell) in row.iter().enumerate() {
            if index > 0 {
                text.push_str("  ");
            }
            text.push_str(cell);
            if index + 1 < row.len() {
                text.push_str(&" ".repeat(widths[index].saturating_sub(display_width(cell))));
            }
        }
        text.push('\n');
    }
    text
}

/// Checks named after an internal mechanism. Their text row appears only when
/// they fail; the JSON report always carries every check.
const INTERNAL_CHECKS: [&str; 5] = [
    "runtime-base",
    "runtime-directory",
    "cohort",
    "sockets",
    "records",
];

/// The name a check row shows in text: the `cohort` check reads as the installation it verifies.
const fn check_text_name(name: &str) -> &str {
    match name.as_bytes() {
        b"cohort" => "installation",
        _ => name,
    }
}

/// `config check` text: the conclusion, one aligned row per check a person
/// acts on (an internal check only when it failed), any settings warnings,
/// stale record notices, a note when the environment has not been started,
/// the file in use, then where the full detail lives.
pub(crate) fn config_checks(
    out: &mut Bounded,
    checks: &[CheckReport],
    locale: Locale,
) -> Result<(), TooLarge> {
    let count = |status| checks.iter().filter(|check| check.status == status).count();
    out.push(&CliText::new(locale).cli_check_verdict(
        checks.len(),
        count("warning"),
        count("fail"),
    ))?;
    let rows = checks
        .iter()
        .filter(|check| check.status == "fail" || !INTERNAL_CHECKS.contains(&check.name))
        .map(|check| {
            vec![
                check_text_name(check.name).to_owned(),
                CliText::new(locale)
                    .cli_check_status(check.status)
                    .to_owned(),
                check_summary(check),
            ]
        })
        .collect::<Vec<_>>();
    table(
        out,
        &CliText::new(locale).cli_check_headers(),
        &rows,
        Vec::clone,
    )?;
    for check in checks {
        for diagnostic in check
            .details
            .get("diagnostics")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            out.write(format_args!(
                "  {}: {} ({})\n",
                diagnostic["field"].as_str().unwrap_or("?"),
                diagnostic["reason"].as_str().unwrap_or("?"),
                diagnostic["disposition"].as_str().unwrap_or("?"),
            ))?;
        }
        out.push(&settings_files(check, CliText::new(locale)))?;
    }
    for check in checks {
        let details = &check.details;
        if let (Some(path), Some(line), Some(column), Some(reason)) = (
            details.get("path").and_then(Value::as_str),
            details.get("line").and_then(Value::as_u64),
            details.get("column").and_then(Value::as_u64),
            details.get("reason").and_then(Value::as_str),
        ) {
            out.write(format_args!(
                "  {}:{line}:{column}: {}\n",
                crate::native_path::display(path),
                CliText::new(locale).cli_configuration_syntax(reason, line)
            ))?;
        }
    }
    for record in checks
        .iter()
        .filter_map(|check| check.details.get("records").and_then(Value::as_array))
        .flatten()
    {
        let notice = orchbee_local_runtime::VersionedRecord::from_token(
            record["record"].as_str().unwrap_or_default(),
        )
        .map(|kind| orchbee_local_runtime::RecordNotice {
            record: kind,
            problem: if record["problem"] == "not-updated" {
                orchbee_local_runtime::RecordProblem::NotUpdated
            } else {
                orchbee_local_runtime::RecordProblem::Newer
            },
            version: record["version"].as_u64().unwrap_or_default(),
            path: std::path::PathBuf::from(record["path"].as_str().unwrap_or_default()),
        });
        if let Some(notice) = notice {
            out.write(format_args!(
                "  {}\n    {}\n",
                locale.record_notice(&notice),
                crate::native_path::display(record["path"].as_str().unwrap_or_default())
            ))?;
        }
    }
    if checks
        .iter()
        .any(|check| check.details.get("reason").and_then(Value::as_str) == Some("not-started"))
    {
        out.push(CliText::new(locale).cli_check_not_started_note())?;
    }
    if let Some(path) = checks
        .iter()
        .find(|check| check.name == "user-config")
        .and_then(|check| check.details.get("path"))
        .and_then(Value::as_str)
    {
        out.push(&CliText::new(locale).cli_config_file_line(&crate::native_path::display(path)))?;
    }
    out.push(CliText::new(locale).cli_check_json_hint())
}

/// The reported Agent fields of one physical presentation, or nothing when no view was
/// reported.
pub(super) fn reported_agent(
    out: &mut Bounded,
    report: &Value,
    locale: Locale,
) -> Result<(), TooLarge> {
    let view = &report["view"];
    if view.is_null() {
        return Ok(());
    }
    let labels = CliText::new(locale).cli_reported_agent_fields();
    for (label, value) in labels.iter().zip([
        &view["agent"],
        &view["state"],
        &view["authoritySource"],
        &view["message"],
    ]) {
        out.write(format_args!(
            "{label}: {}\n",
            escape(value.as_str().unwrap_or("-"))
        ))?;
    }
    Ok(())
}

/// Which settings file sets what, for a `user-config` check that read more than one: the row names
/// only the one that sets the computer.
fn settings_files(check: &CheckReport, text: CliText) -> String {
    let path = |key| check.details.get(key).and_then(Value::as_str);
    let mut lines = String::new();
    let Some(computer) = path("path") else {
        return lines;
    };
    let not_in_effect = check
        .details
        .get("diagnostics")
        .and_then(Value::as_array)
        .is_some_and(|found| {
            found
                .iter()
                .any(|item| item["reason"] == orchbee_local_runtime::NOT_IN_EFFECT)
        });
    if not_in_effect {
        lines += &text.cli_settings_not_in_effect(&crate::native_path::display(computer));
    }
    if let Some(session) = path("sessionPath").filter(|session| *session != computer) {
        lines += &text.cli_session_settings_file(&crate::native_path::display(session));
    }
    lines
}

/// The one fact a check row shows: a failure's field and reason, else its
/// path, else its locale and source.
fn check_summary(check: &CheckReport) -> String {
    let text = |key| check.details.get(key).and_then(Value::as_str);
    if let Some(reason) = text("reason") {
        return text("field")
            .map_or_else(|| reason.to_owned(), |field| format!("{field}: {reason}"));
    }
    if let Some(path) = text("path") {
        return crate::native_path::display(path);
    }
    if let Some(records) = check.details.get("records").and_then(Value::as_array) {
        return records
            .iter()
            .filter_map(|record| record["record"].as_str())
            .collect::<Vec<_>>()
            .join(", ");
    }
    // A check made of named entries (`sockets`) fails through one of them.
    let failed = check
        .details
        .iter()
        .filter(|(_, entry)| entry["status"] == "fail")
        .map(|(name, entry)| format!("{name}: {}", entry["reason"].as_str().unwrap_or("?")))
        .collect::<Vec<_>>();
    if !failed.is_empty() {
        return failed.join(", ");
    }
    match (text("locale"), text("source")) {
        (Some(locale), Some(source)) => format!("{locale} ({source})"),
        _ => String::new(),
    }
}

/// A detail value written recursively: strings are quoted and objects nest —
/// the pieces stream into the sink, no joined intermediate per level.
fn detail(out: &mut Bounded, value: &Value) -> Result<(), TooLarge> {
    match value {
        Value::String(text) => out.push(&quoted(text)),
        Value::Object(object) => {
            out.push("{")?;
            for (index, (key, value)) in object.iter().enumerate() {
                if index > 0 {
                    out.push(" ")?;
                }
                out.write(format_args!("{key}="))?;
                detail(out, value)?;
            }
            out.push("}")
        }
        other => out.push(&other.to_string()),
    }
}

/// Confirm input submission using the admitted terminal identity, without
/// exposing transport receipt fields or claiming command completion.
pub(crate) fn send_result(
    out: &mut Bounded,
    result: &Value,
    locale: Locale,
) -> Result<(), TooLarge> {
    let terminal_id = result["terminalId"]
        .as_str()
        .expect("typed send terminal identity");
    out.push(
        &CliText::new(locale).cli_send_success(&crate::invocation::handles::terminal(terminal_id)),
    )
}

/// One `name  value` block over a JSON object's own fields; nested values go
/// through the shared detail writer.
fn name_value_block(out: &mut Bounded, result: &Value) -> Result<(), TooLarge> {
    let Value::Object(map) = result else {
        return Ok(());
    };
    let width = map
        .keys()
        .map(|name| display_width(name))
        .max()
        .unwrap_or(0);
    for (name, value) in map {
        out.push(name)?;
        out.push(&" ".repeat(width.saturating_sub(display_width(name)) + 2))?;
        detail(out, value)?;
        out.push("\n")?;
    }
    Ok(())
}

fn panel_process(
    out: &mut Bounded,
    doc: &super::results::PanelProcessInfoDoc,
    identity: Option<orchbee_agent_observation_protocol::AgentProcessIdentity>,
    locale: Locale,
) -> Result<(), TooLarge> {
    use super::processes::{filetime_utc, program_name, readable_command};
    use crate::cli_text::DetailLabel;
    let processes = super::processes::interpret(&doc.info);
    let foreground = doc.foreground();
    let label = |label| CliText::new(locale).cli_detail_label(label);
    out.push(&CliText::new(locale).cli_process_summary(foreground.selection, foreground.provider))?;
    let mut rows = vec![(
        label(DetailLabel::Terminal),
        doc.terminal.terminal_id.clone(),
    )];
    rows.extend(identity.map(|identity| {
        (
            label(DetailLabel::Identity),
            CliText::new(locale).cli_agent_identity(identity),
        )
    }));
    if let Some(process) = foreground
        .pid
        .and_then(|pid| processes.iter().find(|row| row.facts.pid == pid))
    {
        let facts = process.facts;
        rows.extend([
            (label(DetailLabel::Process), unquoted(&program_name(facts))),
            (label(DetailLabel::Pid), facts.pid.to_string()),
            (
                label(DetailLabel::Started),
                filetime_utc(facts.creation_time),
            ),
            (
                label(DetailLabel::Directory),
                facts
                    .current_directory
                    .as_deref()
                    .map_or_else(|| "-".to_owned(), unquoted),
            ),
            (
                label(DetailLabel::Command),
                readable_command(process)
                    .map_or_else(|| "-".to_owned(), |command| unquoted(&command)),
            ),
        ]);
        if let Some(provider) = process.provider {
            rows.push((label(DetailLabel::Agent), provider.to_owned()));
        }
    }
    aligned(out, &rows)?;
    out.write(format_args!("{}\n", label(DetailLabel::Processes)))?;
    table(
        out,
        &CliText::new(locale).cli_process_headers(),
        &processes,
        |row| {
            let process = row.facts;
            vec![
                process.pid.to_string(),
                process
                    .parent_pid
                    .map_or_else(|| "-".to_owned(), |pid| pid.to_string()),
                unquoted(&program_name(process)),
                row.provider.unwrap_or("-").to_owned(),
                filetime_utc(process.creation_time),
                unquoted(process.current_directory.as_deref().unwrap_or("-")),
            ]
        },
    )
}

#[cfg(test)]
mod terminal_list_tests {
    use super::truncate_terminal_cell;

    #[test]
    fn truncation_never_splits_a_visible_control_escape() {
        assert_eq!(truncate_terminal_cell("1234567\u{001b}x", 15), "1234567…");
        assert_eq!(
            truncate_terminal_cell("1234567\u{001b}x", 16),
            "1234567\\u{001b}x"
        );
    }
}
