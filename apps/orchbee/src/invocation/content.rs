//! `content move` and `content close`: one Panel content's new place, or its close, parsed before any
//! effect. `content focus` is a Client control and parses with the others.

use super::{
    ContentMoveDestination, ContentTabArea, FailureEnvelope, MutationCommand, Options,
    ParseFailure, Request, Resource, Target, UsageContext, UsageReason, check_scope,
    missing_command, missing_required, mutation, panel_direction, target, unexpected_argument,
    unknown_command, usage_with,
};
use orchbee_workbench_protocol::WorkbenchPanelSplitDirection;

pub(super) fn parse(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let path = |verb: &str| {
        UsageContext::Path(if verb == "move" {
            "content move"
        } else {
            "content close"
        })
    };
    match words {
        ["content", "move", value] => content_move(value, options, envelope),
        ["content", "close", value] => {
            let context = path("close");
            check_scope(options, context, envelope)?;
            if !options.confirm {
                return Err(missing_required(context, "'--confirm'", envelope));
            }
            Ok(mutation(
                MutationCommand::ContentClose {
                    target: target((*value).to_owned(), Resource::Content, envelope)?,
                },
                options,
            ))
        }
        ["content", verb @ ("move" | "close")] => {
            Err(missing_required(path(verb), "<content>", envelope))
        }
        ["content", verb @ ("move" | "close"), _, extra, ..] => {
            Err(unexpected_argument(path(verb), extra, envelope))
        }
        ["content", verb, ..] => Err(unknown_command(
            UsageContext::Path("content"),
            verb,
            envelope,
        )),
        _ => Err(missing_command(UsageContext::Path("content"), envelope)),
    }
}

/// `content move <content>` and exactly one of `--into-tab`, `--new-tab` and `--float`. Into a Tab,
/// the content's new Panel opens beside `--target-panel`, else beside the whole Tab, on the
/// `--direction` side, which a target Panel needs and which is otherwise the right.
fn content_move(
    value: &str,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let context = UsageContext::Path("content move");
    check_scope(options, context, envelope)?;
    let conflict = |first, second| {
        usage_with(
            UsageReason::ConflictingOptions {
                context,
                first,
                second,
            },
            envelope,
        )
    };
    let modes: Vec<_> = [
        options.into_tab.is_some().then_some("--into-tab"),
        options.new_tab.then_some("--new-tab"),
        options.float.then_some("--float"),
    ]
    .into_iter()
    .flatten()
    .collect();
    let mode = match modes.as_slice() {
        [mode] => *mode,
        [first, second, ..] => return Err(conflict(first, second)),
        [] => {
            return Err(missing_required(
                context,
                "'--into-tab', '--new-tab', or '--float'",
                envelope,
            ));
        }
    };
    let invalid = [
        (
            "--target-panel",
            options.target_panel.is_some() && mode != "--into-tab",
        ),
        (
            "--direction",
            options.direction.is_some() && mode != "--into-tab",
        ),
        ("--area", options.area.is_some() && mode != "--new-tab"),
        (
            "--workspace",
            options.workspace.is_some() && mode != "--new-tab",
        ),
    ];
    if let Some((flag, _)) = invalid.iter().find(|(_, present)| *present) {
        return Err(conflict(mode, flag));
    }
    if options.area.is_some() && options.workspace.is_some() {
        return Err(conflict("--area", "--workspace"));
    }
    let parse_target = |value: &Option<String>, resource| {
        value
            .as_ref()
            .map(|value| target(value.clone(), resource, envelope))
            .transpose()
    };
    let destination = match (
        mode,
        parse_target(&options.into_tab, Resource::Tab)?,
        parse_target(&options.area, Resource::Area)?,
        parse_target(&options.workspace, Resource::Workspace)?,
    ) {
        ("--into-tab", Some(tab), ..) => {
            let panel = parse_target(&options.target_panel, Resource::Panel)?;
            let direction = if panel.is_some() || options.direction.is_some() {
                panel_direction(options, context, envelope)?
            } else {
                WorkbenchPanelSplitDirection::Right
            };
            ContentMoveDestination::Tab {
                tab,
                panel,
                direction,
            }
        }
        ("--new-tab", _, area, workspace) => {
            ContentMoveDestination::NewTab(new_tab_area(area, workspace))
        }
        _ => ContentMoveDestination::Float,
    };
    Ok(mutation(
        MutationCommand::ContentMove {
            target: target(value.to_owned(), Resource::Content, envelope)?,
            destination,
        },
        options,
    ))
}

fn new_tab_area(area: Option<Target>, workspace: Option<Target>) -> ContentTabArea {
    match (area, workspace) {
        (Some(area), _) => ContentTabArea::Area(area),
        (None, Some(workspace)) => ContentTabArea::Workspace(workspace),
        (None, None) => ContentTabArea::Own,
    }
}
