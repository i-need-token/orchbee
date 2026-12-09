//! The Workspace row on the whole screen: its name with another machine's mark ending its first
//! line, its location with the changes on its second, and what a disconnected machine leaves of it.
//! Each screen these tests paint is kept as evidence when a review sets `ORCHBEE_TUI_CAPTURE_DIR`.
use super::*;
use crate::client_view::Modifiers;
use crate::machine_overview::Observation as MachineObservation;
use crate::machine_spaces::Git;
use crate::machines::{Draft, Profile, ProfileId};
use crate::terminal_input::{
    MouseAction, MouseButton, MouseEvent, TerminalInputPort, TerminalInputUnavailable,
};
use crate::tui_layout::SidebarWidth;
use crate::tui_pointer::{MotionObservability, PointerState};
use crate::tui_theme::ColorLevel;
use orchbee_machine_protocol::hub::MachineStateName;
use ratatui::buffer::Buffer;

struct Port;
impl TerminalInputPort for Port {
    fn forward(&mut self, _: &[u8]) -> Result<(), TerminalInputUnavailable> {
        panic!("the sidebar must not forward terminal input")
    }
}

const HEIGHT: u16 = 40;
const LOCAL_NAME: &str = "payments-reconciliation";
const LOCAL_BRANCH: &str = "feature/ledger-export-and-reconciliation";
const REMOTE_NAME: &str = "checkout-redesign";
const REMOTE_MACHINE: &str = "buildhost-2";

/// One Workspace of the fixture: its name, the saved machine it runs on by number, and its Git
/// facts.
struct Place {
    name: &'static str,
    machine: Option<u64>,
    git: Option<Git>,
}

fn git(branch: &str, [added, removed, ahead, behind]: [u32; 4]) -> Option<Git> {
    Some(Git {
        branch: Some(branch.into()),
        divergence: Some(GitDivergence { ahead, behind }),
        changes: Some(GitChanges { added, removed }),
    })
}

/// A Client on the default theme whose sidebar lists one Project of Workspaces: on this computer,
/// on an online machine, on a disconnected one and on one making its first connection; expanded and
/// folded with one Agent or several; named after their branch, outside Git, and with changes too
/// wide to share a narrow line. The first Workspace is current, which admits every row's close.
fn shop(level: ColorLevel) -> ClientView {
    use PanelAgentState::*;
    let places = [
        Place {
            name: LOCAL_NAME,
            machine: None,
            git: git(LOCAL_BRANCH, [1234, 56, 7, 8]),
        },
        Place {
            name: REMOTE_NAME,
            machine: Some(1),
            git: git("feature/checkout-redesign", [140, 0, 0, 4]),
        },
        Place {
            name: "web",
            machine: Some(2),
            git: git("main", [5, 5, 1, 1]),
        },
        Place {
            name: "docs",
            machine: Some(3),
            git: git("main", [0; 4]),
        },
        Place {
            name: "main",
            machine: None,
            git: git("main", [0; 4]),
        },
        Place {
            name: "notes",
            machine: None,
            git: Some(Git {
                branch: None,
                divergence: None,
                changes: None,
            }),
        },
    ];
    let machines = [
        (1, REMOTE_MACHINE, MachineStateName::Online),
        (2, "devbox", MachineStateName::Offline),
        (3, "mini", MachineStateName::Connecting),
    ];
    let mut view = view(120, HEIGHT);
    view.configure_color_level(level);
    view.configure_theme(crate::tui_theme::ThemeName::default());
    let profiles: Vec<_> = machines
        .iter()
        .map(|(number, label, _)| {
            Profile::new(
                ProfileId::parse(&id(*number)).unwrap(),
                Draft::parse(label, "example.invalid", "default").unwrap(),
            )
        })
        .collect();
    view.machines.replace(&profiles);
    let states: Vec<_> = machines
        .iter()
        .map(|(number, _, state)| {
            (
                ProfileId::parse(&id(*number)).unwrap(),
                MachineObservation::State(*state),
            )
        })
        .collect();
    view.machines.observe(&states);
    let session = SessionId::parse(&id(1)).unwrap();
    let rows: Vec<_> = places
        .iter()
        .zip(0..)
        .map(|(place, n)| crate::machine_spaces::Row {
            terminal_directory: None,
            project_id: Some(WorkbenchProjectId::parse(&id(70)).unwrap()),
            target: ClientContextTarget {
                session_id: session.clone(),
                location: ClientContextLocation::Workspace {
                    workspace_id: WorkbenchWorkspaceId::parse(&id(80 + n)).unwrap(),
                    terminal_context_id: WorkbenchTerminalContextId::parse(&id(90 + n)).unwrap(),
                },
            },
            label: Some(place.name.into()),
            tokens: MetadataTokens::new(Default::default()).unwrap(),
            directory: Some(Directory {
                directory_id: WorkbenchDirectoryId::parse(&id(200 + n)).unwrap(),
                worker_id: WorkerId::parse(&id(201)).unwrap(),
                path: WorkbenchDirectoryPath::parse("C:/code/shop").unwrap(),
                machine: place
                    .machine
                    .map(|number| WorkbenchMachineId::parse(&id(number)).unwrap()),
            }),
            git_stale: false,
            held: None,
            git: place.git.clone(),
        })
        .collect();
    view.machines.observe_local(
        rows.iter()
            .map(|r| NavigationContext {
                target: r.target.clone(),
                project_id: r.project_id.clone(),
                project: Some("Shop".into()),
                workspace: r.label.clone(),
            })
            .collect(),
    );
    view.machines.observe_spaces(vec![(
        Choice::Local,
        crate::machine_spaces::checkpoint::Observation::Ready(std::sync::Arc::new(
            crate::machine_spaces::Checkpoint {
                session_id: session,
                revision: WorkbenchRevision::new(1),
                metadata_revision: WorkbenchRevision::new(2),
                git_requested: true,
                known_git: Vec::new().into(),
                projects: vec![crate::machine_spaces::ProjectSummary {
                    project_id: WorkbenchProjectId::parse(&id(70)).unwrap(),
                    label: "Shop".into(),
                }]
                .into(),
                rows: rows.into(),
            },
        )),
    )]);
    let targets: Vec<_> = view
        .machines
        .space_rows()
        .iter()
        .map(|row| row.sidebar_target().unwrap())
        .collect();
    let mut agents = Vec::new();
    for (index, states) in [
        (0, &[Idle][..]),
        (1, &[Working, Done, Blocked][..]),
        (2, &[Error][..]),
    ] {
        let SidebarTarget::Context { target, .. } = &targets[index] else {
            unreachable!()
        };
        for state in states {
            let mut agent = agent_for(target.clone(), 30 + agents.len() as u64);
            agent.state = *state;
            agents.push(agent);
        }
    }
    view.machines.observe_agents(vec![(
        Choice::Local,
        crate::machine_agents::Observation::Ready(crate::machine_agents::test_support::checkpoint(
            agents,
        )),
    )]);
    for workspace in &targets[1..=2] {
        assert!(view.machines.sidebar_context_agents_expanded(workspace));
        assert!(view.machines.toggle_sidebar_context_agents(workspace));
    }
    let SidebarTarget::Context { target, .. } = &targets[0] else {
        unreachable!()
    };
    view.machines
        .observe_focus(Choice::Local, Some(target.clone()), None);
    view
}

/// The whole screen with the sidebar `columns` wide and the pointer resting at `pointer`, once the
/// frame before it published its targets.
fn screen(
    view: &mut ClientView,
    locale: Locale,
    columns: u16,
    pointer: Option<(u16, u16)>,
    capture: Option<&str>,
) -> Buffer {
    let current = view.machines.sidebar_width();
    let next = SidebarWidth::new(columns).unwrap();
    if current != next {
        assert!(view.machines.set_sidebar_width(current, next));
    }
    let theme = view.configured_theme().unwrap();
    let paint = |view: &ClientView, projection| {
        let mut terminal = Terminal::new(TestBackend::new(120, HEIGHT)).unwrap();
        let mut hits = HitMapBuilder::with_pointer(projection);
        terminal
            .draw(|frame| {
                render_terminal_shell(frame, view, locale, None, &theme, &mut hits);
            })
            .unwrap();
        (terminal, hits.finish())
    };
    let (mut terminal, hits) = paint(view, Default::default());
    if let Some((column, row)) = pointer {
        let mut state = PointerState::default();
        state.set_capture(true);
        state.set_motion_observability(MotionObservability::AnyMotion);
        state.publish(hits);
        state.event(
            view,
            &mut Port,
            std::time::Instant::now(),
            MouseEvent {
                action: MouseAction::Motion,
                button: MouseButton::None,
                mods: Modifiers::NONE,
                column,
                row,
            },
        );
        terminal = paint(view, state.projection()).0;
    }
    if let Some(name) = capture {
        crate::tui_render::test_capture::capture_screen(&mut terminal, name, locale, &theme);
    }
    terminal.backend().buffer().clone()
}

/// The sidebar's cells on line `y` before its edge, each painted symbol once with its column.
fn cells(buffer: &Buffer, columns: u16, y: u16) -> Vec<(u16, String)> {
    let mut cells = Vec::new();
    let mut x = 0;
    while x < columns - 1 {
        let symbol = buffer[(x, y)].symbol();
        cells.push((x, symbol.to_owned()));
        x += display_width(symbol).max(1) as u16;
    }
    cells
}

fn line(buffer: &Buffer, columns: u16, y: u16) -> String {
    cells(buffer, columns, y)
        .into_iter()
        .map(|(_, symbol)| symbol)
        .collect()
}

/// The first sidebar line whose text after its lead glyph starts with `start`.
fn row_of(buffer: &Buffer, columns: u16, start: &str) -> u16 {
    (0..HEIGHT)
        .find(|&y| {
            let words = line(buffer, columns, y);
            let mut words = words.split_whitespace();
            words.next();
            words.next().is_some_and(|word| word.starts_with(start))
        })
        .unwrap_or_else(|| {
            let lines: Vec<_> = (0..HEIGHT).map(|y| line(buffer, columns, y)).collect();
            panic!("no row {start}: {lines:#?}")
        })
}

/// A Workspace's first line read as its lead glyph's column, its name's cells, and the text that
/// ends it; the fixture's names are single words.
struct First {
    lead: u16,
    name: Vec<(u16, String)>,
    end: String,
}

fn first(buffer: &Buffer, columns: u16, y: u16) -> First {
    let painted: Vec<_> = cells(buffer, columns, y)
        .into_iter()
        .skip_while(|(_, symbol)| symbol.trim().is_empty())
        .collect();
    let lead = painted[0].0;
    let rest: Vec<_> = painted[1..]
        .iter()
        .skip_while(|(_, symbol)| symbol.trim().is_empty())
        .cloned()
        .collect();
    let gap = rest
        .iter()
        .position(|(_, symbol)| symbol.trim().is_empty())
        .unwrap_or(rest.len());
    let end = rest[gap..]
        .iter()
        .map(|(_, symbol)| symbol.as_str())
        .collect::<String>()
        .trim()
        .to_owned();
    First {
        lead,
        name: rest[..gap].to_vec(),
        end,
    }
}

/// Whether a painted cell carries `role`'s color and every modifier the role adds.
fn reads_as(cell: &ratatui::buffer::Cell, theme: &Theme, role: Role) -> bool {
    let style = theme.style(role);
    style.fg.is_none_or(|fg| cell.fg == fg) && cell.modifier.contains(style.add_modifier)
}

fn text_of(cells: &[(u16, String)]) -> String {
    cells.iter().map(|(_, symbol)| symbol.as_str()).collect()
}

#[test]
fn another_machines_mark_gives_way_before_the_name_and_close_takes_its_place_without_moving_it() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let mut view = shop(ColorLevel::Truecolor);
        let theme = view.configured_theme().unwrap();
        let mut name_cut = false;
        for columns in (SidebarWidth::MINIMUM..=48).rev() {
            let capture = [30, SidebarWidth::MINIMUM].contains(&columns).then(|| {
                format!(
                    "workspace-rows-{}-{columns}",
                    crate::localization::locale_name(locale).to_ascii_lowercase()
                )
            });
            let rest = screen(&mut view, locale, columns, None, capture.as_deref());
            let y = row_of(&rest, columns, &REMOTE_NAME[..4]);
            let at_rest = first(&rest, columns, y);
            let name = text_of(&at_rest.name);
            let machine = at_rest
                .end
                .strip_prefix('@')
                .unwrap_or_else(|| panic!("{columns}: {}", at_rest.end));
            // The mark keeps `@`, the machine name's start and its last three cells.
            assert!(machine.ends_with("t-2"), "{columns}: {machine}");
            assert!(machine.starts_with('b') || machine.starts_with(theme.glyphs.ellipsis));
            if name != REMOTE_NAME {
                name_cut = true;
                assert!(name.ends_with(theme.glyphs.ellipsis), "{columns}: {name}");
                // The Workspace's name is cut only once the mark gave way.
                assert!(display_width(machine) <= 8, "{columns}: {machine}");
            } else {
                assert!(!name_cut, "{columns}: a wider sidebar cut the name");
            }
            // The lead glyph and the machine's name share that machine's color.
            let lead = &rest[(at_rest.lead, y)];
            assert_eq!(lead.symbol(), theme.glyphs.workspace_remote);
            let mark_end = (0..columns - 1)
                .rev()
                .find(|&x| !rest[(x, y)].symbol().trim().is_empty())
                .unwrap();
            assert_eq!(lead.fg, rest[(mark_end, y)].fg, "{columns}");
            assert_ne!(lead.fg, rest[(at_rest.name[0].0, y)].fg, "{columns}");

            // Under the pointer close takes the mark's place, the name stays where and as it was,
            // and the Workspace's fold chevron takes its glyph's place.
            let capture = capture.map(|name| format!("{name}-pointer"));
            let pointed = screen(
                &mut view,
                locale,
                columns,
                Some((at_rest.name[0].0, y)),
                capture.as_deref(),
            );
            let under = first(&pointed, columns, y);
            assert_eq!(under.name, at_rest.name, "{columns}");
            assert_eq!(under.end, "[x]", "{columns}");
            assert_eq!(
                pointed[(at_rest.lead, y)].symbol(),
                theme.glyphs.disclosure_closed
            );

            // So does a long name on this computer, which writes no mark at all.
            let y = row_of(&rest, columns, &LOCAL_NAME[..4]);
            let at_rest = first(&rest, columns, y);
            assert!(!line(&rest, columns, y).contains('@'));
            let pointed = screen(
                &mut view,
                locale,
                columns,
                Some((at_rest.name[0].0, y)),
                None,
            );
            let under = first(&pointed, columns, y);
            assert_eq!(under.name, at_rest.name, "{columns}");
            assert_eq!(under.end, "[x]", "{columns}");
        }
        assert!(name_cut, "the narrowest sidebar must cut the name");
    }
}

#[test]
fn the_location_line_always_shows_with_whole_changes_and_a_disconnected_machine_says_so_there() {
    for (level, locale) in [
        (ColorLevel::Truecolor, Locale::EnUs),
        (ColorLevel::Truecolor, Locale::ZhCn),
        (ColorLevel::Monochrome, Locale::EnUs),
    ] {
        let mut view = shop(level);
        let theme = view.configured_theme().unwrap();
        for columns in [30, SidebarWidth::MINIMUM] {
            let capture = (level == ColorLevel::Monochrome && columns == 30)
                .then_some("workspace-rows-en-us-30-monochrome");
            let buffer = screen(&mut view, locale, columns, None, capture);
            let second = |name: &str| {
                let y = row_of(&buffer, columns, name) + 1;
                (y, line(&buffer, columns, y).trim().to_owned())
            };
            // The branch shows even where it repeats the Workspace's name, a folder outside Git
            // names itself, and a count shows only when it is not zero.
            assert_eq!(second("main").1, "main");
            assert_eq!(second("notes").1, "shop");
            assert_eq!(second("docs").1, "main");
            // The changes never shrink: the branch gives way.
            let changes = format!(
                "+1234 {}56 {}7 {}8",
                theme.glyphs.git_removed, theme.glyphs.git_ahead, theme.glyphs.git_behind
            );
            let (_, local) = second(&LOCAL_NAME[..4]);
            let branch = local
                .strip_suffix(&changes)
                .unwrap_or_else(|| panic!("{columns}: {local}"))
                .trim_end();
            let kept = branch.strip_suffix(theme.glyphs.ellipsis).unwrap_or(branch);
            assert!(
                !kept.is_empty() && LOCAL_BRANCH.starts_with(kept),
                "{local}"
            );
            assert_ne!(
                branch, LOCAL_BRANCH,
                "{columns}: the sidebar is too narrow for both"
            );
            let (_, remote) = second(&REMOTE_NAME[..4]);
            assert!(remote.ends_with(&format!("+140 {}4", theme.glyphs.git_behind)));

            // A disconnected machine's Workspace says so where its changes would be, and mutes all
            // but that word, its lead glyph and its mark.
            let word = locale.machine_picker_text("disconnected");
            let y = row_of(&buffer, columns, "web");
            let (below, location) = second("web");
            assert!(location.starts_with("main"), "{location}");
            assert!(location.ends_with(word), "{location}");
            assert!(!location.contains('+'), "{location}");
            let row = first(&buffer, columns, y);
            let lead = &buffer[(row.lead, y)];
            assert_eq!(lead.symbol(), theme.glyphs.workspace_disconnected);
            assert!(reads_as(lead, &theme, Role::StatusWarning));
            assert!(row.name.iter().all(|(x, _)| reads_as(
                &buffer[(*x, y)],
                &theme,
                Role::TextMuted
            )));
            assert_eq!(row.end, "@devbox");
            let below = cells(&buffer, columns, below);
            let painted: Vec<_> = below
                .iter()
                .filter(|(_, symbol)| !symbol.trim().is_empty())
                .collect();
            let word_cells = word.chars().count();
            let (branch, said) = painted.split_at(painted.len() - word_cells);
            assert!(branch.iter().all(|(x, _)| reads_as(
                &buffer[(*x, y + 1)],
                &theme,
                Role::TextMuted
            )));
            assert!(said.iter().all(|(x, _)| reads_as(
                &buffer[(*x, y + 1)],
                &theme,
                Role::StatusWarning
            )));
            // The machine's name keeps its color; `@` is as plain as on any row.
            if level == ColorLevel::Truecolor {
                let machine = row.name.last().unwrap().0 + 1..columns - 1;
                assert!(
                    machine
                        .filter(|x| !matches!(buffer[(*x, y)].symbol(), " " | "@"))
                        .all(|x| !reads_as(&buffer[(x, y)], &theme, Role::TextMuted)),
                    "the mark keeps its color"
                );
            }

            // A first connection in progress is not a disconnection.
            let y = row_of(&buffer, columns, "docs");
            assert_eq!(
                buffer[(first(&buffer, columns, y).lead, y)].symbol(),
                theme.glyphs.workspace_remote
            );
        }
    }
}
