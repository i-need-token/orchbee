//! The mobile list spaced for touch: every fixed action keeps one line of content and owns the
//! blank line under it, New workspace and the toggle also own the window's first line, and the
//! toggle and Help take their touch size.
//!
//! Lines from the top: blank, New workspace and the toggle, blank, Search, blank, blank, then the
//! list; Settings, Update while it shows, and Help take the line above the last, which their
//! targets share. A build that withholds Search leaves its lines blank. A build that offers the
//! Session switcher gives its control and the toggle the first touch row, and New workspace,
//! Search and the list each start two lines lower.

use super::super::environment_marker;
use super::super::sidebar_chrome::{self, TRAILING_GAP, TouchRow};
use super::super::sidebar_touch::{Halos, Painted, TouchAction, paint_action, resolve};
use super::{ActionKind, Rect, Role, SidebarArea, Theme, display_width};
use super::{ClientView, Frame, HitLayer, HitMapBuilder, Locale, Paragraph};
use crate::tui_hit_map::InteractionTarget;

/// The first fixed action's content line; the line above it is the window's first.
const FIRST_ACTION_LINE: u16 = 1;
/// The second fixed action's content line, after the first action's blank line.
const SECOND_ACTION_LINE: u16 = 3;
/// The list starts after the second action's blank line and one more, as unspaced rows keep one
/// blank line after the actions.
const LIST_LINE: u16 = 6;
/// The lines the Session switcher's touch row adds above the fixed actions: its content line and
/// the blank line under it.
const SWITCHER_LINES: u16 = 2;

pub(super) struct Context<'a> {
    pub(super) native: Option<&'a crate::workbench_client::WorkbenchClientView<'a>>,
    /// The version the Update control offers while it is Ready.
    pub(super) update: Option<&'a str>,
    pub(super) view: &'a ClientView,
    pub(super) locale: Locale,
    pub(super) theme: &'a Theme,
    pub(super) layer: HitLayer,
    pub(super) owns_keyboard: bool,
    pub(super) source: &'a crate::machine_picker::SidebarSource,
    pub(super) controls: &'a sidebar_chrome::Context<'a>,
    pub(super) creation:
        Option<crate::workbench_state::workspace_setup::WorkspaceCreationPreview<'a>>,
    pub(super) held: Option<&'a crate::machine_picker::SidebarTarget>,
    pub(super) sidebar_width: u16,
    pub(super) trailing_padding: u16,
}

/// Right-aligns `hint` to the exclusive column `right` on the action's row, two blank cells clear
/// of it, over whatever fill the action's target shows.
fn paint_hint(
    frame: &mut Frame<'_>,
    painted: &Painted,
    right: u16,
    hint: &str,
    enabled: bool,
    theme: &Theme,
) {
    let width = u16::try_from(display_width(hint)).unwrap_or(u16::MAX);
    let Some(x) = right.checked_sub(width) else {
        return;
    };
    if width == 0 || x < painted.action.right().saturating_add(TRAILING_GAP) {
        return;
    }
    let role = if enabled {
        Role::HintKey
    } else {
        Role::TextDisabled
    };
    frame.render_widget(
        Paragraph::new(hint).style(theme.content_on_surface(
            Role::SurfaceChrome,
            painted.fill,
            Some(role),
            theme.style(role),
        )),
        Rect::new(x, painted.action.y, width, 1),
    );
}

pub(super) fn render(
    frame: &mut Frame<'_>,
    sidebar: SidebarArea,
    inner: Rect,
    context: Context<'_>,
    mut hits: Option<&mut HitMapBuilder>,
) {
    use crate::machine_picker::{SidebarCommand, SidebarFixedAction};
    let Context {
        native,
        update,
        view,
        locale,
        theme,
        layer,
        owns_keyboard,
        source,
        controls,
        creation,
        held,
        sidebar_width,
        trailing_padding,
    } = context;
    let mut halos = Halos::new(sidebar.area);
    let top = sidebar.area.y;
    // Targets run through the trailing padding to the window's edge.
    let edge = inner.right().saturating_add(trailing_padding);
    // The Session switcher's control owns the window's first line and shares its row with the
    // toggle, which then leaves the fixed actions' rows.
    let room = inner
        .width
        .saturating_sub(super::super::controls::TOUCH_ICON_ACTION_WIDTH + TRAILING_GAP);
    let switcher = super::super::sessions::control_label(
        frame,
        view,
        locale,
        theme,
        room,
        super::super::controls::ControlSurface::Chrome,
    );
    let shift = if switcher.is_some() {
        SWITCHER_LINES
    } else {
        0
    };
    if let Some(label) = switcher.as_deref() {
        let row = Rect::new(inner.x, top + FIRST_ACTION_LINE, inner.width, 1);
        let place = TouchRow {
            row,
            top,
            height: 3,
        };
        let action = TouchAction {
            label,
            kind: ActionKind::Secondary,
            enabled: true,
            target: InteractionTarget::GlobalChrome(
                crate::tui_hit_map::GlobalChromeAction::Sessions,
            ),
            place,
        };
        let resolved = resolve(frame, &action, theme);
        let end = sidebar_chrome::touch_trailing_x(row, resolved).map_or(edge, |x| x - 1);
        paint_action(
            frame,
            action,
            end,
            theme,
            layer,
            &mut halos,
            hits.as_deref_mut(),
        );
        super::super::sessions::tint_dot(frame, row, view, theme);
        halos.text(row);
        sidebar_chrome::render_touch_sidebar_toggle(
            frame,
            place,
            resolved,
            controls,
            &mut halos,
            hits.as_deref_mut(),
        );
    }
    let actions = [
        (
            SidebarCommand::NewWorkspace,
            SidebarFixedAction::NewWorkspace,
            ActionKind::Secondary,
        ),
        (
            SidebarCommand::Search,
            SidebarFixedAction::Search,
            ActionKind::Secondary,
        ),
    ]
    .into_iter()
    // A stopped Session has no Workspaces to make or search until it starts again.
    .filter(|_| !view.sessions.stopped())
    .filter(|(command, _, _)| match command {
        SidebarCommand::NewWorkspace => view
            .capabilities()
            .supports(crate::tui_capabilities::Capability::DirectoryInput),
        // A withheld Search leaves its lines blank, so the list keeps its place.
        SidebarCommand::Search => view.capabilities().offers_search(),
        _ => true,
    })
    .collect::<Vec<_>>();
    if actions.is_empty() && switcher.is_none() {
        // Without a fixed action the toggle keeps the first action's place on its own.
        let row = Rect::new(inner.x, top + FIRST_ACTION_LINE, inner.width, 1);
        sidebar_chrome::render_touch_sidebar_toggle(
            frame,
            TouchRow {
                row,
                top,
                height: 3,
            },
            None,
            controls,
            &mut halos,
            hits.as_deref_mut(),
        );
    }
    for (slot, (command, fixed, kind)) in actions.into_iter().enumerate() {
        // The first action also owns the window's first line, so the top edge has no dead line.
        let (line, place_top, height) = if slot == 0 && shift == 0 {
            (FIRST_ACTION_LINE, 0, 3)
        } else if slot == 0 {
            (FIRST_ACTION_LINE + shift, FIRST_ACTION_LINE + shift, 2)
        } else {
            (SECOND_ACTION_LINE + shift, SECOND_ACTION_LINE + shift, 2)
        };
        let row = Rect::new(inner.x, top + line, inner.width, 1);
        let place = TouchRow {
            row,
            top: top + place_top,
            height,
        };
        let enabled = view.machines.available;
        let action = TouchAction {
            label: locale.sidebar_navigation_action(command),
            kind,
            enabled,
            target: InteractionTarget::SidebarFixed(
                view.machines.drawn_sidebar_fixed(source, fixed),
            ),
            place,
        };
        let resolved = resolve(frame, &action, theme);
        // The first action shares its row with the toggle, as Settings shares its row with Help.
        let toggle_x = (slot == 0 && shift == 0)
            .then(|| sidebar_chrome::touch_trailing_x(row, resolved))
            .flatten();
        let end = toggle_x.map_or(edge, |x| x - 1);
        let painted = paint_action(
            frame,
            action,
            end,
            theme,
            layer,
            &mut halos,
            hits.as_deref_mut(),
        );
        halos.text(row);
        let toggle = toggle_x.and_then(|_| {
            sidebar_chrome::render_touch_sidebar_toggle(
                frame,
                place,
                resolved,
                controls,
                &mut halos,
                hits.as_deref_mut(),
            )
        });
        let hint = owns_keyboard
            .then(|| {
                crate::machine_picker::sidebar_binding_label(command, theme.glyphs.key_labels())
            })
            .flatten();
        if let (Some(painted), Some(hint)) = (painted.as_ref(), hint.as_deref()) {
            let right = toggle.map_or(inner.right(), |toggle| {
                toggle.x.saturating_sub(TRAILING_GAP)
            });
            paint_hint(frame, painted, right, hint, enabled, theme);
        }
    }

    // Settings and Help take the line above the last, and their targets take the last line too.
    let settings_line = sidebar.settings_row();
    let settings_row = Rect::new(inner.x, settings_line, inner.width, 1);
    let settings_place = TouchRow {
        row: settings_row,
        top: settings_line,
        height: sidebar.area.bottom().saturating_sub(settings_line),
    };
    let settings = TouchAction {
        label: locale.settings_title(),
        kind: ActionKind::Secondary,
        enabled: true,
        target: InteractionTarget::SidebarFixed(
            view.machines
                .drawn_sidebar_fixed(source, SidebarFixedAction::Settings),
        ),
        place: settings_place,
    };
    let resolved = resolve(frame, &settings, theme);
    // Update ends the row before Help, or at its end once Help gives way, and keeps its place
    // before Help does.
    let update = resolved.zip(update).and_then(|(action, version)| {
        let mut control = TouchAction {
            label: locale.update_control(),
            kind: ActionKind::Secondary,
            enabled: true,
            target: sidebar_chrome::update_target(),
            place: settings_place,
        };
        let width = resolve(frame, &control, theme)?.width;
        let x = sidebar_chrome::update_x(settings_row, action, width, true)?;
        control.place.row = Rect::new(x, settings_line, width, 1);
        Some((control, version))
    });
    let update_rect = update.as_ref().map(|(control, _)| control.place.row);
    let leading = update_rect.or(resolved);
    let help_x = leading.and_then(|_| sidebar_chrome::touch_trailing_x(settings_row, leading));
    // The environment marker takes only what Settings leaves before Update, or before Help while
    // Update is absent.
    let marker = resolved
        .zip(update_rect.map(|rect| rect.x).or(help_x))
        .and_then(|(action, next_x)| {
            let (start, end) = environment_marker::bounds(action.right(), next_x);
            environment_marker::layout(controls, settings_line, start, end)
        });
    // The last target runs to Help's, or through the trailing padding once Help gives way.
    // Settings' target ends a cell before the marker or Update, so a press on the cell between
    // opens neither, and otherwise runs to Help's too.
    let trailing_end = help_x.map_or(edge, |x| x - 1);
    let settings_end = match (&marker, update_rect) {
        (Some(marker), _) => marker.rect.x - 1,
        (None, Some(update)) => update.x - 1,
        (None, None) => trailing_end,
    };
    let mut painted = paint_action(
        frame,
        settings,
        settings_end,
        theme,
        layer,
        &mut halos,
        hits.as_deref_mut(),
    )
    .map(|painted| painted.action);
    if let Some((control, version)) = update {
        let place = control.place;
        let target = control.target.clone();
        painted = paint_action(
            frame,
            control,
            trailing_end,
            theme,
            layer,
            &mut halos,
            hits.as_deref_mut(),
        )
        .map(|painted| painted.action);
        if let (Some(hits), true) = (hits.as_deref_mut(), painted.is_some()) {
            let rect = Rect::new(
                place.row.x,
                place.top,
                trailing_end - place.row.x,
                place.height,
            );
            sidebar_chrome::publish_update_tooltip(hits, layer, rect, &target, version, locale);
        }
    }
    if let Some(marker) = marker {
        environment_marker::paint(frame, marker, sidebar.area, controls, hits.as_deref_mut());
    }
    halos.text(settings_row);
    if help_x.is_some() {
        let _ = sidebar_chrome::render_touch_help(
            frame,
            settings_place,
            painted,
            controls,
            &mut halos,
            hits.as_deref_mut(),
        );
    }

    // A stopped Session's page lists none of its Workspaces.
    if view.sessions.stopped() {
        halos.paint(frame, theme);
        return;
    }
    // The list runs from under the actions down to the blank line above Settings.
    let list_top = top + LIST_LINE + shift;
    let area = Rect::new(
        inner.x,
        list_top,
        inner.width,
        settings_line.saturating_sub(list_top),
    );
    let rows = view.machines.sidebar_navigation_rows();
    super::super::workspace_sidebar::render(
        frame,
        area,
        super::super::workspace_sidebar::RenderContext {
            native,
            view,
            locale,
            theme,
            layer,
            sidebar_width,
            trailing_padding,
            owns_keyboard,
            source,
            creation,
            held,
        },
        &rows,
        Some(&mut halos),
        hits,
    );
    halos.paint(frame, theme);
}
