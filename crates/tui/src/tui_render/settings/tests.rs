//! The narrow tier, page admission and the inline text field's projection of raw text.
use crate::{
    localization::Locale,
    native_settings::{Category, Control, Edit, Editor, Group, PageRoute, Pane, Row, View},
    one_time_hint::OneTimeHint,
    tui_hit_map::HitMapBuilder,
    tui_presentation::ModalPresentation,
    tui_theme::Theme,
};
use orchbee_workbench_protocol::{
    CompletionReminderMode, SettingChange, SettingPath, SettingScalar, SettingValue, SettingsFile,
    SettingsPlatform, SettingsSnapshot, TerminalDisplayAppearance, UserSettingsValues,
    WorkbenchRevision,
};
use ratatui::{Terminal, backend::TestBackend, buffer::Buffer};

fn snapshot() -> SettingsSnapshot {
    let values = UserSettingsValues::default();
    SettingsSnapshot {
        revision: WorkbenchRevision::new(1),
        file_path: None,
        file: SettingsFile::Ok {},
        platform: SettingsPlatform::Linux,
        values: Default::default(),
        set: Vec::new(),
        launch_profiles: values.launch_profiles,
        worktree_repositories: None,
        diagnostics: Default::default(),
    }
}

/// Paints the page and reports the frame to the editor, as the shell does.
fn paint(editor: &mut Editor, size: (u16, u16), locale: Locale) -> String {
    text(present(editor, size, locale).backend().buffer())
}

fn present(editor: &mut Editor, size: (u16, u16), locale: Locale) -> Terminal<TestBackend> {
    let mut terminal = Terminal::new(TestBackend::new(size.0, size.1)).unwrap();
    let theme = Theme::orchbee_light();
    let mut hits = HitMapBuilder::default();
    let mut presented = None;
    terminal
        .draw(|frame| {
            let area = frame.area();
            presented = super::super::render_settings_for_test(
                frame,
                area,
                editor.view().unwrap(),
                false,
                locale,
                &theme,
                &mut hits,
            )
            .into_presented();
        })
        .unwrap();
    editor.presented(presented.expect("the page fits"));
    terminal
}

/// The painted text without spaces, so a wide character's trailing cell does not split it.
fn text(buffer: &Buffer) -> String {
    buffer
        .content
        .iter()
        .map(|cell| cell.symbol())
        .collect::<String>()
        .replace(' ', "")
}

fn has(text: &str, needle: &str) -> bool {
    text.contains(&needle.replace(' ', ""))
}

#[test]
fn below_the_narrow_width_the_page_shows_one_column_at_a_time() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for (size, narrow) in [((120, 36), false), ((50, 20), true)] {
            let mut editor = Editor::default();
            let token = editor.open().unwrap();
            assert!(editor.loaded(token, &snapshot()));
            let first = paint(&mut editor, size, locale);
            let row = crate::native_settings::Row::Language.name(locale);
            let other = Category::Notifications.name(locale);
            assert!(has(&first, other), "{size:?}: categories show first:");
            assert_eq!(has(&first, row), !narrow, "{size:?}, {locale:?}");

            let View::Page(page) = editor.view().unwrap() else {
                panic!("the page is open");
            };
            let token = page.token();
            editor.control(token, Control::Category(Category::General));
            let rows = paint(&mut editor, size, locale);
            assert!(has(&rows, row), "{size:?}, {locale:?}");
            assert!(
                has(
                    &rows,
                    crate::native_settings::Row::Language.description(locale)
                ),
                "descriptions stay visible: {size:?}, {locale:?}"
            );
            assert_eq!(has(&rows, other), !narrow, "{size:?}, {locale:?}");
            let View::Page(page) = editor.view().unwrap() else {
                panic!("the page is open");
            };
            assert_eq!(page.narrow(), narrow);
            assert_eq!(
                page.pane(),
                if narrow { Pane::Rows } else { Pane::Categories }
            );
        }
    }
}

#[test]
fn a_viewport_below_the_page_minimum_is_not_presented() {
    let mut editor = Editor::default();
    let token = editor.open().unwrap();
    assert!(editor.loaded(token, &snapshot()));
    let mut terminal = Terminal::new(TestBackend::new(20, 6)).unwrap();
    let theme = Theme::orchbee_light();
    let mut hits = HitMapBuilder::default();
    terminal
        .draw(|frame| {
            let area = frame.area();
            assert!(matches!(
                super::super::render_settings_for_test(
                    frame,
                    area,
                    editor.view().unwrap(),
                    false,
                    Locale::EnUs,
                    &theme,
                    &mut hits,
                ),
                ModalPresentation::NotPresented
            ));
        })
        .unwrap();
}

/// Pasted controls and escape sequences never paint, and the cursor lands on a whole grapheme of
/// the projected text while the raw text stays exact.
#[test]
fn the_text_field_cursor_lands_on_whole_projected_graphemes() {
    for (raw, glyph, right_column, end_column) in [
        ("a\u{7}\u{301}", "a\u{301}", 0, 1),
        ("\u{2764}\x1b[0m\u{fe0f}", "\u{2764}\u{fe0f}", 0, 2),
        ("界Z", "界", 2, 3),
    ] {
        let mut editor = Editor::default();
        let token = editor.open().unwrap();
        assert!(editor.loaded(token, &snapshot()));
        present(&mut editor, (120, 36), Locale::EnUs);
        editor.edit(Edit::Select(Row::PrefixKey));
        present(&mut editor, (120, 36), Locale::EnUs);
        editor.edit(Edit::Activate);
        editor.paste(raw);
        for (edit, column) in [
            (Edit::Home, 0),
            (Edit::Adjust(true), right_column),
            (Edit::End, end_column),
        ] {
            editor.edit(edit);
            let mut terminal = present(&mut editor, (120, 36), Locale::EnUs);
            let buffer = terminal.backend().buffer();
            assert!(
                !buffer
                    .content
                    .iter()
                    .any(|cell| cell.symbol().contains('\u{1b}'))
            );
            let index = buffer
                .content
                .iter()
                .position(|cell| cell.symbol() == glyph)
                .expect("the whole projected grapheme is painted");
            let stride = usize::from(buffer.area.width);
            let origin = ratatui::layout::Position::new(
                u16::try_from(index % stride).unwrap(),
                u16::try_from(index / stride).unwrap(),
            );
            assert_eq!(
                terminal.get_cursor_position().unwrap(),
                ratatui::layout::Position::new(origin.x + column, origin.y),
                "cursor after {edit:?} for raw {raw:?}"
            );
            let View::Page(page) = editor.view().unwrap() else {
                panic!("the page is open");
            };
            assert_eq!(page.text().map(|(text, _)| text), Some(raw));
        }
    }
}

/// Every always-visible description fits its row in a dialog 100 columns wide inside, in both
/// locales, so the page shortens none of them there.
#[test]
fn every_description_fits_its_row_at_the_reference_width_in_both_locales() {
    let budget = super::description_width(100);
    for locale in [Locale::EnUs, Locale::ZhCn] {
        // A machine's page frames its rows as a category does.
        let pages = [Group::Machine, Group::MachineEnd];
        let groups = Category::all(true)
            .iter()
            .flat_map(|category| category.groups())
            .chain(&pages);
        for group in groups {
            // A wrapping description takes as many lines as it needs.
            if let Some(description) = group.description(locale)
                && !group.wraps()
            {
                assert!(
                    crate::terminal_text::display_width(description) <= budget + 2,
                    "{locale:?} {group:?}: {description}"
                );
            }
            for row in group.rows() {
                let description = row.description(locale);
                assert!(
                    crate::terminal_text::display_width(description) <= budget,
                    "{locale:?} {row:?} needs {} of {budget} cells: {description}",
                    crate::terminal_text::display_width(description)
                );
            }
        }
        for (update, check) in [
            (None, crate::update_status::UpdateCheck::Idle),
            (None, crate::update_status::UpdateCheck::Checking),
            (
                None,
                crate::update_status::UpdateCheck::Downloading {
                    version: "0.1.0-beta.26".to_owned(),
                    percent: 100,
                },
            ),
            (None, crate::update_status::UpdateCheck::Installing),
            (None, crate::update_status::UpdateCheck::UpToDate),
            (
                None,
                crate::update_status::UpdateCheck::Failed(crate::update_status::UpdatePhase::Check),
            ),
            (
                None,
                crate::update_status::UpdateCheck::Failed(
                    crate::update_status::UpdatePhase::Download,
                ),
            ),
            (
                None,
                crate::update_status::UpdateCheck::Failed(
                    crate::update_status::UpdatePhase::Install,
                ),
            ),
            (
                None,
                crate::update_status::UpdateCheck::Unavailable(
                    crate::update_status::CheckUnavailable::Development,
                ),
            ),
            (
                None,
                crate::update_status::UpdateCheck::Unavailable(
                    crate::update_status::CheckUnavailable::Session,
                ),
            ),
            (
                None,
                crate::update_status::UpdateCheck::Unavailable(
                    crate::update_status::CheckUnavailable::Installation,
                ),
            ),
            (
                Some("0.1.0-beta.16"),
                crate::update_status::UpdateCheck::Idle,
            ),
        ] {
            let description = locale.about_updates(update, &check);
            assert!(
                crate::terminal_text::display_width(&description) <= budget,
                "{locale:?} {update:?} {check:?} needs {} of {budget} cells: {description}",
                crate::terminal_text::display_width(&description)
            );
            // A run under way shows its stage whole, after the pending glyph, in the half of the
            // row its control may take.
            if check.running() {
                let stage = &locale.about_running(&check)[0];
                assert!(
                    crate::terminal_text::display_width(stage) + 2 <= budget / 2,
                    "{locale:?} {check:?}: {stage}"
                );
            }
        }
    }
}

/// A file that sets every key, with the values that show the rows other settings hide.
fn every_key_set() -> SettingsSnapshot {
    let values = UserSettingsValues {
        terminal_display_theme: TerminalDisplayAppearance::Custom,
        completion_reminder_mode: CompletionReminderMode::Always,
        ..Default::default()
    };
    let restore_keys = orchbee_user_settings::values::UserSettingsField::ALL
        .into_iter()
        .flat_map(|field| orchbee_user_settings::values::value_changes(&values, &values, &[field]));
    let mut snapshot = snapshot();
    snapshot.values =
        orchbee_user_settings::values::value_changes(&Default::default(), &values, &[])
            .into_iter()
            .filter_map(|change| match change {
                SettingChange::Set { key, value } => Some((
                    key,
                    Some(match value {
                        SettingValue::Boolean(value) => SettingScalar::Boolean(value),
                        SettingValue::Integer(value) => SettingScalar::Integer(value),
                        SettingValue::Text(value) => SettingScalar::Text(value),
                        SettingValue::Entries(_) => return None,
                    }),
                )),
                SettingChange::Restore { .. } => None,
            })
            .collect();
    // A current Server publishes these keys at their defaults too.
    snapshot
        .values
        .extend(["claude", "codex", "gemini", "opencode"].map(|agent| {
            (
                SettingPath::parse(&format!("agents.auto_allow.{agent}")).unwrap(),
                Some(SettingScalar::Boolean(false)),
            )
        }));
    snapshot.values.extend([
        (
            SettingPath::parse("terminal.confirm_close").unwrap(),
            Some(SettingScalar::Boolean(true)),
        ),
        (
            orchbee_workbench_protocol::SettingPath::parse("agents.quota_resume.enabled").unwrap(),
            Some(SettingScalar::Boolean(false)),
        ),
        (
            orchbee_workbench_protocol::SettingPath::parse("agents.quota_resume.prompt").unwrap(),
            Some(SettingScalar::Text("continue".into())),
        ),
    ]);
    snapshot.set = restore_keys
        .filter_map(|change| match change {
            SettingChange::Restore { key } => Some(key),
            SettingChange::Set { .. } => None,
        })
        .chain([SettingPath::parse("keys.prefix").unwrap()])
        .collect();
    snapshot
}

/// A window whose Settings dialog is the reference width of 100 columns inside: the overlay
/// margins and the frame take 6 of its columns.
const REFERENCE_WINDOW: (u16, u16) = (106, 40);

/// Every focused changed row offers its restore action without taking cells from its
/// description: at the reference width both are painted whole, in both locales. Theme lines
/// restore their list from its heading instead.
#[test]
fn the_restore_action_leaves_a_changed_rows_description_whole() {
    let snapshot = every_key_set();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for category in Category::all(true) {
            for row in category.groups().iter().flat_map(|group| group.rows()) {
                if matches!(row, Row::ThemeOption(_)) {
                    continue;
                }
                let mut editor = Editor::default();
                editor.show_unlisted();
                let token = editor.open().unwrap();
                assert!(editor.loaded(token, &snapshot));
                present(&mut editor, REFERENCE_WINDOW, locale);
                editor.edit(Edit::Select(row));
                let page = paint(&mut editor, REFERENCE_WINDOW, locale);
                let View::Page(view) = editor.view().unwrap() else {
                    panic!("the page is open");
                };
                if !view.changed(row) {
                    continue;
                }
                assert!(
                    has(&page, row.description(locale)),
                    "{locale:?} {row:?}: {page}"
                );
                assert!(
                    has(&page, &format!("[{}]", locale.settings_restore())),
                    "{locale:?} {row:?}: {page}"
                );
            }
        }
    }
}

/// A remote login reaches no browser, a route nobody sees at the desk: About then shows the whole
/// address of each page, beside a copy action where the clipboard can be reached.
#[test]
fn without_a_browser_about_shows_the_address_of_each_page() {
    for (route, copies) in [(PageRoute::Copy, 2), (PageRoute::Show, 0)] {
        let mut editor = Editor::new(true, true, route);
        editor.configure_desktop_app(true);
        let token = editor.open().unwrap();
        assert!(editor.loaded(token, &snapshot()));
        editor.edit(Edit::Select(Row::HintPage(OneTimeHint::Star)));
        let page = paint(&mut editor, (80, 24), Locale::EnUs);
        for hint in [OneTimeHint::DesktopApp, OneTimeHint::Star] {
            assert!(has(&page, hint.address()), "{route:?} {hint:?}");
        }
        assert_eq!(page.matches("CopyURL").count(), copies, "{route:?}");
    }
}
