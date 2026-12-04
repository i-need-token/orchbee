//! Closing a Tab or Panel of a real PowerShell: the CLI, Server, Worker and Zig Host under test and
//! a TUI Client running in a terminal of a second Session, driven like a person does. A shell at its
//! prompt closes without a confirmation from every route; a program running in it still asks, also
//! in a Tab this Client has no viewer of and in a Presentation it does not show. A set of such Tabs
//! closes unasked, and one running program among them makes the whole set ask once.
#![cfg(windows)]

#[allow(dead_code)]
#[path = "support/windows_tui_session.rs"]
mod session;

use serde_json::Value;
use session::{Control, Fixture, Tui, system_program};
use std::{
    thread,
    time::{Duration, Instant},
};

const COLUMNS: u16 = 112;
const ROWS: u16 = 32;
const TAB_DIALOG: &str = "Close Tab?";
const PANEL_DIALOG: &str = "Close Panel?";
const SET_DIALOG: &str = "Close 3 Tabs?";
const CLOSE_OTHERS: &str = "Close 3 other Tabs";
/// The notices of a set that stopped short: a definite failure, or an unknown outcome.
const SET_STOPPED: &str = "Couldn't close all the Tabs.";
const OUTCOME_UNKNOWN: &str = "Not sure it finished.";
/// How long a pointer button stays down.
const HOLD: Duration = Duration::from_millis(80);
/// Bounds how long a shell, a program's output or a close may take to show.
const LANDING: Duration = Duration::from_secs(20);
const POLL: Duration = Duration::from_millis(50);
/// How long a close that already failed `LANDING` is watched for evidence. With `LANDING`, it
/// outlasts the Client's 50-second bound on one close exchange, so a request still waiting on its
/// answer shows how it ends.
const AFTERMATH: Duration = Duration::from_secs(40);
/// How many distinct bottom rows a failed wait reports, the first ones it read.
const BOTTOM_ROWS_KEPT: usize = 16;
/// Outlasts a shell's return to its prompt after what it printed last.
const PROMPT_RETURN: Duration = Duration::from_secs(2);
const CLOSE_TAB: &[u8] = b"\x02x";
const CLOSE_PANEL: &[u8] = b"\x02X";
const FOLLOWED: &str = "followed";

struct Driver {
    fixture: Fixture,
    tui: Tui,
    control: Control,
}

impl Driver {
    /// One Workspace of one idle PowerShell, and the TUI Client with its host terminal focused.
    fn start(prefix: &'static str, label: &str) -> (Self, String) {
        let fixture = Fixture::new(prefix, &[]);
        let panel = fixture.workspace(label);
        let tui = fixture.start_tui(COLUMNS, ROWS);
        fixture.settle_ready(&tui.client);
        let mut control = Control::hold(&fixture, &tui.terminal, COLUMNS, ROWS);
        control.input(b"\x1b[I");
        let driver = Self {
            fixture,
            tui,
            control,
        };
        driver.await_screen("the first prompt", |screen| screen.contains("PS "));
        (driver, panel)
    }

    fn screen(&self) -> String {
        self.fixture.screen(&self.tui.terminal)
    }

    /// The screen once two reads a poll apart agree. Until a redraw presents, the Client drops
    /// pointer events rather than resolve them against the frame it replaces, so a gesture waits
    /// for the frame it aims at to stand.
    fn settled_screen(&self) -> String {
        let deadline = Instant::now() + LANDING;
        let mut last = self.screen();
        loop {
            thread::sleep(POLL);
            let screen = self.screen();
            if screen == last {
                return screen;
            }
            assert!(
                Instant::now() < deadline,
                "the screen never settled:\n{screen}"
            );
            last = screen;
        }
    }

    /// Adds a background Tab whose shell starts with the isolated environment.
    fn tab(&self, workspace: &str, label: &str) -> String {
        let environment = self.fixture.terminal_environment();
        let mut words = vec!["tab", "create", "--workspace", workspace, "--label", label];
        words.extend(environment.iter().map(String::as_str));
        let created = self.fixture.run(&words);
        assert_eq!(created.code, Some(0), "{created}");
        self.await_screen(label, |screen| {
            screen.lines().next().unwrap().contains(label)
        });
        created.document["result"]["panelId"]
            .as_str()
            .unwrap()
            .to_owned()
    }

    fn await_screen(&self, what: &str, done: impl Fn(&str) -> bool) -> String {
        let deadline = Instant::now() + LANDING;
        let mut bottom_rows = Vec::new();
        loop {
            let screen = self.screen();
            if done(&screen) {
                return screen;
            }
            keep_bottom_row(&mut bottom_rows, &screen);
            if Instant::now() >= deadline {
                self.report_unseen(what, &screen, &bottom_rows);
            }
            thread::sleep(POLL);
        }
    }

    /// Fails a wait that missed `LANDING`, with what tells input the Client refused from a frame it
    /// did not redraw: each bottom row the wait read, where a notice shows, the Client's view, and
    /// what the selected pane's terminal holds, read past the Client.
    fn report_unseen(&self, what: &str, screen: &str, bottom_rows: &[String]) -> ! {
        let view = self.fixture.client(&self.tui.client);
        let terminal = view["view"]["selection"]["panelId"].as_str().map_or_else(
            || "no selected pane".to_owned(),
            |panel| {
                let read = self
                    .fixture
                    .run(&["terminal", "read", "--panel", panel, "--source", "visible"]);
                read.document["result"]["content"]["text"]
                    .as_str()
                    .map_or_else(|| read.to_string(), str::to_owned)
            },
        );
        panic!(
            "never saw {what}:\n{screen}\nBottom rows read meanwhile: {bottom_rows:#?}\n\
             Client: {view}\nThe selected pane's terminal:\n{terminal}"
        );
    }

    fn pointer(&mut self, code: u8, column: usize, row: usize) {
        self.control
            .input(format!("\x1b[<{code};{column};{row}M").as_bytes());
    }

    fn click(&mut self, column: usize, row: usize) {
        self.settled_screen();
        self.pointer(35, column, row);
        self.pointer(0, column, row);
        thread::sleep(HOLD);
        self.control
            .input(format!("\x1b[<0;{column};{row}m").as_bytes());
    }

    /// Clicks the `[x]` of the Tab named `label`, resting on it first as a person does: a
    /// background Tab reveals its button only under the pointer. Returns the clicked cell.
    fn click_close_button(&mut self, label: &str) -> (usize, usize) {
        let screen = self.settled_screen();
        let strip = screen.lines().next().unwrap().to_owned();
        let start = strip
            .find(label)
            .unwrap_or_else(|| panic!("no Tab {label}:\n{screen}"));
        let hover = strip[..start].chars().count() + 1;
        self.pointer(35, hover, 1);
        let revealed = format!("{label} [x]");
        let screen = self.await_screen(&revealed, |screen| {
            screen.lines().next().unwrap().contains(&revealed)
        });
        let strip = screen.lines().next().unwrap();
        let button = strip.find(&revealed).unwrap() + label.len() + 1;
        // The middle of the three cells, in one-based columns.
        let column = strip[..button].chars().count() + 2;
        self.click(column, 1);
        (column, 1)
    }

    /// Types a line into the focused terminal and waits for what it prints: one more `printed` than
    /// the screen held before, so the output of an earlier line never stands in for it.
    fn run_in_focus(&mut self, line: &str, printed: &str) {
        let before = self.screen().matches(printed).count();
        self.control.input(line.as_bytes());
        self.control.input(b"\r");
        self.await_screen(printed, |screen| screen.matches(printed).count() > before);
    }

    /// Interrupts the focused `ping -t` and waits for its shell's next prompt. PowerShell drops
    /// what is typed between Ctrl+C and that prompt, also in a bare ConPTY with nothing between,
    /// so a person types after it.
    fn interrupt_ping(&mut self) {
        self.control.input(b"\x03");
        self.await_screen("the prompt after the interrupt", |screen| {
            screen
                .split_once("Control-C")
                .is_some_and(|(_, after)| after.contains("PS "))
        });
    }

    /// The close must end in `gone` without its confirmation ever being presented. A presented
    /// confirmation stays until it is answered, so polling cannot miss one. `clicked` names the
    /// cell a pointer route clicked.
    fn assert_closes_without_asking(
        &mut self,
        what: &str,
        dialog: &str,
        gone: impl Fn(&str) -> bool,
        clicked: Option<(usize, usize)>,
    ) {
        let deadline = Instant::now() + LANDING;
        let mut bottom_rows = Vec::new();
        loop {
            let screen = self.screen();
            assert!(
                !screen.contains(dialog),
                "{what} presented its confirmation:\n{screen}"
            );
            assert!(
                !screen.contains("Closing Tabs"),
                "{what} counted one Tab as a set:\n{screen}"
            );
            if gone(&screen) {
                return;
            }
            keep_bottom_row(&mut bottom_rows, &screen);
            if Instant::now() >= deadline {
                self.report_unclosed(what, dialog, &gone, &screen, &bottom_rows, clicked);
            }
            thread::sleep(POLL);
        }
    }

    /// Fails a close that missed `LANDING`, with what tells a lost request from a slow one: each
    /// bottom row read meanwhile, where a notice shows, the Client's view, the Server's Workbench,
    /// and how the close went on once it had failed. A pointer route that stayed open is clicked
    /// once more, which tells a click the Client dropped from a close it cannot make.
    fn report_unclosed(
        &mut self,
        what: &str,
        dialog: &str,
        gone: &impl Fn(&str) -> bool,
        screen: &str,
        bottom_rows: &[String],
        clicked: Option<(usize, usize)>,
    ) -> ! {
        let view = self.fixture.client(&self.tui.client);
        let snapshot = self.fixture.run(&["api", "snapshot"]).document;
        // Whether the close is still open after `bound`, and how it went on.
        let ending = |driver: &Self, bound: Duration| {
            let started = Instant::now();
            loop {
                let later = driver.screen();
                if gone(&later) {
                    break (false, format!("it closed {:?} later", started.elapsed()));
                }
                if later.contains(dialog) {
                    let presented = started.elapsed();
                    break (
                        false,
                        format!("it presented its confirmation {presented:?} later"),
                    );
                }
                if started.elapsed() >= bound {
                    break (true, format!("it was still open {bound:?} later:\n{later}"));
                }
                thread::sleep(POLL);
            }
        };
        let (open, afterwards) = ending(self, AFTERMATH);
        let again = match clicked {
            Some((column, row)) if open => {
                self.click(column, row);
                format!("\nclicked again, {}", ending(self, LANDING).1)
            }
            _ => String::new(),
        };
        panic!(
            "{what} never closed:\n{screen}\nBottom rows read meanwhile: {bottom_rows:#?}\n\
             then {afterwards}{again}\nClient: {view}\nServer: {snapshot}"
        );
    }

    /// The close must present its confirmation; the answer here keeps the target.
    fn assert_asks_and_cancel(&mut self, what: &str, dialog: &str) {
        self.await_screen(&format!("the confirmation of {what}"), |screen| {
            screen.contains(dialog)
        });
        self.control.input(b"\x1b");
        self.await_screen("the cancelled confirmation", |screen| {
            !screen.contains(dialog)
        });
    }

    /// The Column of the Tab named `label`, one-based.
    fn tab_column(&self, label: &str) -> usize {
        let screen = self.settled_screen();
        let strip = screen.lines().next().unwrap();
        let start = strip
            .find(label)
            .unwrap_or_else(|| panic!("no Tab {label}:\n{screen}"));
        strip[..start].chars().count() + 1
    }

    /// Opens the menu of the Tab named `label` and clicks its row that shows `row_text`.
    fn choose_in_tab_menu(&mut self, label: &str, row_text: &str) {
        let column = self.tab_column(label);
        self.pointer(35, column, 1);
        self.pointer(2, column, 1);
        thread::sleep(HOLD);
        self.control
            .input(format!("\x1b[<2;{column};1m").as_bytes());
        let screen = self.await_screen(row_text, |screen| screen.contains(row_text));
        let (row, column) = screen
            .lines()
            .enumerate()
            .find_map(|(index, line)| {
                let start = line.find(row_text)?;
                Some((index + 1, line[..start].chars().count() + 2))
            })
            .unwrap();
        self.click(column, row);
    }

    /// The Workspace's Tabs, as the Server holds them.
    fn tabs(&self, workspace: &str) -> Vec<Value> {
        let read = self.fixture.run(&["api", "snapshot"]);
        assert_eq!(read.code, Some(0), "{read}");
        let snapshot = &read.document["result"]["snapshot"];
        let context = snapshot["navigation"]["workspaces"]
            .as_array()
            .unwrap()
            .iter()
            .find(|listed| listed["label"] == workspace)
            .unwrap_or_else(|| panic!("no Workspace {workspace}: {snapshot}"))["terminalContextId"]
            .clone();
        snapshot["terminalContexts"]
            .as_array()
            .unwrap()
            .iter()
            .find(|listed| listed["terminalContextId"] == context)
            .unwrap_or_else(|| panic!("no context {context}: {snapshot}"))["tabs"]
            .as_array()
            .unwrap()
            .clone()
    }

    /// The labels of the Workspace's Tabs, as the Server holds them.
    fn tab_labels(&self, workspace: &str) -> Vec<String> {
        self.tabs(workspace)
            .iter()
            .map(|tab| tab["label"].as_str().unwrap_or_default().to_owned())
            .collect()
    }

    /// Waits until this Client selects the Workspace's Tab named `label`.
    fn await_selected(&self, workspace: &str, label: &str) {
        let tab = self
            .tabs(workspace)
            .into_iter()
            .find(|tab| tab["label"] == label)
            .unwrap_or_else(|| panic!("no Tab {label} in {workspace}"))["tabId"]
            .clone();
        let deadline = Instant::now() + LANDING;
        loop {
            let selection = self.fixture.client(&self.tui.client)["view"]["selection"].clone();
            if selection["tabId"] == tab {
                return;
            }
            assert!(
                Instant::now() < deadline,
                "the selection never reached {label}: {selection}"
            );
            thread::sleep(POLL);
        }
    }

    /// Waits until the Server follows the Workspace's first terminal to `directory`.
    fn await_followed(&self, workspace: &str, directory: &str) {
        let deadline = Instant::now() + LANDING;
        loop {
            let read = self.fixture.run(&["api", "snapshot"]);
            assert_eq!(read.code, Some(0), "{read}");
            let snapshot = &read.document["result"]["snapshot"];
            let followed = snapshot["navigation"]["workspaces"]
                .as_array()
                .unwrap()
                .iter()
                .find(|listed| listed["label"] == workspace)
                .and_then(|listed| listed["terminalDirectory"].as_str())
                .is_some_and(|path| self.fixture.is_directory(path, directory));
            if followed {
                return;
            }
            assert!(
                Instant::now() < deadline,
                "the first terminal never reached {}: {snapshot}",
                self.fixture.path(directory)
            );
            thread::sleep(POLL);
        }
    }

    /// A Workspace of four Tabs whose first terminal stands apart from the others, so closing it
    /// makes the Server follow the next terminal while the sequence runs.
    fn start_with_first_terminal_apart(prefix: &'static str) -> Self {
        let fixture = Fixture::new(prefix, &["elsewhere"]);
        let panel = fixture.workspace(FOLLOWED);
        assert!(!panel.is_empty());
        let tui = fixture.start_tui(COLUMNS, ROWS);
        fixture.settle_ready(&tui.client);
        let mut control = Control::hold(&fixture, &tui.terminal, COLUMNS, ROWS);
        control.input(b"\x1b[I");
        let mut driver = Self {
            fixture,
            tui,
            control,
        };
        driver.await_screen("the first prompt", |screen| screen.contains("PS "));
        for label in ["second", "third", "fourth"] {
            driver.tab(FOLLOWED, label);
        }
        // Let every shell reach its prompt; the selected one already shows it.
        thread::sleep(Duration::from_secs(5));
        let elsewhere = driver.fixture.path("elsewhere");
        driver.run_in_focus(&format!("cd '{elsewhere}'"), "elsewhere>");
        driver.await_followed(FOLLOWED, "elsewhere");
        driver
    }

    /// Closes the other Tabs of `second` from its menu. Every one of them sits at its prompt, so
    /// the set closes them without asking.
    fn close_others_of_second_completes(&mut self) {
        self.choose_in_tab_menu("second", CLOSE_OTHERS);
        self.await_set_finished();
    }

    /// Requires the running set to close every other Tab of `second` without presenting a
    /// confirmation or ever reporting that it stopped, and the selection to land on `second`, the
    /// one Tab left outside the set. A finished set adds no notice: its Tabs leaving the strip and
    /// the Server's Workspace show it.
    fn await_set_finished(&self) {
        let deadline = Instant::now() + LANDING;
        loop {
            let screen = self.screen();
            for dialog in [SET_DIALOG, TAB_DIALOG] {
                assert!(
                    !screen.contains(dialog),
                    "the set presented {dialog}:\n{screen}"
                );
            }
            for stopped in [SET_STOPPED, OUTCOME_UNKNOWN] {
                assert!(
                    !screen.contains(stopped),
                    "the set stopped partway:\n{screen}"
                );
            }
            let strip = screen.lines().next().unwrap_or_default();
            if !strip.contains("third")
                && !strip.contains("fourth")
                && self.tab_labels(FOLLOWED) == ["second"]
            {
                break;
            }
            assert!(
                Instant::now() < deadline,
                "the set never finished:\n{screen}"
            );
            thread::sleep(POLL);
        }
        self.await_selected(FOLLOWED, "second");
    }

    fn finish(self) {
        self.control.release();
    }
}

/// Keeps the TUI's bottom row, where a notice shows, when it differs from the last one kept.
fn keep_bottom_row(rows: &mut Vec<String>, screen: &str) {
    let bottom = screen.lines().last().unwrap_or_default().trim_end();
    if rows.last().map(String::as_str) != Some(bottom) && rows.len() < BOTTOM_ROWS_KEPT {
        rows.push(bottom.to_owned());
    }
}

fn strip_lacks(label: &'static str) -> impl Fn(&str) -> bool {
    move |screen| !screen.lines().next().unwrap().contains(label)
}

/// The retest's report: Tab 2's menu with Tab 4 selected. The set closes the first terminal and
/// then the other two, and the selection moves back to Tab 2.
#[test]
fn closing_the_other_tabs_finishes_when_the_first_terminal_is_among_them() {
    let mut driver = Driver::start_with_first_terminal_apart("orchbee-set-first-");
    let fourth = driver.tab_column("fourth");
    driver.click(fourth, 1);
    // The pointer resting on Tab 4 shows its [x] while the switch lands and the old frame stays,
    // and a press meanwhile is refused; the first Tab losing its own [x] shows the switch landed.
    driver.await_screen("the fourth Tab selected", |screen| {
        let strip = screen.lines().next().unwrap();
        strip.contains("fourth [x]") && !strip.contains("PowerShell [x]")
    });
    driver.close_others_of_second_completes();
    driver.finish();
}

/// A program running in one of the other Tabs makes the whole set ask once. Cancelled, the set
/// leaves every Tab open; confirmed, it closes them all, the running program too, and finishes.
#[test]
fn a_program_running_in_one_of_the_other_tabs_makes_the_set_ask_once() {
    let mut driver = Driver::start_with_first_terminal_apart("orchbee-set-busy-");
    driver.run_in_focus("ping -t 127.0.0.1", "Reply from");
    driver.choose_in_tab_menu("second", CLOSE_OTHERS);
    driver.assert_asks_and_cancel("the set over a running program", SET_DIALOG);
    assert_eq!(
        driver.tab_labels(FOLLOWED)[1..],
        ["second", "third", "fourth"]
    );

    driver.choose_in_tab_menu("second", CLOSE_OTHERS);
    driver.await_screen("the set's confirmation", |screen| {
        screen.contains(SET_DIALOG)
    });
    driver.control.input(b"\r");
    driver.await_screen("the answered confirmation", |screen| {
        !screen.contains(SET_DIALOG)
    });
    driver.await_set_finished();
    driver.finish();
}

/// The same set with its first member selected, so the selection moves on to Tab 2.
#[test]
fn closing_the_other_tabs_finishes_when_the_selected_first_terminal_is_among_them() {
    let mut driver = Driver::start_with_first_terminal_apart("orchbee-set-selected-");
    driver.close_others_of_second_completes();
    driver.finish();
}

#[test]
fn a_shell_at_its_prompt_closes_from_every_tab_route_without_asking() {
    let (mut driver, _) = Driver::start("orchbee-idle-tabs-", "idle");
    driver.tab("idle", "second");
    driver.tab("idle", "third");
    // Let every shell reach its prompt; the selected one already shows it.
    thread::sleep(Duration::from_secs(5));

    // The reported route: the [x] of the selected Tab at an idle prompt.
    let clicked = driver.click_close_button("PowerShell");
    driver.assert_closes_without_asking(
        "the selected idle Tab's [x]",
        TAB_DIALOG,
        strip_lacks("PowerShell"),
        Some(clicked),
    );

    // The [x] of a background Tab, whose terminal this Client holds no viewer of.
    let active = driver.await_screen("the next Tab selected", |screen| {
        screen.contains("PS ") && screen.lines().next().unwrap().contains("second [x]")
    });
    assert!(active.lines().next().unwrap().contains("third"), "{active}");
    let clicked = driver.click_close_button("third");
    driver.assert_closes_without_asking(
        "a background idle Tab's [x]",
        TAB_DIALOG,
        strip_lacks("third"),
        Some(clicked),
    );

    // A shell back at its prompt is as idle as a new one, after a program it interrupted, a program
    // that finished, a cmdlet and an empty line.
    driver.run_in_focus("ping -t 127.0.0.1", "Reply from");
    driver.interrupt_ping();
    driver.run_in_focus("ping -n 1 127.0.0.1", "Lost = 0");
    driver.run_in_focus("Write-Output marker-$(1+1)", "marker-2");
    driver.control.input(b"\r");
    thread::sleep(PROMPT_RETURN);

    // The keyboard route closes the last Tab.
    driver.control.input(CLOSE_TAB);
    driver.assert_closes_without_asking(
        "the idle Tab's key",
        TAB_DIALOG,
        strip_lacks("second"),
        None,
    );
    driver.finish();
}

#[test]
fn a_program_running_in_the_shell_still_asks_from_every_tab_route() {
    let (mut driver, _) = Driver::start("orchbee-busy-tabs-", "busy");

    // A console program in the selected Tab.
    driver.run_in_focus("ping -t 127.0.0.1", "Reply from");
    driver.choose_in_tab_menu("PowerShell", "Close");
    driver.assert_asks_and_cancel(
        "the sole Tab's title menu over a running program",
        TAB_DIALOG,
    );
    driver.control.input(CLOSE_TAB);
    driver.assert_asks_and_cancel("the key over a running program", TAB_DIALOG);
    driver.interrupt_ping();

    // A cmdlet that runs inside the shell, with no child process to sample.
    driver.run_in_focus(
        "Write-Output marker-$(1+1); Start-Sleep -Seconds 600",
        "marker-2",
    );
    driver.choose_in_tab_menu("PowerShell", "Close");
    driver.assert_asks_and_cancel(
        "the sole Tab's title menu over a running cmdlet",
        TAB_DIALOG,
    );

    // A background Tab whose shell runs a console program.
    let panel = driver.tab("busy", "second");
    thread::sleep(Duration::from_secs(4));
    let typed = driver.fixture.run(&[
        "terminal",
        "send",
        "--panel",
        &panel,
        "--text",
        "ping -t 127.0.0.1\r",
    ]);
    assert_eq!(typed.code, Some(0), "{typed}");
    thread::sleep(Duration::from_secs(3));
    driver.click_close_button("second");
    driver.assert_asks_and_cancel("a background Tab's [x] over a running program", TAB_DIALOG);
    driver.finish();
}

#[test]
fn the_panel_route_and_hidden_presentations_decide_from_the_real_facts() {
    let (mut driver, panel) = Driver::start("orchbee-idle-panels-", "panels");
    let split = driver.fixture.terminal_environment();
    let mut words = vec!["panel", "split", "--direction=right", &panel, "--focus"];
    words.extend(split.iter().map(String::as_str));
    let created = driver.fixture.run(&words);
    assert_eq!(created.code, Some(0), "{created}");
    thread::sleep(Duration::from_secs(5));

    // An idle Panel of a split closes at once.
    driver.control.input(CLOSE_PANEL);
    let client = driver.tui.client.clone();
    let deadline = Instant::now() + LANDING;
    loop {
        let screen = driver.screen();
        assert!(!screen.contains(PANEL_DIALOG), "asked:\n{screen}");
        if driver.fixture.client(&client)["view"]["selection"]["panelCount"] == 1 {
            break;
        }
        assert!(Instant::now() < deadline, "never closed:\n{screen}");
        thread::sleep(POLL);
    }

    // A running child Presentation behind the idle shell the Panel shows still asks, in both the
    // Panel and the Tab route.
    let ping = system_program("PING.EXE");
    let mut words = vec![
        "panel",
        "create-terminal",
        &panel,
        "--child",
        "--exec",
        &ping,
        "--arg",
        "-t",
        "--arg",
        "127.0.0.1",
    ];
    words.extend(split.iter().map(String::as_str));
    let child = driver.fixture.run(&words);
    assert_eq!(child.code, Some(0), "{child}");
    thread::sleep(Duration::from_secs(3));
    driver.control.input(CLOSE_TAB);
    driver.assert_asks_and_cancel("a Tab with a running hidden Presentation", TAB_DIALOG);
    driver.control.input(CLOSE_PANEL);
    driver.assert_asks_and_cancel("a Panel with a running hidden Presentation", PANEL_DIALOG);
    driver.finish();
}

#[test]
fn a_child_terminal_started_from_the_pane_menu_confirms_only_its_own_close() {
    // The question names the child; the row that asks it ends in an ellipsis instead.
    const CHILD_DIALOG: &str = "Close child terminal ";
    let (mut driver, _) = Driver::start("orchbee-child-terminal-menu-", "child menu");
    let initial = driver.tabs("child menu");
    let main = initial[0]["root"]["primaryPresentation"]["presentationId"].clone();
    assert!(!main.is_null(), "{initial:?}");

    let label_cell = |screen: &str, label: &str| {
        screen
            .lines()
            .enumerate()
            .find_map(|(index, line)| {
                let start = line.find(label)?;
                Some((line[..start].chars().count() + 1, index + 1))
            })
            .unwrap()
    };
    let click_label = |driver: &mut Driver, label: &str| {
        let screen = driver.await_screen(label, |screen| screen.contains(label));
        let (column, row) = label_cell(&screen, label);
        driver.click(column, row);
    };
    // The Pane menu's New child terminal starts a child with the default profile, a shell here.
    let (column, row) = (usize::from(COLUMNS) / 2, usize::from(ROWS) / 2);
    driver.settled_screen();
    driver.pointer(35, column, row);
    driver.pointer(2, column, row);
    thread::sleep(HOLD);
    driver
        .control
        .input(format!("\x1b[<2;{column};{row}m").as_bytes());
    click_label(&mut driver, "New child terminal");
    driver.await_screen("the selected child and its prompt", |screen| {
        let title = screen.lines().next().unwrap_or_default();
        title.contains("[1/1]") && screen.contains("PS ")
    });
    let current = driver.tabs("child menu");
    let children = current[0]["root"]["childPresentations"].as_array().unwrap();
    assert_eq!(children.len(), 1, "{current:?}");
    assert_ne!(children[0]["presentationId"], main);
    driver.control.input(b"ping -t 127.0.0.1\r");
    driver.await_screen("the program running in the child", |screen| {
        screen.contains("Reply from")
    });

    let close_child = |driver: &mut Driver| {
        click_label(driver, "[1/1]");
        click_label(driver, "Close child terminal…");
    };
    close_child(&mut driver);
    driver.assert_asks_and_cancel("the running child", CHILD_DIALOG);
    assert_eq!(driver.tabs("child menu"), current);
    close_child(&mut driver);
    driver.await_screen(CHILD_DIALOG, |screen| screen.contains(CHILD_DIALOG));
    driver.control.input(b"\r");
    driver.await_screen("the main terminal after the child closes", |screen| {
        let title = screen.lines().next().unwrap_or_default();
        !title.contains("[1/1]") && screen.contains("PS ")
    });
    // The child leaves the Panel's chrome once the Server accepts its close, before its program
    // has ended; the Server drops it from the Panel once it has.
    let deadline = Instant::now() + LANDING;
    let finished = loop {
        let tabs = driver.tabs("child menu");
        if tabs[0]["root"]["childPresentations"]
            .as_array()
            .is_some_and(Vec::is_empty)
        {
            break tabs;
        }
        assert!(
            Instant::now() < deadline,
            "the child never left its Panel: {tabs:?}"
        );
        thread::sleep(POLL);
    };
    assert_eq!(finished.len(), 1, "{finished:?}");
    assert_eq!(
        finished[0]["root"]["primaryPresentation"]["presentationId"],
        main
    );
    driver.finish();
}
