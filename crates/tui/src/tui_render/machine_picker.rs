//! Machine picker painters: the capturing picker window and its Machine rows.
//! The inherent `Picker::render` entry lives here so painting reads the picker without the
//! picker state depending on presentation.

mod forget;
mod manage;
use crate::machine_picker::{Choice, DrawnPickerTarget, Page, Picker, PickerAction, PickerSource};
use crate::{
    client_view::{
        Binding, KeyCode, KeyLabels, Modifiers, format_binding_with_glyphs, join_key_labels,
    },
    localization::{Locale, ManageText},
    machine_overview::Tone,
    machine_overview::{Observation, display_label},
    terminal_text::{display_width, sanitize_terminal_text, truncate_display},
    tui_hit_map::{
        HitLayer, HitMapBuilder, HitTarget, InteractionSpec, InteractionTarget, ListScrollTarget,
        PrimaryContract, ProjectedPointer,
    },
    tui_layout::ViewportTier,
    tui_render::controls::{
        Availability, CheckedState, ControlSurface, CurrentState, FocusState, IconActionGlyph,
        IconActionSpec, InteractionState, KeyHint, NavigationState, OperationState,
        PointerPresentation, RowContentBand, RowFocusCue, RowTracks, frame_close_rect,
        measure_key_hints, paint_row_interaction, render_frame_icon_action, render_key_hints,
    },
    tui_theme::{Role, Theme},
};
use ratatui::{
    Frame,
    layout::Rect,
    style::Modifier,
    text::{Line, Span},
    widgets::{Block, Clear, Paragraph},
};
fn pointer_presentation(pointer: ProjectedPointer) -> PointerPresentation {
    match pointer {
        ProjectedPointer::Rest => PointerPresentation::Rest,
        ProjectedPointer::Hovered => PointerPresentation::Hovered,
        ProjectedPointer::Pressed => PointerPresentation::Pressed,
    }
}

fn interaction_spec(target: &DrawnPickerTarget) -> InteractionSpec {
    if target.available() {
        InteractionSpec::enabled(PrimaryContract::ActivateOnRelease)
    } else {
        InteractionSpec::disabled(PrimaryContract::ActivateOnRelease)
    }
}

fn picker_interaction(
    source: &PickerSource,
    action: PickerAction,
) -> Option<(InteractionTarget, InteractionSpec)> {
    let drawn = source.drawn(action)?;
    let spec = interaction_spec(&drawn);
    Some((InteractionTarget::MachinePicker(drawn), spec))
}

fn component_state(
    pointer: PointerPresentation,
    navigation: NavigationState,
    current: CurrentState,
    checked: CheckedState,
    availability: Availability,
    operation: OperationState,
) -> InteractionState {
    InteractionState::new(
        FocusState::Unfocused,
        pointer,
        navigation,
        current,
        checked,
        availability,
        operation,
    )
}

/// The `[x]` on the frame's top edge; a press outside closes the same way unless something typed or
/// running would be lost.
fn render_picker_close(
    frame: &mut Frame<'_>,
    area: Rect,
    source: &PickerSource,
    dismiss_outside: bool,
    theme: &Theme,
    hits: &mut HitMapBuilder,
) -> Option<Rect> {
    let rect = frame_close_rect(frame.area(), area)?;
    let (target, spec) = picker_interaction(source, PickerAction::Close)?;
    let pointer =
        pointer_presentation(hits.projected_pointer(HitLayer::Overlay, rect, rect, &target, spec));
    let painted = render_frame_icon_action(
        frame,
        rect,
        IconActionSpec::new(
            IconActionGlyph::Close,
            ControlSurface::Overlay,
            Availability::Enabled,
            pointer,
        ),
        theme,
    )?;
    if dismiss_outside {
        hits.record_overlay_dismissal(&target);
    }
    hits.record_interaction(HitLayer::Overlay, painted, painted, target, spec);
    Some(painted)
}

impl Picker {
    fn render_capture_status(&self, frame: &mut Frame<'_>, locale: Locale, theme: &Theme) {
        let area = frame.area();
        if area.is_empty() {
            return;
        }
        let status = Rect::new(area.x, area.bottom() - 1, area.width, 1);
        frame.render_widget(Clear, status);
        frame.render_widget(Block::new().style(theme.style(Role::SurfaceChrome)), status);
        let label = locale.machine_picker_text("machines-mode");
        let KeyLabels { style, glyphs } = theme.glyphs.key_labels();
        let close =
            format_binding_with_glyphs(&Binding::new(KeyCode::Esc, Modifiers::NONE), style, glyphs);
        let enter = format_binding_with_glyphs(
            &Binding::new(KeyCode::Enter, Modifiers::NONE),
            style,
            glyphs,
        );
        let tab =
            format_binding_with_glyphs(&Binding::new(KeyCode::Tab, Modifiers::NONE), style, glyphs);
        let up =
            format_binding_with_glyphs(&Binding::new(KeyCode::Up, Modifiers::NONE), style, glyphs);
        let down = format_binding_with_glyphs(
            &Binding::new(KeyCode::Down, Modifiers::NONE),
            style,
            glyphs,
        );
        // The color list is a grid, so every arrow moves in it.
        let arrows = join_key_labels(
            &[
                format_binding_with_glyphs(
                    &Binding::new(KeyCode::Left, Modifiers::NONE),
                    style,
                    glyphs,
                ),
                format_binding_with_glyphs(
                    &Binding::new(KeyCode::Right, Modifiers::NONE),
                    style,
                    glyphs,
                ),
                up.clone(),
                down.clone(),
            ],
            style,
            "/",
        );
        let choose = join_key_labels(&[up, down], style, "/");
        let menu_key = format_binding_with_glyphs(&crate::machine_picker::MENU_KEY, style, glyphs);
        let text = |text| locale.machine_manage_text(text);
        // Editing keys such as Ctrl+U are conventions, not advertised hints.
        let hints = match self.manage().page() {
            // The custom color's field takes Enter alone; the open color list takes the menu's keys;
            // on the color, Enter opens the list.
            Page::Add(form) if form.custom.is_some() => vec![
                KeyHint::new(&close, text(ManageText::Back)),
                KeyHint::new(&enter, text(ManageText::Choose)),
            ],
            Page::Add(form) if form.palette.is_some() => vec![
                KeyHint::new(&close, text(ManageText::Back)),
                KeyHint::new(&arrows, locale.machine_picker_text("picker-choose-hint")),
                KeyHint::new(&enter, text(ManageText::Choose)),
            ],
            Page::Add(form) => vec![
                KeyHint::new(&close, text(ManageText::Cancel)),
                KeyHint::new(
                    &enter,
                    text(if form.field == crate::machine_picker::Field::Color {
                        ManageText::ChooseColor
                    } else {
                        ManageText::Add
                    }),
                ),
                KeyHint::new(&tab, text(ManageText::NextField)),
            ],
            Page::Menu { .. } => vec![
                KeyHint::new(&close, text(ManageText::Back)),
                KeyHint::new(&choose, locale.machine_picker_text("picker-choose-hint")),
                KeyHint::new(&enter, text(ManageText::Choose)),
            ],
            Page::Rename { .. } => vec![
                KeyHint::new(&close, text(ManageText::Cancel)),
                KeyHint::new(&enter, text(ManageText::Rename)),
            ],
            Page::List
                if !self.manage().add_focused() && self.row_machine(self.selected()).is_some() =>
            {
                vec![
                    KeyHint::new(&close, locale.machine_picker_text("picker-close-hint")),
                    KeyHint::new(&choose, locale.machine_picker_text("picker-choose-hint")),
                    KeyHint::new(&enter, locale.machine_picker_text("picker-open-hint")),
                    KeyHint::new(&menu_key, text(ManageText::Actions)),
                ]
            }
            Page::List => vec![
                KeyHint::new(&close, locale.machine_picker_text("picker-close-hint")),
                KeyHint::new(&choose, locale.machine_picker_text("picker-choose-hint")),
                KeyHint::new(&enter, locale.machine_picker_text("picker-open-hint")),
            ],
        };
        let full_width = measure_key_hints(&hints, theme);
        self.paint_capture_status(frame, status, label, &hints, full_width, locale, theme);
    }
}

impl Picker {
    #[expect(clippy::too_many_arguments, reason = "the status row's measured parts")]
    fn paint_capture_status(
        &self,
        frame: &mut Frame<'_>,
        status: Rect,
        label: &str,
        hints: &[KeyHint<'_>],
        full_width: Option<usize>,
        locale: Locale,
        theme: &Theme,
    ) {
        let bold = theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD);
        // The picker owns this row, so a login notice waiting behind it is named here, as the
        // status line names it under other surfaces: beside the mode, or in its place if narrow.
        let deferred = self
            .waiting_deferred()
            .map(|machine| locale.machine_waiting_deferred(&sanitize_terminal_text(machine)));
        let warning = theme.style(Role::StatusWarning);
        let mut forms = Vec::new();
        if let Some(deferred) = &deferred {
            forms.push(Line::from(vec![
                Span::styled(label, bold),
                Span::raw("  "),
                Span::styled(deferred.as_str(), warning),
            ]));
            forms.push(Line::from(Span::styled(deferred.as_str(), warning)));
        }
        forms.push(Line::from(Span::styled(label, bold)));
        let measure = |form: &Line<'_>| -> usize {
            form.spans
                .iter()
                .map(|span| display_width(&span.content))
                .sum()
        };
        let shown = full_width.and_then(|width| {
            forms.into_iter().find(|form| {
                measure(form).saturating_add(1).saturating_add(width) <= usize::from(status.width)
            })
        });
        let hint_area = if let Some(form) = shown {
            let width = u16::try_from(full_width.unwrap_or(0)).unwrap_or(status.width);
            let form_width = u16::try_from(measure(&form)).unwrap_or(u16::MAX);
            frame.render_widget(
                Paragraph::new(form),
                Rect::new(status.x, status.y, form_width.min(status.width), 1),
            );
            Rect::new(status.right().saturating_sub(width), status.y, width, 1)
        } else {
            status
        };
        let _ = render_key_hints(frame, hint_area, hints, theme);
    }

    pub fn render(
        &mut self,
        frame: &mut Frame<'_>,
        locale: Locale,
        theme: &Theme,
        hits: &mut HitMapBuilder,
    ) {
        // A login question covers everything, the picker included: one overlay at a time. Below
        // the shell's size the shell's own size notice stands in for it.
        if let Some(login) = self.login() {
            let drawn = ViewportTier::from_area(frame.area()) != ViewportTier::TooSmall && {
                let label = self.login_label().unwrap_or(&login.presented.machine);
                super::machine_login::render(frame, login, label, locale, theme, hits)
            };
            self.set_login_drawn(drawn);
            return;
        }
        // A command's login notice, while no question is shown.
        if let Some(notice) = self.waiting() {
            let drawn = ViewportTier::from_area(frame.area()) != ViewportTier::TooSmall && {
                let label = self.machine_label(&notice.offered.machine);
                super::machine_waiting::render(frame, notice, label, locale, theme, hits)
            };
            self.set_waiting_drawn(drawn);
            return;
        }
        // A move's question, while no login asks.
        if let Some(confirmation) = self.move_confirmation() {
            let drawn = ViewportTier::from_area(frame.area()) != ViewportTier::TooSmall
                && super::machine_move::render(frame, confirmation, locale, theme, hits);
            self.set_move_drawn(drawn);
            return;
        }
        // A Host replacement's question, while no login or move asks.
        if let Some(question) = self.host_replacement_question() {
            let drawn = ViewportTier::from_area(frame.area()) != ViewportTier::TooSmall
                && super::host_replacement::render(frame, question, locale, theme, hits);
            self.set_host_replacement_drawn(drawn);
            return;
        }
        // A refused task's notice, while no login or question asks.
        if let Some(notice) = self.refusal() {
            if ViewportTier::from_area(frame.area()) != ViewportTier::TooSmall {
                let name = notice.refusal.machine.as_ref().map(|machine| {
                    self.label_of(machine.as_str())
                        .unwrap_or_else(|| machine.as_str().chars().take(8).collect())
                });
                super::machine_refusal::render(frame, notice, name.as_deref(), locale, theme, hits);
            }
            return;
        }
        // The list of the terminals left on older Hosts, while nothing above asks.
        if let Some(shown) = self.left_terminals() {
            let drawn = (ViewportTier::from_area(frame.area()) != ViewportTier::TooSmall)
                .then(|| super::left_terminals::render(frame, shown, locale, theme, hits))
                .flatten();
            self.set_left_terminals_drawn(drawn);
            return;
        }
        let Some(source) = self.picker_source() else {
            return;
        };
        let area = frame.area();
        self.render_capture_status(frame, locale, theme);
        if ViewportTier::from_area(area) == ViewportTier::TooSmall {
            return;
        }
        hits.start_modal();
        if self.render_manage_page(frame, &source, locale, theme, hits) {
            return;
        }
        let width = area.width.saturating_sub(4).min(72);
        // The rows, the Add row and the selected Machine's detail lines and actions.
        let height = area
            .height
            .saturating_sub(3)
            .min((self.visible_rows().len() + 13).min(24) as u16);
        if width < 5 || height == 0 {
            let _ = render_picker_close(frame, area, &source, true, theme, hits);
            return;
        }
        let panel = Rect::new(
            area.x + (area.width - width) / 2,
            area.y + (area.height - height) / 2,
            width,
            height,
        );
        let title = format!(
            "{} {}/{}",
            locale.machine_picker_text("machines-mode"),
            (self.selected() + 1).min(self.visible_rows().len()),
            self.visible_rows().len()
        );
        frame.render_widget(
            crate::tui_render::titled_overlay(
                theme,
                ratatui::widgets::Padding::ZERO,
                &title,
                panel.width,
            ),
            panel,
        );
        let _ = render_picker_close(frame, panel, &source, true, theme, hits);
        if width < 34 || height < 5 {
            return;
        }
        let inner = panel.inner(ratatui::layout::Margin::new(1, 1));
        if inner.height < 2 || inner.width == 0 {
            return;
        }
        let has_remote = self
            .rows
            .iter()
            .any(|row| matches!(row.choice, Choice::Remote(_)));
        let details = if inner.height >= 9 {
            if has_remote && inner.height >= 12 {
                // Up to five status lines, then the row of the selected Machine's actions.
                7
            } else if has_remote {
                5
            } else {
                3
            }
        } else {
            0
        };
        let add_row = u16::from(inner.height > 2 + details);
        let count = usize::from(inner.height.saturating_sub(2 + details + add_row));
        let window = self.picker_window(count);
        let mut selected_rect = None;
        let list = Rect::new(inner.x, inner.y, inner.width, count as u16);
        for (index, row) in self
            .visible_rows()
            .iter()
            .enumerate()
            .skip(window.top)
            .take(count)
        {
            let enabled = row.enabled;
            let rect = Rect::new(
                inner.x,
                inner.y + (index - window.top) as u16,
                inner.width,
                1,
            );
            let name = if row.choice == Choice::Local {
                locale.machine_picker_text("local").to_owned()
            } else {
                display_label(&row.label)
            };
            // A saved Machine's row also names where it connects, in secondary text.
            let address = match &row.choice {
                Choice::Remote(id) => self
                    .manage()
                    .record(id)
                    .and_then(|record| record.target.as_deref())
                    .map(display_label),
                _ => None,
            };
            let suffix = if let Some(status) = row.fixed_status() {
                locale.machine_picker_text(status).to_owned()
            } else if !enabled {
                locale.machine_picker_text("disabled").to_owned()
            } else if let Some(observation) = &row.observation {
                locale.machine_picker_text(observation.key()).to_owned()
            } else if row.choice == self.current {
                locale.machine_picker_text("current").to_owned()
            } else {
                String::new()
            };
            let status_width = rect.width.min(16).min(rect.width.saturating_sub(4));
            let current_rect = Rect::new(rect.x, rect.y, 1, 1);
            let navigation_rect = Rect::new(rect.x + 1, rect.y, 1, 1);
            let operation_rect = Rect::new(rect.right() - 1, rect.y, 1, 1);
            let primary_width = rect
                .width
                .saturating_sub(2)
                .saturating_sub(status_width)
                .saturating_sub(1);
            let primary_rect = Rect::new(rect.x + 2, rect.y, primary_width, 1);
            let status_rect = Rect::new(primary_rect.right(), rect.y, status_width, 1);
            if index == self.selected() {
                selected_rect = Some(rect);
            }
            let current = row.choice == self.current;
            // Under a machine's menu or its rename field the rows stay in view, though only that
            // page takes input.
            let interaction = picker_interaction(&source, PickerAction::Row(index));
            let pointer =
                interaction
                    .as_ref()
                    .map_or(PointerPresentation::Rest, |(target, spec)| {
                        pointer_presentation(hits.projected_pointer(
                            HitLayer::Overlay,
                            rect,
                            rect,
                            target,
                            *spec,
                        ))
                    });
            let primary_role = if enabled {
                Role::TextPrimary
            } else {
                Role::TextDisabled
            };
            frame.render_widget(
                Paragraph::new(if current {
                    theme.glyphs.active_marker
                } else {
                    " "
                })
                .style(theme.style(if current {
                    Role::AccentSelection
                } else {
                    Role::TextSecondary
                })),
                current_rect,
            );
            frame.render_widget(
                Paragraph::new(truncate_display(
                    &name,
                    usize::from(primary_width),
                    theme.glyphs.ellipsis,
                ))
                .style(theme.style(primary_role)),
                primary_rect,
            );
            let name_width = u16::try_from(display_width(&name)).unwrap_or(u16::MAX);
            let address_rect = address
                .as_ref()
                .filter(|_| primary_width > name_width.saturating_add(6))
                .map(|_| {
                    Rect::new(
                        primary_rect.x + name_width + 2,
                        rect.y,
                        primary_width - name_width - 2,
                        1,
                    )
                });
            if let (Some(address), Some(address_rect)) = (&address, address_rect) {
                frame.render_widget(
                    Paragraph::new(truncate_display(
                        address,
                        usize::from(address_rect.width),
                        theme.glyphs.ellipsis,
                    ))
                    .style(theme.style(Role::TextSecondary)),
                    address_rect,
                );
            }
            let status_role = if !enabled {
                Role::TextDisabled
            } else {
                match row.observation.as_ref().map(Observation::tone) {
                    Some(Tone::Success) => Role::StatusSuccess,
                    Some(Tone::Progress) => Role::StatusWorking,
                    Some(Tone::Warning) => Role::StatusWarning,
                    Some(Tone::Error) => Role::StatusError,
                    Some(Tone::Neutral) | None => Role::TextSecondary,
                }
            };
            frame.render_widget(
                Paragraph::new(suffix).style(theme.style(status_role)),
                status_rect,
            );
            let availability = if enabled {
                Availability::Enabled
            } else {
                Availability::Disabled
            };
            let state = component_state(
                pointer,
                if index == self.selected() && !self.manage().add_focused() {
                    NavigationState::Provisional
                } else {
                    NavigationState::None
                },
                if current {
                    CurrentState::Current
                } else {
                    CurrentState::NotCurrent
                },
                CheckedState::Unchecked,
                availability,
                if self.busy && index == self.selected() {
                    OperationState::Pending
                } else {
                    OperationState::Idle
                },
            );
            // The address band sits beside the name, so the primary track ends with the name.
            let primary_track = address_rect.map_or(primary_rect, |_| {
                Rect::new(primary_rect.x, rect.y, name_width.min(primary_width), 1)
            });
            let tracks = RowTracks::new(RowFocusCue::EnclosingFrame, primary_track)
                .with_primary_role(primary_role)
                .with_provisional(navigation_rect)
                .with_status(operation_rect);
            let mut bands = vec![RowContentBand::semantic(
                current_rect,
                if current {
                    Role::AccentSelection
                } else {
                    Role::TextSecondary
                },
            )];
            if let Some(address_rect) = address_rect {
                bands.push(RowContentBand::semantic(address_rect, Role::TextSecondary));
            }
            if !status_rect.is_empty() {
                bands.push(RowContentBand::semantic(status_rect, status_role));
            }
            if paint_row_interaction(
                frame,
                rect,
                tracks,
                &bands,
                ControlSurface::Overlay,
                state,
                theme,
            )
            .is_some()
                && let Some((target, spec)) = interaction
            {
                hits.record_interaction(HitLayer::Overlay, rect, rect, target, spec);
            }
        }
        if add_row > 0 && count > 0 {
            let rows = (self.visible_rows().len().saturating_sub(window.top)).min(count) as u16;
            let rect = Rect::new(inner.x, inner.y + rows, inner.width, 1);
            self.render_add_row(frame, rect, &source, locale, theme, hits);
        }
        if let Some(list_source) = source.drawn_list(window) {
            hits.record(
                HitLayer::Overlay,
                list,
                HitTarget::ListScroll(ListScrollTarget::MachinePicker(list_source)),
            );
        }
        if details > 0 {
            let mut lines = Vec::new();
            if !has_remote {
                lines.push(
                    locale
                        .machine_manage_text(ManageText::EmptyState)
                        .to_owned(),
                );
            } else if !self.manage().add_focused()
                && let Some(explanation) = self.row_explanation(self.selected())
                && let Some(row) = self.visible_rows().get(self.selected())
            {
                // The row shows one word; why, and what to do, read here.
                let here = self.manage().here();
                lines.extend(locale.machine_status_lines(&explanation, &row.label, here));
            }
            let mut text_rows = details.saturating_sub(1);
            if details >= 7 {
                // The actions keep their own row below the Machine's lines.
                text_rows -= 1;
                let row = Rect::new(inner.x, inner.bottom() - 3, inner.width, 1);
                self.render_row_actions(frame, row, &source, locale, theme, hits);
            }
            let width = usize::from(inner.width);
            let mut paragraph = if has_remote {
                // A Machine's lines end visibly where they are cut.
                let lines: Vec<String> = lines
                    .iter()
                    .map(|line| truncate_display(line, width, theme.glyphs.ellipsis))
                    .collect();
                Paragraph::new(lines.join("\n"))
            } else {
                Paragraph::new(lines.join("\n"))
            };
            if !has_remote {
                // The empty list's one sentence wraps rather than losing its end.
                paragraph = paragraph.wrap(ratatui::widgets::Wrap { trim: true });
            }
            frame.render_widget(
                paragraph.style(theme.style(Role::TextSecondary)),
                Rect::new(
                    inner.x,
                    inner.bottom() - 2 - details,
                    inner.width,
                    text_rows,
                ),
            );
        }
        let status = self
            .error
            .map(|error| {
                (
                    locale.machine_picker_text(error).to_owned(),
                    Role::StatusWarning,
                )
            })
            .or_else(|| {
                self.manage()
                    .notice()
                    .map(|notice| (locale.machine_manage_notice(notice), Role::StatusWarning))
            })
            .or_else(|| {
                self.forget_status(locale)
                    .map(|(text, role)| (text.to_owned(), role))
            });
        let status = status.or_else(|| {
            self.busy.then(|| {
                (
                    locale.machine_picker_text("connecting").to_owned(),
                    Role::StatusPending,
                )
            })
        });
        if let Some((status, role)) = status {
            frame.render_widget(
                Paragraph::new(status).style(theme.style(role)),
                Rect::new(inner.x, inner.bottom() - 2, inner.width, 2),
            );
        }
        self.render_manage_overlay(frame, selected_rect, &source, locale, theme, hits);
    }
}
