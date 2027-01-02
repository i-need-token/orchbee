use super::{Interaction, Options, Page, PageStream, PageViewer, Tui, Turn, ViewerIdentity};
use crate::frame::CellFrame;
use crate::host_capabilities::Capabilities;
use crate::host_graphics::WindowDimensions;
use crate::time::Clock;
use crate::workbench_client::host_facts::HostFacts;
use crate::workbench_client::ui::test_support::{
    TestResult, settings_snapshot, snapshot, snapshot_terminal,
};
use orchbee_agent_observation_protocol::{
    AgentAttachmentGeneration, AgentHostEpoch, AgentHostTerminalId, AgentLaunchBinding,
    AgentPresentationId,
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use orchbee_connection_handshake::CapabilitySet;
use orchbee_terminal_protocol::{
    AttachmentId, COLOR_DEFAULT, COLOR_NONE, COLOR_RGB_MASK, HostEpoch, InputMessage, KeyAction,
    KeyInput, MouseFormat, MouseTracking, TerminalKeyCode, TerminalModifiers,
};
use orchbee_workbench_protocol::{
    AgentViewAction, AgentViewOutcome, AgentViewResult, AgentViewSnapshot, ApplicationAppearance,
    MetadataTokens, PanelAgentAction, PanelAgentOutcome, PanelAgentResult, PanelAgentRow,
    PanelAgentState, PanelAgentView, PanelMetadataAction, PanelMetadataOutcome,
    PanelMetadataResult, PanelMetadataRow, PanelNode, PresentationAgentRow, PresentationBinding,
    PresentationMetadataRow, ProtocolVersion, SettingsOutcome, SettingsResult, Snapshot,
    StreamMode, TerminalAgentStateRow, TerminalAgentStateSnapshot, TerminalPresentationId,
    TerminalTitleObservation, TerminalTitleRow, UserSettingsValues, WorkbenchPanelId,
    WorkbenchPublicationOutcome, WorkbenchPublicationResult, WorkbenchRequest, WorkbenchResponse,
    WorkbenchRevision, WorkbenchSnapshotOutcome, WorkbenchSnapshotResult, WorkspaceGitOutcome,
    WorkspaceGitResult, WorkspaceMetadataAction, WorkspaceMetadataOutcome, WorkspaceMetadataResult,
    WorkspaceMetadataRow, parse_workbench_request, serialize_workbench_response,
};
use std::{cell::RefCell, error::Error, num::NonZeroU64, rc::Rc, time::Duration};

/// What the fake page's terminals show from their top left: ASCII, so each byte is a cell.
const SCREEN: [&str; 2] = ["orchbee page", "$ ls -a"];
/// The Agent each of the fake page's terminals runs, and the title its terminal program set.
const AGENT: &str = "codex";
const AGENT_TITLE: &str = "fix tests";
/// The revision of the fake Session's Agent reports and metadata, which never change.
const REPORTS: WorkbenchRevision = WorkbenchRevision::new(1);
/// The epoch of the host that serves the fake page's terminals.
const HOST_EPOCH: &str = "00000000000000000000000000000002";

/// What the page saw of the Client.
#[derive(Default)]
struct Seen {
    attached: Vec<String>,
    resizes: Vec<Geometry>,
    applied: Vec<u64>,
    input: Vec<u8>,
    /// The requests the page does not serve.
    unexpected: Vec<String>,
}

/// A page whose Session holds `snapshot`, whose terminals all show [`SCREEN`] and run [`AGENT`].
struct FakePage {
    snapshot: Snapshot,
    /// The values of the Session's settings file, which its settings stream sends; none sends
    /// nothing.
    settings: Option<UserSettingsValues>,
    seen: Rc<RefCell<Seen>>,
}

impl FakePage {
    /// The Session's answer to `request`; `None` for a request the page does not serve. It
    /// answers the reads of the Workbench and of its Agents, as the Server does.
    fn answer(&self, request: WorkbenchRequest) -> Option<WorkbenchResponse> {
        let revision = self.snapshot.revision;
        Some(match request {
            WorkbenchRequest::SnapshotRead(intent) => {
                WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome: WorkbenchSnapshotOutcome::Available {
                        snapshot: self.snapshot.clone(),
                    },
                })
            }
            WorkbenchRequest::PublicationRead(intent) => {
                WorkbenchResponse::Publication(WorkbenchPublicationResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome: WorkbenchPublicationOutcome::Current { revision },
                })
            }
            WorkbenchRequest::AgentView(read) if read.action == AgentViewAction::Read {} => {
                WorkbenchResponse::AgentView(AgentViewResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    session_id: read.session_id,
                    outcome: AgentViewOutcome::Available {
                        snapshot: AgentViewSnapshot {
                            revision: REPORTS,
                            spec: None,
                        },
                    },
                })
            }
            WorkbenchRequest::PanelAgent(read) => {
                let outcome = match read.action {
                    PanelAgentAction::States { presentation_ids } => PanelAgentOutcome::States {
                        workbench_revision: revision,
                        report_revision: REPORTS,
                        presentations: presentation_ids
                            .into_iter()
                            .map(|presentation_id| {
                                Some(TerminalAgentStateRow {
                                    snapshot: Some(TerminalAgentStateSnapshot {
                                        binding: agent_binding(&presentation_id)?,
                                        sequence: REPORTS,
                                        agent: Some(AGENT.to_owned()),
                                        state: PanelAgentState::Working,
                                        completion: Default::default(),
                                        display_state_since: None,
                                    }),
                                    presentation_id,
                                })
                            })
                            .collect::<Option<_>>()?,
                    },
                    PanelAgentAction::Titles { bindings } => PanelAgentOutcome::Titles {
                        workbench_revision: revision,
                        presentations: bindings
                            .into_iter()
                            .map(|binding| TerminalTitleRow {
                                binding,
                                observation: TerminalTitleObservation::Observed {
                                    revision: REPORTS,
                                    title: Some(AGENT_TITLE.to_owned()),
                                },
                            })
                            .collect(),
                    },
                    PanelAgentAction::ReadPresentations { presentation_ids } => {
                        PanelAgentOutcome::PresentationsRead {
                            workbench_revision: revision,
                            report_revision: REPORTS,
                            presentations: presentation_ids
                                .into_iter()
                                .map(|presentation_id| {
                                    let (panel_id, binding) = self.panel_of(&presentation_id)?;
                                    Some(PresentationAgentRow {
                                        presentation_id,
                                        panel: PanelAgentRow {
                                            panel_id,
                                            binding,
                                            report: Some(PanelAgentView {
                                                agent: Some(AGENT.to_owned()),
                                                state: PanelAgentState::Working,
                                                ..PanelAgentView::default()
                                            }),
                                        },
                                    })
                                })
                                .collect::<Option<_>>()?,
                        }
                    }
                    _ => return None,
                };
                WorkbenchResponse::PanelAgent(PanelAgentResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    session_id: read.session_id,
                    outcome,
                })
            }
            WorkbenchRequest::PanelMetadata(read) => {
                let PanelMetadataAction::ReadPresentations { presentation_ids } = read.action
                else {
                    return None;
                };
                WorkbenchResponse::PanelMetadata(PanelMetadataResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    session_id: read.session_id,
                    outcome: PanelMetadataOutcome::PresentationsRead {
                        workbench_revision: revision,
                        metadata_revision: REPORTS,
                        presentations: presentation_ids
                            .into_iter()
                            .map(|presentation_id| {
                                let (panel_id, binding) = self.panel_of(&presentation_id)?;
                                Some(PresentationMetadataRow {
                                    presentation_id,
                                    panel: PanelMetadataRow {
                                        panel_id,
                                        binding,
                                        tokens: MetadataTokens::default(),
                                        presentations: Vec::new(),
                                    },
                                })
                            })
                            .collect::<Option<_>>()?,
                    },
                })
            }
            WorkbenchRequest::WorkspaceMetadata(read) => {
                let WorkspaceMetadataAction::Read { workspace_ids } = read.action else {
                    return None;
                };
                WorkbenchResponse::WorkspaceMetadata(WorkspaceMetadataResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    session_id: read.session_id,
                    outcome: WorkspaceMetadataOutcome::Read {
                        workbench_revision: revision,
                        metadata_revision: REPORTS,
                        workspaces: workspace_ids
                            .into_iter()
                            .map(|workspace_id| WorkspaceMetadataRow {
                                workspace_id,
                                tokens: MetadataTokens::default(),
                            })
                            .collect(),
                    },
                })
            }
            WorkbenchRequest::WorkspaceGit(read) => {
                WorkbenchResponse::WorkspaceGit(WorkspaceGitResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    session_id: read.session_id,
                    workspace_id: read.workspace_id,
                    outcome: WorkspaceGitOutcome::Observed {
                        workbench_revision: revision,
                        branch: Some("main".to_owned()),
                        divergence: None,
                        changes: None,
                        repositories: vec![],
                    },
                })
            }
            _ => return None,
        })
    }

    /// The Panel whose main terminal `member` is, and the terminal bound to it; the fake
    /// Session's Tabs each hold one Panel.
    fn panel_of(
        &self,
        member: &TerminalPresentationId,
    ) -> Option<(WorkbenchPanelId, Option<PresentationBinding>)> {
        self.snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .find_map(|tab| match &tab.root {
                PanelNode::Panel(panel)
                    if panel.sole_terminal().is_some_and(|terminal| {
                        &terminal.primary_presentation.presentation_id == member
                    }) =>
                {
                    let terminal = panel.sole_terminal()?;
                    Some((
                        panel.panel_id.clone(),
                        terminal.primary_presentation.binding.clone(),
                    ))
                }
                PanelNode::Panel(_) | PanelNode::Split { .. } => None,
            })
    }
}

/// The incarnation of the Agent that runs in the terminal `member` presents.
fn agent_binding(member: &TerminalPresentationId) -> Option<AgentLaunchBinding> {
    let id = |n: u64| format!("{n:032x}");
    Some(AgentLaunchBinding {
        presentation_id: AgentPresentationId::parse(member.as_str()).ok()?,
        generation: AgentAttachmentGeneration::parse(&id(1)).ok()?,
        host_epoch: AgentHostEpoch::parse(HOST_EPOCH).ok()?,
        host_terminal_id: AgentHostTerminalId::parse(&id(3)).ok()?,
    })
}

impl Page for FakePage {
    fn workbench(&self, request: &str) -> String {
        let Some(response) = parse_workbench_request(request.as_bytes())
            .ok()
            .and_then(|parsed| self.answer(parsed))
        else {
            self.seen.borrow_mut().unexpected.push(request.to_owned());
            return String::new();
        };
        serialize_workbench_response(&response)
            .ok()
            .and_then(|answer| String::from_utf8(answer).ok())
            .unwrap_or_default()
    }

    fn subscribe(&self, request: &str, _mode: StreamMode) -> Option<Box<dyn PageStream>> {
        let settings = match (&self.settings, parse_workbench_request(request.as_bytes())) {
            (Some(values), Ok(WorkbenchRequest::Settings(read))) => {
                serialize_workbench_response(&WorkbenchResponse::Settings(SettingsResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    session_id: read.session_id,
                    outcome: SettingsOutcome::Current {
                        snapshot: Box::new(settings_snapshot(1, values)),
                    },
                }))
                .ok()
                .and_then(|answer| String::from_utf8(answer).ok())
            }
            _ => None,
        };
        Some(Box::new(Once(settings)))
    }

    fn attach(&self, terminal: &str, identity: &ViewerIdentity) -> Option<Box<dyn PageViewer>> {
        self.seen.borrow_mut().attached.push(terminal.to_owned());
        Some(Box::new(FakeViewer {
            attachment: *AttachmentId::parse(identity.attachment.as_str())
                .ok()?
                .as_bytes(),
            host_epoch: *HostEpoch::parse(identity.host_epoch.as_str())
                .ok()?
                .as_bytes(),
            geometry: None,
            sequence: 0,
            owed: true,
            paused: false,
            seen: Rc::clone(&self.seen),
        }))
    }
}

/// A stream that sends its record, if it has one, after which nothing changes.
struct Once(Option<String>);

impl PageStream for Once {
    fn next(&mut self) -> Option<String> {
        self.0.take()
    }
}

/// A viewer of a terminal that shows [`SCREEN`] at the size the last resize gave, which sends a
/// snapshot whenever one is owed.
struct FakeViewer {
    attachment: [u8; 16],
    host_epoch: [u8; 16],
    /// The terminal's size, once a resize gave it one.
    geometry: Option<Geometry>,
    sequence: u64,
    owed: bool,
    paused: bool,
    seen: Rc<RefCell<Seen>>,
}

impl FakeViewer {
    /// An OBTF snapshot of the terminal at `geometry` under the viewer's identity and the latest
    /// sequence: [`SCREEN`] in the default colors, with the cursor hidden.
    fn screen(&self, geometry: Geometry) -> Option<Vec<u8>> {
        let (columns, rows) = (geometry.columns(), geometry.rows());
        // A blank cell's text comes first; each character shown takes the next one.
        let mut texts = 1_u32;
        let mut strings = vec![1, 0, 0, 0, b' '];
        let mut table = Vec::new();
        for row in 0..rows {
            let mut line = SCREEN
                .get(usize::from(row))
                .map_or(&b""[..], |line| line.as_bytes())
                .iter();
            table.extend(row.to_le_bytes());
            // Neither wrapped nor a prompt.
            table.extend([0, 0]);
            table.extend(columns.to_le_bytes());
            table.extend([0, 0]);
            for _ in 0..columns {
                let text = line.next().map_or(0, |byte| {
                    strings.extend(1_u32.to_le_bytes());
                    strings.push(*byte);
                    texts += 1;
                    texts - 1
                });
                table.extend(text.to_le_bytes());
                // The one style, one cell wide.
                table.extend([0, 0, 0, 0]);
            }
        }
        let mut header = [0_u8; 160];
        header[..4].copy_from_slice(b"OBTF");
        // Version 1.0, a snapshot.
        header[4] = 1;
        header[6] = 1;
        header[12..14].copy_from_slice(&160_u16.to_le_bytes());
        header[16..32].copy_from_slice(&self.host_epoch);
        header[32..48].copy_from_slice(&self.attachment);
        header[48..56].copy_from_slice(&self.sequence.to_le_bytes());
        // A snapshot has no base revision.
        header[56..64].copy_from_slice(&u64::MAX.to_le_bytes());
        header[64..72].copy_from_slice(&self.sequence.to_le_bytes());
        header[72..80].copy_from_slice(&1_u64.to_le_bytes());
        header[88..90].copy_from_slice(&columns.to_le_bytes());
        header[90..92].copy_from_slice(&rows.to_le_bytes());
        // A hidden block cursor on the primary screen, in light text on black.
        header[96] = 1;
        header[98] = 1;
        header[104..108].copy_from_slice(&0x00ff_ffff_u32.to_le_bytes());
        // No title and no directory.
        header[116..124].fill(0xff);
        header[124..128].copy_from_slice(&texts.to_le_bytes());
        header[128..130].copy_from_slice(&1_u16.to_le_bytes());
        header[130..132].copy_from_slice(&rows.to_le_bytes());
        header[136..138].copy_from_slice(&geometry.cell_pixel_width().to_le_bytes());
        header[138..140].copy_from_slice(&geometry.cell_pixel_height().to_le_bytes());
        header[140..144].copy_from_slice(&(u32::from(columns) * u32::from(rows)).to_le_bytes());
        let mut frame = header.to_vec();
        frame.extend(strings);
        // The style: default colors, no underline color, no link, no flags.
        for value in [COLOR_DEFAULT, COLOR_DEFAULT, COLOR_NONE, u32::MAX] {
            frame.extend(value.to_le_bytes());
        }
        frame.extend([0, 0, 0, 0]);
        frame.extend(table);
        let length = u32::try_from(frame.len()).ok()?;
        frame[8..12].copy_from_slice(&length.to_le_bytes());
        Some(frame)
    }
}

impl PageViewer for FakeViewer {
    fn poll(&mut self) -> Option<Vec<u8>> {
        let geometry = self.geometry.filter(|_| self.owed && !self.paused)?;
        self.owed = false;
        self.sequence += 1;
        self.screen(geometry)
    }

    fn frame_applied(&mut self, sequence: u64) {
        self.seen.borrow_mut().applied.push(sequence);
    }

    fn need_snapshot(&mut self) {
        self.owed = true;
    }

    fn set_paused(&mut self, paused: bool) {
        self.owed |= self.paused && !paused;
        self.paused = paused;
    }

    fn input(&mut self, bytes: &[u8]) {
        self.seen.borrow_mut().input.extend_from_slice(bytes);
    }

    fn paste(&mut self, bytes: &[u8]) {
        self.input(bytes);
    }

    fn resize(&mut self, geometry: Geometry) {
        self.geometry = Some(geometry);
        self.owed = true;
        self.seen.borrow_mut().resizes.push(geometry);
    }
}

/// The text of `frame`, a line per row.
fn text(frame: &CellFrame) -> String {
    frame
        .graphemes
        .chunks(usize::from(frame.columns.max(1)))
        .map(|row| row.concat() + "\n")
        .collect()
}

/// Turns `tui` until `done` holds; false when it still does not after the settle bound.
fn turn_until(tui: &mut Tui, done: impl Fn(&Tui) -> bool) -> Result<bool, String> {
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    while !done(tui) {
        if std::time::Instant::now() >= deadline {
            return Ok(false);
        }
        if let Turn::Ended(ended) = tui.turn() {
            return Err(format!("the interface ended: {ended:?}"));
        }
        std::thread::sleep(Duration::from_millis(1));
    }
    Ok(true)
}

/// The interface over a page whose Session holds one Workspace with one terminal and the
/// `settings` file, in a window of 120 by 32 cells.
fn page_tui(
    seen: &Rc<RefCell<Seen>>,
    mac_keyboard: bool,
    settings: Option<UserSettingsValues>,
) -> Result<Tui, Box<dyn Error>> {
    let page = Rc::new(FakePage {
        snapshot: snapshot(1, 1),
        settings,
        seen: Rc::clone(seen),
    });
    Ok(Tui::new(
        page,
        WindowDimensions {
            columns: 120,
            rows: 32,
            pixel_width: 960,
            pixel_height: 512,
        },
        Options {
            clock: Clock::new(Instant::now, || None),
            session: CapabilitySet::new([])?,
            session_name: None,
            machines: Vec::new(),
            host_epoch: orchbee_client_server_protocol::HostEpoch::parse(HOST_EPOCH)?,
            effects: Capabilities::none(),
            facts: HostFacts::default(),
            identity_seed: 0x100,
            home_folder: None,
            mac_keyboard,
        },
    )?)
}

/// The page's report of the key of the lowercase ASCII `letter`, pressed alone.
fn typed(letter: char) -> Result<InputMessage, Box<dyn Error>> {
    pressed(
        &format!("Key{}", letter.to_ascii_uppercase()),
        letter,
        false,
    )
}

/// The page's report of the key `code`, which types the ASCII `character`, pressed with Control
/// when `control` and alone otherwise.
fn pressed(code: &str, character: char, control: bool) -> Result<InputMessage, Box<dyn Error>> {
    Ok(InputMessage::KeyInput(KeyInput {
        action: KeyAction::Press,
        attachment_id: AttachmentId::from_bytes([1; 16])?,
        capability_revision: NonZeroU64::MIN,
        composing: false,
        consumed_modifiers: TerminalModifiers::default(),
        key: TerminalKeyCode::parse(code)?,
        modifiers: TerminalModifiers {
            control,
            ..TerminalModifiers::default()
        },
        option_as_alt: false,
        text: character.to_string(),
        unshifted_codepoint: u32::from(character),
    }))
}

/// The page's answers satisfy the real connection worker, interface and shell: the interface
/// reads the Workspace, attaches to its terminal, takes control, draws the page's frame on its
/// screen, lists the Agent the terminal runs in its sidebar, as the native interface lists a
/// Session's Agents, and types the keys the page reports into it.
#[test]
fn a_page_runs_the_interface_over_its_workspace_screen_and_keyboard() -> TestResult {
    let seen = Rc::new(RefCell::new(Seen::default()));
    let mut tui = page_tui(&seen, false, None)?;
    assert!(matches!(tui.turn(), Turn::Continued { drawn: true, .. }));
    // The interface shows the page's frame, and the page's terminal learns that it did; keys typed
    // from the turn after that reach the terminal.
    let shown = turn_until(&mut tui, |tui| {
        let screen = text(&tui.frame());
        seen.borrow().applied.contains(&1)
            && screen.contains("Tab 0")
            && screen.contains(AGENT_TITLE)
            && SCREEN.iter().all(|line| screen.contains(line))
    })?;
    assert!(
        shown,
        "{:?}\n{}",
        seen.borrow().unexpected,
        text(&tui.frame())
    );
    assert_eq!(
        tui.interaction(),
        Interaction {
            bracketed_paste: true,
            focus_reporting: true,
            mouse_tracking: MouseTracking::Button,
            mouse_format: MouseFormat::Sgr,
        }
    );
    for letter in ['l', 's'] {
        assert_eq!(tui.command(&typed(letter)?), Ok(()));
    }
    assert!(turn_until(&mut tui, |_tui| seen
        .borrow()
        .input
        .ends_with(b"ls"))?);
    drop(tui);
    let seen = seen.borrow();
    assert_eq!(seen.attached, [snapshot_terminal(0).as_str()]);
    // The window's cell size reaches the page's terminal.
    assert_eq!(
        seen.resizes
            .first()
            .map(|geometry| (geometry.cell_pixel_width(), geometry.cell_pixel_height())),
        Some((8, 16))
    );
    assert!(seen.unexpected.is_empty(), "{:?}", seen.unexpected);
    Ok(())
}

/// Whether `frame` paints a color of its own, as a named theme does and the terminal's colors do
/// not.
fn painted(frame: &CellFrame) -> bool {
    frame
        .styles
        .iter()
        .any(|style| style.background & !COLOR_RGB_MASK == 0)
}

/// Key labels name the modifiers of the page's keyboard, whatever platform runs the interface and
/// whichever theme shows: a Mac page's show the Mac's symbols, as the native interface does on a
/// Mac, and another page's spell them. The action menu, which the prefix and Space open, lists
/// every shortcut.
#[test]
fn key_labels_name_the_modifiers_of_the_pages_keyboard() -> TestResult {
    const MAC: [&str; 4] = ["⌃", "⌥", "⇧", "⌘"];
    const SPELLED: [&str; 4] = ["Ctrl+", "Alt+", "Shift+", "Super+"];
    let light = UserSettingsValues {
        application_theme: ApplicationAppearance::Light,
        ..UserSettingsValues::default()
    };
    for (mac_keyboard, shown, absent) in [(true, MAC, SPELLED), (false, SPELLED, MAC)] {
        // The terminal's colors, then the theme the Session's settings choose.
        for settings in [None, Some(light.clone())] {
            let themed = settings.is_some();
            let seen = Rc::new(RefCell::new(Seen::default()));
            let mut tui = page_tui(&seen, mac_keyboard, settings)?;
            assert!(turn_until(&mut tui, |tui| text(&tui.frame()).contains("Tab 0"))?);
            for key in [pressed("KeyB", 'b', true)?, pressed("Space", ' ', false)?] {
                assert_eq!(tui.command(&key), Ok(()));
            }
            let labeled = turn_until(&mut tui, |tui| {
                let frame = tui.frame();
                let screen = text(&frame);
                screen.contains("Tab 0")
                    && (!themed || painted(&frame))
                    && shown.iter().any(|modifier| screen.contains(modifier))
            })?;
            let screen = text(&tui.frame());
            assert!(labeled, "{screen}");
            assert!(
                !absent.iter().any(|modifier| screen.contains(modifier)),
                "{screen}"
            );
        }
    }
    Ok(())
}
