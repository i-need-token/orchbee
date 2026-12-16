//! The terminal a Panel stands for wherever a command names a Panel to reach a terminal: a
//! `--panel` option, a `@panel:` handle or bare Panel ID, or a Panel command that acts on its main
//! terminal. A Panel holding a terminal stands for it, and one holding a file fails on its own; a
//! child terminal is always named by its own ID.

use orchbee_workbench_protocol::{Panel, Snapshot, Tab, TerminalContent, TerminalContext};
use serde_json::json;

use super::{Failure, FailureKind, panel_entries, resolve_or_fail, target_details};
use crate::cli_outcome::PANEL_WITHOUT_TERMINAL;
use crate::invocation::{Resource, Target};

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

/// Refuses `panel`, which `target` names, while it holds no terminal: none of its terminals can
/// be read.
///
/// # Errors
/// `not-found` with the reason [`PANEL_WITHOUT_TERMINAL`].
pub(crate) fn holds_terminal(panel: &Panel, target: &str) -> Result<(), Failure> {
    match panel.sole_terminal() {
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

/// The terminal `panel`, which `target` named, holds.
///
/// # Errors
/// `not-found` with the reason [`PANEL_WITHOUT_TERMINAL`] for a Panel holding a file.
pub(crate) fn sole<'a>(panel: &'a Panel, target: &Target) -> Result<&'a TerminalContent, Failure> {
    panel
        .sole_terminal()
        .ok_or_else(|| without_terminal(target.text()))
}
