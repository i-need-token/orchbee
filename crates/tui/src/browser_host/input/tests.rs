use super::{Encoder, Interaction, Refused};
use crate::host_graphics::WindowDimensions;
use crate::terminal_events::decoder::{DecodedKind, LegacyDecoder};
use crate::terminal_events::keys::{Binding, KeyCode, Modifiers};
use crate::terminal_events::mouse::{MouseAction, MouseButton, MouseEvent};
use orchbee_client_exchange::time::Instant;
use orchbee_terminal_protocol::{
    self as protocol, AttachmentId, FocusInput, InputMessage, KeyAction, KeyInput, MouseInput,
    PasteInput, TerminalKeyCode, TerminalModifiers,
};
use std::{error::Error, num::NonZeroU64, time::Duration};

type TestResult = Result<(), Box<dyn Error>>;

/// A window of 120 by 32 cells of 8 by 16 pixels.
const WINDOW: WindowDimensions = WindowDimensions {
    columns: 120,
    rows: 32,
    pixel_width: 960,
    pixel_height: 512,
};

/// The interface's modes while it takes buttons and nothing else.
const BUTTONS: Interaction = Interaction {
    bracketed_paste: false,
    focus_reporting: true,
    mouse_tracking: protocol::MouseTracking::Button,
    mouse_format: protocol::MouseFormat::Sgr,
};

const SHIFT: Modifiers = Modifiers {
    shift: true,
    ..Modifiers::NONE
};
const ALT: Modifiers = Modifiers {
    alt: true,
    ..Modifiers::NONE
};
const SUPER: Modifiers = Modifiers {
    super_: true,
    ..Modifiers::NONE
};

/// The modifiers a page reports, from a chord.
const fn held(chord: Modifiers) -> TerminalModifiers {
    TerminalModifiers {
        alt: chord.alt,
        alt_right: false,
        caps_lock: false,
        control: chord.ctrl,
        control_right: false,
        meta: chord.super_,
        meta_right: false,
        num_lock: false,
        shift: chord.shift,
        shift_right: false,
    }
}

/// One key a page reports.
struct Key {
    code: &'static str,
    text: &'static str,
    unshifted: char,
    held: Modifiers,
    /// The modifiers that produced the text.
    consumed: Modifiers,
    option_as_alt: bool,
}

impl Key {
    const fn new(code: &'static str, text: &'static str, unshifted: char, held: Modifiers) -> Self {
        Self {
            code,
            text,
            unshifted,
            held,
            consumed: Modifiers::NONE,
            option_as_alt: false,
        }
    }

    const fn consuming(self, consumed: Modifiers) -> Self {
        Self { consumed, ..self }
    }

    fn report(&self, action: KeyAction) -> Result<InputMessage, Box<dyn Error>> {
        Ok(InputMessage::KeyInput(KeyInput {
            action,
            attachment_id: AttachmentId::from_bytes([1; 16])?,
            capability_revision: NonZeroU64::MIN,
            composing: false,
            consumed_modifiers: held(self.consumed),
            key: TerminalKeyCode::parse(self.code)?,
            modifiers: held(self.held),
            option_as_alt: self.option_as_alt,
            text: self.text.to_owned(),
            unshifted_codepoint: u32::from(self.unshifted),
        }))
    }
}

/// The bytes `encoder` writes for `report` while the interface asks for `interaction`.
fn encode(
    encoder: &mut Encoder,
    report: &InputMessage,
    interaction: Interaction,
) -> Result<Vec<u8>, Refused> {
    let mut bytes = Vec::new();
    encoder.encode(report, interaction, WINDOW, &mut bytes)?;
    Ok(bytes)
}

/// The bytes `encoder` writes for a report that the interface takes.
fn taken(
    encoder: &mut Encoder,
    report: &InputMessage,
    interaction: Interaction,
) -> Result<Vec<u8>, Box<dyn Error>> {
    encode(encoder, report, interaction).map_err(|refused| format!("refused: {refused:?}").into())
}

/// What the interface's decoder reads from `bytes`, once any wait for more is over.
fn decode(bytes: &[u8]) -> Vec<DecodedKind> {
    let mut decoder = LegacyDecoder::new(Duration::from_millis(50));
    let now = Instant::now();
    let mut items: Vec<_> = bytes
        .iter()
        .flat_map(|byte| decoder.push(*byte, now, false))
        .collect();
    items.extend(decoder.tick(now + Duration::from_secs(1)));
    items.into_iter().map(|item| item.kind).collect()
}

/// Each key the page reports reaches the interface's decoder as the chord the person pressed, or,
/// for a chord whose legacy bytes stand for another, as the chord those bytes name; a release
/// sends nothing.
#[test]
fn each_key_reaches_the_interface_as_the_chord_the_page_reported() -> TestResult {
    let none = Modifiers::NONE;
    let ctrl = Modifiers::CTRL;
    let ctrl_alt = Modifiers { alt: true, ..ctrl };
    let cases = [
        (Key::new("KeyA", "a", 'a', none), KeyCode::Char('a'), none),
        (
            Key::new("KeyA", "A", 'a', SHIFT).consuming(SHIFT),
            KeyCode::Char('a'),
            SHIFT,
        ),
        (Key::new("KeyC", "c", 'c', ctrl), KeyCode::Char('c'), ctrl),
        // A letter's control is the same whatever Shift does.
        (
            Key::new(
                "KeyC",
                "C",
                'c',
                Modifiers {
                    shift: true,
                    ..ctrl
                },
            )
            .consuming(SHIFT),
            KeyCode::Char('c'),
            ctrl,
        ),
        // Another layout's letter on the key of C.
        (Key::new("KeyC", "с", 'c', ctrl), KeyCode::Char('c'), ctrl),
        (Key::new("KeyX", "x", 'x', ALT), KeyCode::Char('x'), ALT),
        (Key::new("Digit2", "é", '2', none), KeyCode::Char('é'), none),
        // AltGr's Ctrl and Alt chose the character.
        (
            Key::new("KeyQ", "@", 'q', ctrl_alt).consuming(ctrl_alt),
            KeyCode::Char('@'),
            none,
        ),
        (Key::new("Space", " ", ' ', ctrl), KeyCode::Space, ctrl),
        (Key::new("BracketLeft", "[", '[', ctrl), KeyCode::Esc, none),
        (
            Key::new("Semicolon", ";", ';', ctrl),
            KeyCode::Char(';'),
            ctrl,
        ),
        (
            Key::new(
                "Semicolon",
                ":",
                ';',
                Modifiers {
                    shift: true,
                    ..ctrl
                },
            )
            .consuming(SHIFT),
            KeyCode::Char(':'),
            ctrl,
        ),
        (Key::new("KeyA", "a", 'a', SUPER), KeyCode::Char('a'), SUPER),
        (Key::new("Enter", "", '\0', none), KeyCode::Enter, none),
        (
            Key::new("NumpadEnter", "", '\0', none),
            KeyCode::Enter,
            none,
        ),
        (Key::new("Enter", "", '\0', SHIFT), KeyCode::Enter, SHIFT),
        (
            Key::new("Enter", "", '\0', Modifiers { shift: true, ..ALT }),
            KeyCode::Enter,
            Modifiers { shift: true, ..ALT },
        ),
        (Key::new("Tab", "", '\0', none), KeyCode::Tab, none),
        (Key::new("Tab", "", '\0', SHIFT), KeyCode::Tab, SHIFT),
        (
            Key::new("Tab", "", '\0', Modifiers { shift: true, ..ALT }),
            KeyCode::Tab,
            Modifiers { shift: true, ..ALT },
        ),
        (Key::new("Escape", "", '\0', none), KeyCode::Esc, none),
        (Key::new("Escape", "", '\0', SHIFT), KeyCode::Esc, SHIFT),
        (Key::new("Escape", "", '\0', ctrl), KeyCode::Esc, ctrl),
        (
            Key::new("Backspace", "", '\0', none),
            KeyCode::Backspace,
            none,
        ),
        (
            Key::new("Backspace", "", '\0', ALT),
            KeyCode::Backspace,
            ALT,
        ),
        // Ctrl+Backspace sends BS, which is Ctrl+H.
        (
            Key::new("Backspace", "", '\0', ctrl),
            KeyCode::Char('h'),
            ctrl,
        ),
        (Key::new("ArrowUp", "", '\0', none), KeyCode::Up, none),
        (
            Key::new(
                "ArrowLeft",
                "",
                '\0',
                Modifiers {
                    shift: true,
                    ..ctrl
                },
            ),
            KeyCode::Left,
            Modifiers {
                shift: true,
                ..ctrl
            },
        ),
        (Key::new("End", "", '\0', ALT), KeyCode::End, ALT),
        (Key::new("PageUp", "", '\0', ALT), KeyCode::PageUp, ALT),
        (Key::new("Delete", "", '\0', none), KeyCode::Delete, none),
        (Key::new("F1", "", '\0', none), KeyCode::F(1), none),
        (Key::new("F3", "", '\0', none), KeyCode::F(3), none),
        (Key::new("F3", "", '\0', SHIFT), KeyCode::F(3), SHIFT),
        (Key::new("F12", "", '\0', ctrl), KeyCode::F(12), ctrl),
    ];
    for (key, code, modifiers) in cases {
        let mut encoder = Encoder::new(false);
        let bytes = taken(&mut encoder, &key.report(KeyAction::Press)?, BUTTONS)?;
        let decoded = decode(&bytes);
        let expected = Binding::new(code, modifiers);
        assert!(
            matches!(decoded.as_slice(), [DecodedKind::Key(event)] if expected.matches(*event)),
            "{} {:?}: {bytes:?} read as {decoded:?}",
            key.code,
            key.held
        );
        let released = taken(&mut encoder, &key.report(KeyAction::Release)?, BUTTONS)?;
        assert!(released.is_empty(), "{} released: {released:?}", key.code);
    }
    Ok(())
}

/// On a Mac keyboard, Option types the character it gives a key unless the key reports that it
/// acts as Alt; elsewhere Alt is always Alt.
#[test]
fn a_mac_keyboard_types_the_options_characters_unless_option_acts_as_alt() -> TestResult {
    let at = Key::new("KeyL", "@", 'l', ALT);
    let mut mac = Encoder::new(true);
    let typed = decode(&taken(&mut mac, &at.report(KeyAction::Press)?, BUTTONS)?);
    let expected = Binding::new(KeyCode::Char('@'), Modifiers::NONE);
    assert!(matches!(typed.as_slice(), [DecodedKind::Key(event)] if expected.matches(*event)));

    let word = Key {
        option_as_alt: true,
        ..Key::new("KeyB", "∫", 'b', ALT)
    };
    let chord = decode(&taken(&mut mac, &word.report(KeyAction::Press)?, BUTTONS)?);
    let expected = Binding::new(KeyCode::Char('b'), ALT);
    assert!(matches!(chord.as_slice(), [DecodedKind::Key(event)] if expected.matches(*event)));

    let elsewhere = decode(&taken(
        &mut Encoder::new(false),
        &Key::new("KeyB", "b", 'b', ALT).report(KeyAction::Press)?,
        BUTTONS,
    )?);
    assert!(matches!(elsewhere.as_slice(), [DecodedKind::Key(event)] if expected.matches(*event)));
    Ok(())
}

/// The pointer reports at the cell of the window it falls in, in the tracking the interface asked
/// for and once per cell it moves into; focus reports while the interface asks for them.
#[test]
fn the_pointer_and_focus_report_as_the_interface_asked() -> TestResult {
    let pointer = |action, button, x, y| -> Result<InputMessage, Box<dyn Error>> {
        Ok(InputMessage::MouseInput(MouseInput {
            action,
            attachment_id: AttachmentId::from_bytes([1; 16])?,
            button,
            capability_revision: NonZeroU64::MIN,
            modifiers: TerminalModifiers::default(),
            pressed_buttons: 0,
            x,
            y,
        }))
    };
    let mut encoder = Encoder::new(false);
    let press = pointer(
        protocol::MouseAction::Press,
        Some(protocol::MouseButton::Left),
        20.0,
        40.0,
    )?;
    assert_eq!(
        decode(&taken(&mut encoder, &press, BUTTONS)?),
        [DecodedKind::Mouse(MouseEvent {
            action: MouseAction::Press,
            button: MouseButton::Left,
            mods: Modifiers::NONE,
            column: 2,
            row: 2,
        })]
    );
    let wheel = pointer(
        protocol::MouseAction::Press,
        Some(protocol::MouseButton::Five),
        959.0,
        511.0,
    )?;
    assert_eq!(
        decode(&taken(&mut encoder, &wheel, BUTTONS)?),
        [DecodedKind::Mouse(MouseEvent {
            action: MouseAction::Press,
            button: MouseButton::WheelDown,
            mods: Modifiers::NONE,
            column: 119,
            row: 31,
        })]
    );

    // Hovering reports only while the interface takes any motion, once for each cell.
    let hover = |x| pointer(protocol::MouseAction::Motion, None, x, 40.0);
    assert_eq!(encode(&mut encoder, &hover(30.0)?, BUTTONS), Ok(Vec::new()));
    let motion = Interaction {
        mouse_tracking: protocol::MouseTracking::Any,
        ..BUTTONS
    };
    let moved = decode(&taken(&mut encoder, &hover(30.0)?, motion)?);
    assert!(
        matches!(moved.as_slice(), [DecodedKind::Mouse(event)] if event.action == MouseAction::Motion && event.column == 3),
        "{moved:?}"
    );
    assert_eq!(encode(&mut encoder, &hover(31.0)?, motion), Ok(Vec::new()));
    let released = Interaction {
        mouse_tracking: protocol::MouseTracking::None,
        mouse_format: protocol::MouseFormat::Default,
        ..BUTTONS
    };
    assert_eq!(encode(&mut encoder, &press, released), Ok(Vec::new()));

    let focus = |focused| -> Result<InputMessage, Box<dyn Error>> {
        Ok(InputMessage::FocusInput(FocusInput {
            attachment_id: AttachmentId::from_bytes([1; 16])?,
            capability_revision: NonZeroU64::MIN,
            focused,
        }))
    };
    assert_eq!(
        decode(&taken(&mut encoder, &focus(false)?, BUTTONS)?),
        [DecodedKind::Focus(false)]
    );
    let unreported = Interaction {
        focus_reporting: false,
        ..BUTTONS
    };
    assert_eq!(
        encode(&mut encoder, &focus(true)?, unreported),
        Ok(Vec::new())
    );
    Ok(())
}

/// A paste types its text with its unsafe controls as spaces: between the markers while the
/// interface asks for bracketed paste, or else with each line feed as Enter. A paste the page
/// prepared for the other mode is refused.
#[test]
fn a_paste_follows_the_bracketed_paste_mode_the_interface_asked_for() -> TestResult {
    let paste = |bracketed| -> Result<InputMessage, Box<dyn Error>> {
        Ok(InputMessage::PasteInput(PasteInput {
            attachment_id: AttachmentId::from_bytes([1; 16])?,
            bracketed,
            capability_revision: NonZeroU64::MIN,
            text: "ls\n\x1b[201~\x03".to_owned(),
        }))
    };
    let mut encoder = Encoder::new(false);
    let bracketed = Interaction {
        bracketed_paste: true,
        ..BUTTONS
    };
    assert_eq!(
        decode(&taken(&mut encoder, &paste(true)?, bracketed)?),
        [DecodedKind::Paste {
            text: "ls\n [201~ ".to_owned()
        }]
    );
    let typed = taken(&mut encoder, &paste(false)?, BUTTONS)?;
    assert_eq!(typed, b"ls\r [201~ ");
    assert_eq!(
        encode(&mut encoder, &paste(true)?, BUTTONS),
        Err(Refused::PasteModeChanged)
    );
    assert_eq!(
        encode(&mut encoder, &paste(false)?, bracketed),
        Err(Refused::PasteModeChanged)
    );
    Ok(())
}
