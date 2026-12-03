//! The only Tab's `[+ Child terminal]` and `[v]` follow the strip's creation controls.

use super::{
    Frame, HitLayer, HitMapBuilder, InteractionSpec, InteractionTarget, Locale, PrimaryContract,
    Rect, Theme,
    controls::{
        self, ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState,
        FocusState, InteractionState, NavigationState, OperationState, PointerPresentation,
        action_rect, render_action,
    },
    tabs,
};
use crate::action_menu::{MenuAction, MenuUnavailable};
use crate::terminal_text::display_width;
use crate::tui_hit_map::{DrawnPresentationTarget, PanelMenuKind, TooltipContent};

/// The cells the only Tab keeps beside the controls, so its name still reads.
const TAB_ROOM: u16 = 12;

/// The focused Panel of the only Tab, which the controls start child terminals in.
pub(super) struct SoleTabChild {
    pub(super) target: DrawnPresentationTarget,
    /// Sixteen child terminals: both controls stay, dimmed, and say why.
    pub(super) full: bool,
    /// Whether the creation menu offers more than `[+ Child terminal]`'s own click.
    pub(super) menu: bool,
}

impl SoleTabChild {
    /// The cells the controls take after the creation controls, the gap before them included.
    pub(super) fn width(&self, locale: Locale, theme: &Theme) -> u16 {
        let chrome = if theme.filled_actions() { 2 } else { 4 };
        u16::try_from(display_width(locale.add_child_terminal()))
            .unwrap_or(u16::MAX)
            .saturating_add(chrome + 1)
            .saturating_add(if self.menu { 3 } else { 0 })
    }

    /// The controls give way first: a strip that could not keep the Tab readable beside them
    /// shows none.
    pub(super) fn fits(&self, strip: u16, controls: u16, locale: Locale, theme: &Theme) -> bool {
        controls > 0 && strip >= controls + self.width(locale, theme) + TAB_ROOM
    }

    /// Paints both controls from the start of `area`, which ends at the strip's end.
    pub(super) fn paint(
        self,
        frame: &mut Frame<'_>,
        area: Rect,
        locale: Locale,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        let enabled = !self.full;
        let full = || TooltipContent::Action {
            label: locale
                .menu_unavailable(MenuUnavailable::PanelFull)
                .unwrap_or_default()
                .to_owned(),
            key: None,
        };
        let label = locale.add_child_terminal();
        let state = InteractionState::new(
            FocusState::Unfocused,
            PointerPresentation::Rest,
            NavigationState::None,
            CurrentState::NotCurrent,
            CheckedState::Unchecked,
            if enabled {
                Availability::Enabled
            } else {
                Availability::Disabled
            },
            OperationState::Idle,
        );
        let spec = ActionSpec::new(label, ActionKind::Auxiliary, ControlSurface::Strip, state);
        let Some(rect) = action_rect(frame.area(), area, spec, theme) else {
            return;
        };
        let interaction = InteractionTarget::ChildCreate(self.target.clone());
        let gesture = if enabled {
            InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
        } else {
            InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
        };
        let pointer = tabs::pointer_presentation(hits.projected_pointer(
            HitLayer::Foreground,
            rect,
            rect,
            &interaction,
            gesture,
        ));
        let spec = ActionSpec::new(
            label,
            ActionKind::Auxiliary,
            ControlSurface::Strip,
            state.with_pointer(pointer),
        );
        let Some(painted) = render_action(frame, area, spec, theme) else {
            return;
        };
        let tooltip = if enabled {
            TooltipContent::Action {
                label: MenuAction::ChildTerminalCreation.title(locale).to_owned(),
                key: None,
            }
        } else {
            full()
        };
        hits.record_interaction_tooltip(HitLayer::Foreground, rect, &interaction, tooltip);
        hits.record_interaction(HitLayer::Foreground, rect, painted, interaction, gesture);
        if !self.menu {
            return;
        }
        // The pointer owner opens the creation menu on press, as the strip's `[v]` does.
        let tooltip = if enabled {
            TooltipContent::Action {
                label: locale.new_child_terminal_menu_label().to_owned(),
                key: None,
            }
        } else {
            full()
        };
        super::render_tab_create_control(
            frame,
            hits,
            Rect::new(rect.right(), area.y, 3, 1),
            InteractionTarget::PanelMenu(self.target, PanelMenuKind::CreateChild),
            PrimaryContract::Specialized,
            controls::IconActionGlyph::Down,
            tooltip,
            enabled,
            theme,
        );
    }
}
