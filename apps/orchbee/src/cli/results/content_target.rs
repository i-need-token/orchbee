//! The Panel content and the Area a command names by `@content:` or `@area:` handle or by ID. A
//! terminal content goes by its main terminal's Presentation and a file or page by its own
//! identity; an Area of Tabs goes by its Terminal Context and the File Bar by its own identity. A
//! Server allocates all of them from one counter, so they never meet.

use orchbee_workbench_protocol::{FloatingArea, Panel, Snapshot, Tab, TerminalContext, Workspace};
use serde_json::{Map, json};

use super::{Failure, FailureKind, resolve_or_fail};
use crate::invocation::{Resource, Target};

/// A Panel content `snapshot` holds, where it sits.
pub(crate) struct LocatedContent<'a> {
    pub(crate) context: &'a TerminalContext,
    pub(crate) tab: &'a Tab,
    pub(crate) panel: &'a Panel,
}

/// The content `target` names. A label is parser-impossible for a content operand and stays a
/// defensive internal failure.
///
/// # Errors
/// `not-found` when no Panel holds that content.
pub(crate) fn locate_content<'a>(
    snapshot: &'a Snapshot,
    target: &Target,
) -> Result<LocatedContent<'a>, Failure> {
    if let Target::Label(_) = target {
        return Err(Failure::new(FailureKind::InternalFailure));
    }
    resolve_or_fail(
        snapshot.terminal_contexts.iter().flat_map(|context| {
            context.tabs.iter().flat_map(move |tab| {
                tab.root.panels().into_iter().map(move |panel| {
                    (
                        panel.content.identity(),
                        "",
                        LocatedContent {
                            context,
                            tab,
                            panel,
                        },
                    )
                })
            })
        }),
        target,
        Resource::Content,
    )
}

/// The Area of Tabs `target` names, with the Workspace that holds it.
///
/// # Errors
/// `not-found` when no Workspace holds that Area, and `rejected` with `area-unavailable` when it
/// names a File Bar, which holds no Tabs.
pub(crate) fn locate_tab_area<'a>(
    snapshot: &'a Snapshot,
    target: &Target,
) -> Result<(&'a Workspace, &'a TerminalContext), Failure> {
    if let Target::Label(_) = target {
        return Err(Failure::new(FailureKind::InternalFailure));
    }
    let areas = snapshot.navigation.workspaces.iter().flat_map(|workspace| {
        let tabs = workspace
            .terminal_contexts()
            .into_iter()
            .filter_map(move |id| {
                snapshot
                    .terminal_contexts
                    .iter()
                    .find(|context| &context.terminal_context_id == id)
                    .map(|context| (id.as_str(), "", Some((workspace, context))))
            });
        let file_bar = workspace
            .layout
            .as_ref()
            .and_then(|layout| {
                layout.docked_file_bar().or_else(|| {
                    layout.floating.iter().find_map(|area| match area {
                        FloatingArea::FileBar { area_id, .. } => Some(area_id),
                        FloatingArea::Tabs { .. } => None,
                    })
                })
            })
            .map(|area_id| (area_id.as_str(), "", None));
        tabs.chain(file_bar)
    });
    resolve_or_fail(areas, target, Resource::Area)?.ok_or_else(|| {
        Failure::new(FailureKind::Rejected).details(Map::from_iter([
            ("stage".to_owned(), json!("command")),
            ("reason".to_owned(), json!("area-unavailable")),
            ("revision".to_owned(), json!(snapshot.revision)),
        ]))
    })
}
