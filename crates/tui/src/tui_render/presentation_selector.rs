//! Title-line geometry and exact member targets share one painter; selectors never overlap Pane
//! hits.
use super::{
    DisplayPhase, Frame, HitLayer, HitMapBuilder, Paragraph, Rect, Role, Theme,
    WorkbenchClientView,
    controls::{
        Availability, ControlSurface, IconActionGlyph, IconActionSpec, PointerPresentation,
        icon_action_rect, paint_pointer_target, render_icon_action,
    },
};
use crate::terminal_text::display_width;
use crate::tui_hit_map::{
    DrawnPresentationTarget, InteractionSpec, InteractionTarget, PanelMenuKind, PrimaryContract,
    ProjectedPointer,
};
use crate::workbench_projection::ClientPanel;

/// The count a Panel with child terminals shows: the shown child's place among them, or `-` while
/// the Panel shows its main terminal, as the GUI's bottom bar fills the shown child's item and no
/// item while its drawer is collapsed. A child leaving with its accepted close is not counted.
pub(super) fn count(panel: &ClientPanel, native: &WorkbenchClientView<'_>) -> Option<String> {
    let members = native.listed_members(panel);
    let children = members
        .len()
        .checked_sub(1)
        .filter(|children| *children > 0)?;
    let shown = native.selected_presentation(panel).presentation_id();
    let selected = members
        .iter()
        .position(|member| member.presentation_id() == shown)?;
    Some(match selected {
        0 => format!("[-/{children}]"),
        child => format!("[{child}/{children}]"),
    })
}

pub(super) struct PresentationSelector {
    pub(super) area: Rect,
    count: String,
    count_area: Rect,
    current: DrawnPresentationTarget,
    previous: (Rect, DrawnPresentationTarget),
    next: (Rect, DrawnPresentationTarget),
}
impl PresentationSelector {
    pub(super) fn new(
        header: Rect,
        panel: &ClientPanel,
        native: &WorkbenchClientView<'_>,
    ) -> Option<Self> {
        let members = native.listed_members(panel);
        if header.is_empty()
            || members.len() < 2
            || !matches!(
                native.phase(),
                DisplayPhase::Ready | DisplayPhase::SelectedWithoutAttachment
            )
            || native.retirement().is_some()
        {
            return None;
        }
        let shown = native.selected_presentation(panel).presentation_id();
        let selected = members
            .iter()
            .position(|member| member.presentation_id() == shown)?;
        let count = count(panel, native)?;
        let count_width = u16::try_from(display_width(&count)).ok()?;
        // Leading gap, two complete three-cell actions, and the spaces around
        // the count are all reserved before any selector cell is painted.
        let width = count_width.checked_add(9)?;
        if header.height == 0 || header.width.checked_sub(width)? < 12 {
            return None;
        }
        let area = Rect::new(header.right().checked_sub(width)?, header.y, width, 1);
        if header.intersection(area) != area {
            return None;
        }
        let previous_area =
            icon_action_rect(header, Rect::new(area.x.checked_add(1)?, area.y, 3, 1))?;
        let next_area = icon_action_rect(
            header,
            Rect::new(area.right().checked_sub(3)?, area.y, 3, 1),
        )?;
        let count_area = Rect::new(area.x.checked_add(5)?, area.y, count_width, 1);
        if header.intersection(count_area) != count_area
            || count_area.right().checked_add(1)? != next_area.x
        {
            return None;
        }
        // The arrows walk the listed terminals, which leave out a child leaving with its close.
        let total = members.len();
        let current = native.drawn_presentation_target(panel, panel.presentation_index(shown)?)?;
        let previous = current.showing(
            members
                .get((selected + total - 1) % total)?
                .presentation_id(),
        );
        let next = current.showing(members.get((selected + 1) % total)?.presentation_id());
        Some(Self {
            area,
            count,
            count_area,
            current,
            previous: (previous_area, previous),
            next: (next_area, next),
        })
    }

    /// While a bare pane's selector is unavailable, its member position stays visible as inert
    /// text at the same strip end.
    pub(super) fn pending_count(
        strip: Rect,
        panel: &ClientPanel,
        native: &WorkbenchClientView<'_>,
    ) -> Option<(Rect, String)> {
        if native.retirement().is_some() {
            return None;
        }
        let count = format!(" {} ", count(panel, native)?);
        let width = u16::try_from(display_width(&count)).ok()?;
        if strip.height == 0 || strip.width.checked_sub(width)? < 12 {
            return None;
        }
        Some((
            Rect::new(strip.right().checked_sub(width)?, strip.y, width, 1),
            count,
        ))
    }

    pub(super) fn paint(
        &self,
        frame: &mut Frame<'_>,
        surface: ControlSurface,
        locale: crate::localization::Locale,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        if icon_action_rect(frame.area(), self.previous.0) != Some(self.previous.0)
            || icon_action_rect(frame.area(), self.next.0) != Some(self.next.0)
            || frame.area().intersection(self.count_area) != self.count_area
        {
            return;
        }
        frame.render_widget(
            Paragraph::new(self.count.as_str()).style(theme.style(Role::TextSecondary)),
            self.count_area,
        );
        let interaction =
            InteractionTarget::PanelMenu(self.current.clone(), PanelMenuKind::Terminals);
        let spec = InteractionSpec::enabled(PrimaryContract::Specialized);
        let pointer = pointer_presentation(hits.projected_pointer(
            HitLayer::Foreground,
            self.count_area,
            self.count_area,
            &interaction,
            spec,
        ));
        if let Some(rect) = paint_pointer_target(
            frame,
            self.count_area,
            surface,
            pointer,
            Role::TextSecondary,
            Availability::Enabled,
            theme,
        ) {
            hits.record_interaction_tooltip(
                HitLayer::Foreground,
                rect,
                &interaction,
                crate::tui_hit_map::TooltipContent::Action {
                    label: crate::action_menu::MenuAction::PanelTerminals
                        .title(locale)
                        .to_owned(),
                    key: None,
                },
            );
            hits.record_interaction(HitLayer::Foreground, rect, rect, interaction, spec);
        }
        for (glyph, (area, target)) in [
            (IconActionGlyph::Previous, &self.previous),
            (IconActionGlyph::Next, &self.next),
        ] {
            let interaction = InteractionTarget::Presentation(target.clone());
            let spec = InteractionSpec::enabled(PrimaryContract::ActivateOnRelease);
            let pointer = pointer_presentation(hits.projected_pointer(
                HitLayer::Foreground,
                *area,
                *area,
                &interaction,
                spec,
            ));
            let painted = render_icon_action(
                frame,
                *area,
                IconActionSpec::new(glyph, surface, Availability::Enabled, pointer),
                theme,
            )
            .expect("preflighted presentation action remains paintable");
            debug_assert_eq!(painted, *area);
            hits.record_interaction(HitLayer::Foreground, *area, painted, interaction, spec);
        }
    }
}

fn pointer_presentation(pointer: ProjectedPointer) -> PointerPresentation {
    match pointer {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    }
}
