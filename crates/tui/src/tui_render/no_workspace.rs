//! The content area while no Workspace is open: the two ways to start, each by its name alone.

use super::controls::{
    ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState, FocusState,
    InteractionState, NavigationState, OperationState, PointerPresentation, action_rect,
    render_action,
};
use super::{ClientView, Frame, HitLayer, HitMapBuilder, Locale, Rect, Theme, tooltip};
use crate::action_menu::MenuAction;
use crate::client_view::ClientAction;
use crate::tui_capabilities::Capability;
use crate::tui_hit_map::{
    GlobalChromeAction, InteractionSpec, InteractionTarget, PrimaryContract, ProjectedPointer,
};

fn spec<'a>(label: &'a str, key: Option<&'a str>, pointer: PointerPresentation) -> ActionSpec<'a> {
    let state = InteractionState::new(
        FocusState::Unfocused,
        pointer,
        NavigationState::None,
        CurrentState::NotCurrent,
        CheckedState::Unchecked,
        Availability::Enabled,
        OperationState::Idle,
    );
    let spec = ActionSpec::new(label, ActionKind::Secondary, ControlSurface::Canvas, state);
    key.map_or(spec, |key| spec.with_shortcut(key))
}

/// Paints the ways to start that this host has into the first rows of `area`, where a terminal's text
/// would begin: one under the other, with a blank row between them where the rows allow it.
pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    view: &ClientView,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    if !view.capabilities().supports(Capability::DirectoryInput) {
        return;
    }
    let key = tooltip::action_key(view, ClientAction::RequestQuickWorkspace, theme);
    let ways = [
        (
            MenuAction::QuickWorkspace,
            GlobalChromeAction::NewWorkspace,
            key.as_deref(),
        ),
        (MenuAction::NewProject, GlobalChromeAction::NewProject, None),
    ];
    let step = if area.height > 2 { 2 } else { 1 };
    for (row, (action, target, key)) in (area.y..area.bottom()).step_by(step).zip(ways) {
        let place = Rect::new(area.x, row, area.width, 1);
        let label = action.title(locale);
        let extent = |key| {
            let rest = spec(label, key, PointerPresentation::Rest);
            action_rect(frame.area(), place, rest, theme)
        };
        // The key gives way where the row has no room for it.
        let key = key.filter(|key| extent(Some(key)).is_some());
        let Some(rect) = extent(key) else {
            continue;
        };
        let target = InteractionTarget::GlobalChrome(target);
        let interaction = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
        let layer = HitLayer::Foreground;
        let pointer = match hits.projected_pointer(layer, rect, rect, &target, interaction) {
            ProjectedPointer::Rest => PointerPresentation::Rest,
            ProjectedPointer::Hovered => PointerPresentation::Hovered,
            ProjectedPointer::Pressed => PointerPresentation::Pressed,
        };
        if render_action(frame, place, spec(label, key, pointer), theme) == Some(rect) {
            hits.record_interaction(layer, rect, rect, target, interaction);
        }
    }
}
