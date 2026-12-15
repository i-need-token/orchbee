//! The terminal a Panel stands for wherever a command names a Panel to reach a terminal: a
//! `--panel` option, a `@panel:` handle or bare Panel ID, or a Panel command that acts on its main
//! terminal. A Panel stands for its one terminal content, whatever else it stacks. One with several
//! terminals is ambiguous and lists each one's main terminal, and one with none fails on its own, so
//! the CLI never picks a terminal; a child terminal is always named by its own ID.

use orchbee_workbench_protocol::{Panel, Snapshot, Tab, TerminalContent, TerminalContext};
use serde_json::{Map, json};

use super::{Failure, FailureKind, panel_entries, resolve_or_fail, target_details};
use crate::cli_outcome::PANEL_WITHOUT_TERMINAL;
use crate::invocation::{Resource, Target};

/// The most candidates an ambiguity failure lists; its `totalCount` keeps the true number.
const LISTED_CANDIDATES: usize = 8;

/// A Panel `snapshot` holds, where it sits.
pub(crate) struct LocatedPanel<'a> {
    pub(crate) context: &'a TerminalContext,
    pub(crate) tab: &'a Tab,
    pub(crate) panel: &'a Panel,
}

/// A Panel with the one terminal it stands for.
pub(crate) struct PanelTerminal<'a> {
    pub(crate) located: LocatedPanel<'a>,
    pub(crate) terminal: &'a TerminalContent,
}

/// The Panel `target` names. A label is parser-impossible for a Panel operand and stays a
/// defensive internal failure.
///
/// # Errors
/// `not-found` or `ambiguous` as every Panel operand resolves.
pub(crate) fn locate<'a>(
    snapshot: &'a Snapshot,
    target: &Target,
) -> Result<LocatedPanel<'a>, Failure> {
    if let Target::Label(_) = target {
        return Err(Failure::new(FailureKind::InternalFailure));
    }
    let (panel_id, context, tab) = resolve_or_fail(
        panel_entries(snapshot)
            .into_iter()
            .map(|(id, context, tab)| (id.as_str(), "", (id, context, tab))),
        target,
        Resource::Panel,
    )?;
    let panel = tab
        .root
        .panel(panel_id)
        .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
    Ok(LocatedPanel {
        context,
        tab,
        panel,
    })
}

/// The Panel `target` names with the terminal it stands for.
///
/// # Errors
/// The Panel's own resolution failures, then [`sole`]'s.
pub(crate) fn panel_terminal<'a>(
    snapshot: &'a Snapshot,
    target: &Target,
) -> Result<PanelTerminal<'a>, Failure> {
    let located = locate(snapshot, target)?;
    let terminal = sole(located.panel, target)?;
    Ok(PanelTerminal { located, terminal })
}

/// Refuses `panel`, which `target` names, while it holds no terminal content: none of its
/// terminals can be read.
///
/// # Errors
/// `not-found` with the reason [`PANEL_WITHOUT_TERMINAL`].
pub(crate) fn holds_terminal(panel: &Panel, target: &str) -> Result<(), Failure> {
    match panel.terminals().next() {
        Some(_) => Ok(()),
        None => Err(without_terminal(target)),
    }
}

/// `not-found` with the reason [`PANEL_WITHOUT_TERMINAL`] for the Panel `target` names.
fn without_terminal(target: &str) -> Failure {
    let mut details = target_details(Resource::Terminal, target);
    details.insert("reason".to_owned(), json!(PANEL_WITHOUT_TERMINAL));
    Failure::new(FailureKind::NotFound).details(details)
}

/// The one terminal content `panel`, which `target` named, holds.
///
/// # Errors
/// `ambiguous` over the main terminals of a Panel with several terminals, listing the ones a
/// handle can name, those bound to a terminal; `not-found` with the reason
/// [`PANEL_WITHOUT_TERMINAL`] for a Panel with none.
pub(crate) fn sole<'a>(panel: &'a Panel, target: &Target) -> Result<&'a TerminalContent, Failure> {
    let mut terminals = panel.terminals();
    let Some(first) = terminals.next() else {
        return Err(without_terminal(target.text()));
    };
    if terminals.next().is_none() {
        return Ok(first);
    }
    let total = panel.terminals().count();
    let named: Vec<(&str, &str)> = panel
        .terminals()
        .filter_map(|terminal| {
            let main = &terminal.primary_presentation;
            main.binding
                .as_ref()
                .map(|binding| (binding.terminal_id.as_str(), main.display_label()))
        })
        .take(LISTED_CANDIDATES)
        .collect();
    let mut failure = Failure::new(FailureKind::Ambiguous).details(Map::from_iter([
        ("resource".to_owned(), json!(Resource::Terminal.as_str())),
        ("target".to_owned(), json!(target.text())),
        (
            "candidates".to_owned(),
            json!(named.iter().map(|(id, _)| *id).collect::<Vec<_>>()),
        ),
        ("totalCount".to_owned(), json!(total)),
    ]));
    failure.candidate_display(
        named
            .iter()
            .map(|(id, label)| {
                let handle = crate::invocation::handles::terminal(id);
                if label.is_empty() {
                    handle
                } else {
                    format!("{handle} ({})", crate::cli_text::escape::quoted(label))
                }
            })
            .collect(),
    );
    Err(failure)
}
