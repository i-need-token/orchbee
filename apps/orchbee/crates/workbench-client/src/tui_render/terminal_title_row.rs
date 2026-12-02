//! A sole Tab gives its strip to the shown terminal and the two creation menus.

use super::{
    Frame, HitLayer, HitMapBuilder, HitTarget, InteractionSpec, InteractionTarget, Locale,
    PrimaryContract, Rect, Role, Theme,
    controls::{
        ActionKind, ActionSpec, Availability, CheckedState, ControlSurface, CurrentState,
        FocusState, InteractionState, NavigationState, OperationState, PointerPresentation,
        action_rect, render_action,
    },
    sidebar_text, tabs,
};
use crate::action_menu::{MenuAction, MenuUnavailable};
use crate::terminal_text::{display_width, line_display_width, sanitize_terminal_text};
use crate::tui_hit_map::{PanelMenuKind, TooltipContent};
use ratatui::text::{Line, Span};

pub(super) struct Title<'a> {
    pub(super) name: std::borrow::Cow<'a, str>,
    pub(super) state: Option<orchbee_workbench_protocol::MetadataState>,
    pub(super) provider: Option<&'a str>,
    pub(super) tab: &'a orchbee_workbench_protocol::WorkbenchTabId,
    pub(super) tab_create: Option<crate::action_menu::DrawnTabCreate>,
    pub(super) child_target: Option<crate::tui_hit_map::DrawnPresentationTarget>,
    pub(super) full: bool,
    pub(super) working_frame: usize,
}

pub(super) fn paint(
    frame: &mut Frame<'_>,
    strip: Rect,
    title: Title<'_>,
    locale: Locale,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) {
    let Title {
        name,
        state,
        provider,
        tab,
        tab_create,
        child_target,
        full,
        working_frame,
    } = title;
    frame
        .buffer_mut()
        .set_style(strip, theme.style(Role::SurfaceStrip));
    let (glyph, glyph_style) = state.map_or(
        (theme.glyphs.terminal_mark, theme.style(Role::TextSecondary)),
        |state| {
            (
                sidebar_text::state_glyph(state, theme, working_frame),
                theme.agent_style(state, working_frame),
            )
        },
    );
    let mut parts = vec![
        Span::styled(glyph, glyph_style),
        Span::raw(" "),
        Span::styled(
            sanitize_terminal_text(&name).into_owned(),
            theme.style(Role::TextPrimary),
        ),
    ];
    if let Some(provider) = provider {
        let name = sanitize_terminal_text(crate::agent_provider::product_name(provider));
        parts.push(Span::styled(
            format!("  {name}"),
            theme.style(Role::TextSecondary),
        ));
    }
    let title = Line::from(parts);

    let has_tab_menu = tab_create.is_some();
    let tab_action = tab_create.map(InteractionTarget::TabCreateMenu);
    let child_action =
        child_target.map(|target| InteractionTarget::PanelMenu(target, PanelMenuKind::CreateChild));
    let actions = [
        (
            locale.add_child_terminal(),
            "+",
            child_action,
            !full,
            TooltipContent::Action {
                label: if full {
                    locale
                        .menu_unavailable(MenuUnavailable::PanelFull)
                        .unwrap_or_default()
                } else {
                    MenuAction::ChildTerminalCreation.title(locale)
                }
                .to_owned(),
                key: None,
            },
        ),
        (
            locale.add_tab(),
            locale.add_tab_compact(),
            tab_action,
            true,
            tabs::create_menu_tooltip(locale),
        ),
    ];
    // Keep room for the terminal title and both controls. In narrow strips the controls
    // use their compact labels and keep their full tooltip.
    let chrome = if theme.filled_actions() { 2 } else { 4 };
    let width = |name: &str| {
        u16::try_from(display_width(name))
            .unwrap_or(u16::MAX)
            .saturating_add(chrome)
    };
    let controls_width = |compact: bool| {
        actions
            .iter()
            .filter(|(_, _, action, _, _)| action.is_some())
            .map(|(label, short, ..)| width(if compact { short } else { label }) + 1)
            .sum::<u16>()
    };
    let preferred_title_width =
        u16::try_from(line_display_width(&title).clamp(12, 24)).unwrap_or(24);
    let is_compact = strip.width.saturating_sub(controls_width(false)) < preferred_title_width;
    let title_room = strip
        .width
        .saturating_sub(controls_width(is_compact))
        .max(1);
    let title = sidebar_text::fit(title, usize::from(title_room), theme.glyphs.ellipsis);
    let title_width = u16::try_from(line_display_width(&title))
        .unwrap_or(title_room)
        .min(title_room);
    frame
        .buffer_mut()
        .set_line(strip.x, strip.y, &title, title_width);
    if has_tab_menu && title_width > 0 {
        hits.record(
            HitLayer::Foreground,
            Rect::new(strip.x, strip.y, title_width, 1),
            HitTarget::Tab(tab.clone()),
        );
    }
    let mut x = strip.x.saturating_add(title_width).saturating_add(1);
    for (label, short, action, enabled, tooltip) in actions {
        let Some(interaction) = action else { continue };
        let label = if is_compact { short } else { label };
        let area = Rect::new(x, strip.y, strip.right().saturating_sub(x), 1);
        let availability = if enabled {
            Availability::Enabled
        } else {
            Availability::Disabled
        };
        let state = InteractionState::new(
            FocusState::Unfocused,
            PointerPresentation::Rest,
            NavigationState::None,
            CurrentState::NotCurrent,
            CheckedState::Unchecked,
            availability,
            OperationState::Idle,
        );
        let spec = ActionSpec::new(label, ActionKind::Auxiliary, ControlSurface::Strip, state);
        let Some(rect) = action_rect(frame.area(), area, spec, theme) else {
            continue;
        };
        let gesture = if enabled {
            InteractionSpec::enabled(PrimaryContract::Specialized)
        } else {
            InteractionSpec::disabled(PrimaryContract::Specialized)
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
        if let Some(painted) = render_action(frame, area, spec, theme) {
            hits.record_interaction_tooltip(HitLayer::Foreground, rect, &interaction, tooltip);
            hits.record_interaction(HitLayer::Foreground, rect, painted, interaction, gesture);
            x = rect.right().saturating_add(1);
        }
    }
}
