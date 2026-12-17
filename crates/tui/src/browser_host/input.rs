//! The page's input as the bytes the interface reads from its terminal. The page reports keys,
//! text, pastes, the pointer and focus as the Host's semantic input. The interface decodes what a
//! terminal sends and passes the bytes of each key that no binding takes to the focused terminal's
//! program as they are, so keys go out in the legacy forms that a terminal, and the Host's
//! encoder, send a program that negotiated no keyboard protocol: text as typed, after ESC for Alt;
//! a Ctrl chord as its C0 control, a letter's whatever Shift does, or else as fixterms'
//! `CSI c;m u`; named keys in xterm's PC-style forms. A chord with no legacy form of its own, such
//! as Shift+Enter, goes out as `CSI c;m u`, which the decoder reads, and so does a Super chord on a
//! key with a character, since legacy bytes lose Super. A Mac keyboard's Option types its
//! characters unless the key reports that it acts as Alt, and its Command types nothing on a key
//! with neither a name nor a character.
//!
//! The pointer reports in the tracking and format the interface asked for, at the cell of the
//! window's size it falls in; focus reports only while the interface asks for them; a paste has
//! its unsafe controls replaced by spaces and goes between the bracketed-paste markers while the
//! interface asks for them, or else with each line feed as Enter, as the Host writes it.

use crate::host_graphics::WindowDimensions;
use crate::terminal_events::keys::Modifiers;
use crate::terminal_events::mouse::{self, MouseAction, MouseButton, PaneEncode, PaneMouseEvent};
use orchbee_terminal_protocol::{
    self as protocol, InputMessage, KeyAction, KeyInput, MouseFormat, MouseInput, MouseTracking,
    TerminalModifiers,
};

const ESC: u8 = 0x1b;

/// The controls a paste never carries, each typed as a space, as the Host's paste encoder strips
/// them: those that end, interrupt or edit a line, and ESC.
const UNSAFE_IN_PASTE: [u8; 16] = [
    0x00, 0x03, 0x04, 0x05, 0x08, 0x0f, 0x11, 0x12, 0x13, 0x15, 0x16, 0x17, 0x1a, 0x1b, 0x1c, 0x7f,
];

/// What the interface asked of the page's terminal: how the page reports paste, focus and the
/// pointer.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Interaction {
    /// Paste arrives between the bracketed-paste markers.
    pub bracketed_paste: bool,
    /// A change of focus arrives as a focus report.
    pub focus_reporting: bool,
    /// The pointer events the interface takes.
    pub mouse_tracking: MouseTracking,
    /// How a pointer report encodes.
    pub mouse_format: MouseFormat,
}

/// Why the interface did not take one of the page's input reports.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Refused {
    /// The page prepared the paste for a bracketed-paste mode that the interface no longer asks
    /// for, as the Host refuses a paste after its terminal's mode changed.
    PasteModeChanged,
    /// The report is no input a terminal reads: a response, or a request only the Host serves.
    Unsupported,
}

/// What writes the page's input reports as the bytes of the interface's terminal.
pub(super) struct Encoder {
    /// The page's keyboard is a Mac's.
    mac_keyboard: bool,
    /// The cell the pointer was last reported in, so that motion within one cell reports once.
    last_cell: Option<(u16, u16)>,
}

impl Encoder {
    /// An encoder for a page whose keyboard is a Mac's when `mac_keyboard` holds.
    pub(super) const fn new(mac_keyboard: bool) -> Self {
        Self {
            mac_keyboard,
            last_cell: None,
        }
    }

    /// Writes to `out` the bytes a terminal sends for `report` while the interface asks for
    /// `interaction` in a window of `window`; some reports, such as a key's release, send none.
    pub(super) fn encode(
        &mut self,
        report: &InputMessage,
        interaction: Interaction,
        window: WindowDimensions,
        out: &mut Vec<u8>,
    ) -> Result<(), Refused> {
        match report {
            InputMessage::KeyInput(key) => self.key(key, out),
            InputMessage::TextInput(text) => out.extend_from_slice(text.text.as_bytes()),
            InputMessage::WriteInput(write) => out.extend_from_slice(&write.bytes),
            InputMessage::PasteInput(paste) => {
                if paste.bracketed != interaction.bracketed_paste {
                    return Err(Refused::PasteModeChanged);
                }
                self::paste(&paste.text, paste.bracketed, out);
            }
            InputMessage::MouseInput(pointer) => self.pointer(pointer, interaction, window, out),
            InputMessage::FocusInput(focus) => {
                if interaction.focus_reporting {
                    out.extend_from_slice(if focus.focused { b"\x1b[I" } else { b"\x1b[O" });
                }
            }
            InputMessage::InputAccepted(_)
            | InputMessage::PasteAutoInput(_)
            | InputMessage::PromptLineInput(_)
            | InputMessage::ScreenGatedKeyInput(_)
            | InputMessage::PasteFileInput(_)
            | InputMessage::RegionGatedKeyInput(_) => return Err(Refused::Unsupported),
        }
        Ok(())
    }

    /// Writes the bytes for `key`, as the module says; none for a release or a key that composes.
    fn key(&self, key: &KeyInput, out: &mut Vec<u8>) {
        if key.action == KeyAction::Release || key.composing {
            return;
        }
        let held = chord(key.modifiers);
        let text = key.text.as_str();
        // A modifier that produced the key's text, such as Shift's capital or AltGr's Ctrl and
        // Alt, is no part of a chord.
        let effective = if text.is_empty() {
            held
        } else {
            without(held, chord(key.consumed_modifiers))
        };
        if held.super_ && key.unshifted_codepoint != 0 {
            csi_u(out, key.unshifted_codepoint, held);
            return;
        }
        if let Some(named) = named(key.key.as_str()) {
            write_named(out, named, held);
            return;
        }
        if effective.ctrl {
            if let Some(control) = control(key, effective) {
                if effective.alt {
                    out.push(ESC);
                }
                out.push(control);
                return;
            }
            let mut characters = text.chars();
            if let (Some(character), None) = (characters.next(), characters.next()) {
                let mut modifiers = Modifiers {
                    super_: false,
                    ..held
                };
                // Shift that chose the character is no part of the chord.
                if key.unshifted_codepoint != u32::from(character) {
                    modifiers.shift = false;
                }
                csi_u(out, u32::from(character), modifiers);
                return;
            }
        }
        if effective.alt && (!self.mac_keyboard || key.option_as_alt) {
            let byte = match text.as_bytes() {
                [byte] => Some(*byte),
                _ => u8::try_from(key.unshifted_codepoint)
                    .ok()
                    .filter(|byte| byte.is_ascii() && *byte != 0),
            };
            if let Some(byte) = byte {
                out.extend_from_slice(&[ESC, byte]);
                return;
            }
        }
        if self.mac_keyboard && held.super_ {
            return;
        }
        out.extend_from_slice(text.as_bytes());
    }

    /// Writes the report for `pointer`, whose position is in pixels of `window`, as the
    /// interface's tracking and format ask; none when they do not report it or the window has no
    /// size.
    fn pointer(
        &mut self,
        pointer: &MouseInput,
        interaction: Interaction,
        window: WindowDimensions,
        out: &mut Vec<u8>,
    ) {
        let (Some(column), Some(row)) = (
            cell(pointer.x, window.pixel_width, window.columns),
            cell(pointer.y, window.pixel_height, window.rows),
        ) else {
            return;
        };
        let action = match pointer.action {
            protocol::MouseAction::Press => MouseAction::Press,
            protocol::MouseAction::Release => MouseAction::Release,
            protocol::MouseAction::Motion => MouseAction::Motion,
        };
        let event = PaneMouseEvent {
            action,
            button: pointer.button.map(button),
            mods: chord(pointer.modifiers),
            column,
            row,
        };
        let held = pointer.pressed_buttons != 0
            || action == MouseAction::Press
            || (action == MouseAction::Motion && pointer.button.is_some());
        if let PaneEncode::Bytes(bytes) = mouse::encode_pane_report(
            &event,
            interaction.mouse_tracking,
            interaction.mouse_format,
            (window.columns, window.rows),
            held,
            &mut self.last_cell,
        ) {
            out.extend_from_slice(&bytes);
        }
    }
}

/// The page's paste of `text`, as the module says.
fn paste(text: &str, bracketed: bool, out: &mut Vec<u8>) {
    if text.is_empty() {
        return;
    }
    if bracketed {
        out.extend_from_slice(b"\x1b[200~");
    }
    out.extend(text.bytes().map(|byte| match byte {
        _ if UNSAFE_IN_PASTE.contains(&byte) => b' ',
        b'\n' if !bracketed => b'\r',
        _ => byte,
    }));
    if bracketed {
        out.extend_from_slice(b"\x1b[201~");
    }
}

/// The cell along one axis of `cells` cells over `pixels` pixels that `position` falls in: -1
/// before the window and `cells` past it, as a terminal tells them apart; `None` when the
/// window has no size or the position is no number.
fn cell(position: f32, pixels: u16, cells: u16) -> Option<i32> {
    if pixels == 0 || cells == 0 || !position.is_finite() {
        return None;
    }
    if position < 0.0 {
        return Some(-1);
    }
    if position > f32::from(pixels) {
        return Some(i32::from(cells));
    }
    let index = (position * f32::from(cells) / f32::from(pixels)) as i32;
    Some(index.min(i32::from(cells) - 1))
}

/// The pointer button the interface's report vocabulary names `button`: the fourth to seventh are
/// the wheel's directions, and the eighth to eleventh the extended buttons.
const fn button(button: protocol::MouseButton) -> MouseButton {
    match button {
        protocol::MouseButton::Left => MouseButton::Left,
        protocol::MouseButton::Right => MouseButton::Right,
        protocol::MouseButton::Middle => MouseButton::Middle,
        protocol::MouseButton::Four => MouseButton::WheelUp,
        protocol::MouseButton::Five => MouseButton::WheelDown,
        protocol::MouseButton::Six => MouseButton::WheelLeft,
        protocol::MouseButton::Seven => MouseButton::WheelRight,
        protocol::MouseButton::Eight => MouseButton::Extended(0),
        protocol::MouseButton::Nine => MouseButton::Extended(1),
        protocol::MouseButton::Ten => MouseButton::Extended(2),
        protocol::MouseButton::Eleven => MouseButton::Extended(3),
    }
}

/// The chord `modifiers` hold.
const fn chord(modifiers: TerminalModifiers) -> Modifiers {
    Modifiers {
        ctrl: modifiers.control,
        alt: modifiers.alt,
        shift: modifiers.shift,
        super_: modifiers.meta,
    }
}

/// `held` less `consumed`.
const fn without(held: Modifiers, consumed: Modifiers) -> Modifiers {
    Modifiers {
        ctrl: held.ctrl && !consumed.ctrl,
        alt: held.alt && !consumed.alt,
        shift: held.shift && !consumed.shift,
        super_: held.super_ && !consumed.super_,
    }
}

/// The C0 control a Ctrl `chord` on `key` sends, if any: a letter's, typed or under the key,
/// whatever Shift does, as the Host sends it; otherwise the control xterm gives the key's
/// character when Ctrl, with or without Alt, is the chord, where a character that Shift chose
/// counts as unshifted.
fn control(key: &KeyInput, chord: Modifiers) -> Option<u8> {
    let typed = match key.text.as_bytes() {
        [byte] => Some(*byte),
        _ => None,
    };
    let unshifted = u8::try_from(key.unshifted_codepoint)
        .ok()
        .filter(u8::is_ascii);
    if let Some(letter) = typed
        .filter(u8::is_ascii_alphabetic)
        .or_else(|| unshifted.filter(u8::is_ascii_lowercase))
    {
        return Some(letter.to_ascii_lowercase() & 0x1f);
    }
    let mut only = Modifiers {
        alt: false,
        ..chord
    };
    // Another layout's character names no chord: the key's own character does when Ctrl alone
    // is held.
    let character = match typed {
        Some(byte) => byte,
        None if only == Modifiers::CTRL => unshifted?,
        None => return None,
    };
    if character != b'@' {
        only.shift = false;
    }
    if only != Modifiers::CTRL {
        return None;
    }
    match character {
        b' ' | b'2' | b'@' => Some(0x00),
        b'3' | b'[' => Some(0x1b),
        b'4' | b'\\' => Some(0x1c),
        b'5' | b']' => Some(0x1d),
        b'6' | b'^' | b'~' => Some(0x1e),
        b'7' | b'/' | b'_' => Some(0x1f),
        b'8' | b'?' => Some(0x7f),
        b'0' | b'1' | b'9' => Some(character),
        _ => None,
    }
}

/// A named key's legacy form in the interface's modes: normal cursor and keypad keys, and
/// Backspace as DEL.
#[derive(Clone, Copy)]
enum Named {
    /// `CSI X`, or `CSI 1;m X` with modifiers.
    Cursor(u8),
    /// `CSI n ~`, or `CSI n;m ~` with modifiers.
    Tilde(u8),
    /// `SS3 X`, or `CSI 1;m X` with modifiers.
    Function(u8),
    /// `SS3 R`, or `CSI 13;m ~` with modifiers, since `CSI 1;m R` reads as a cursor report.
    F3,
    Enter,
    NumpadEnter,
    Tab,
    Backspace,
    Escape,
}

/// The named key whose code is `code`.
fn named(code: &str) -> Option<Named> {
    Some(match code {
        "ArrowUp" | "NumpadUp" => Named::Cursor(b'A'),
        "ArrowDown" | "NumpadDown" => Named::Cursor(b'B'),
        "ArrowRight" | "NumpadRight" => Named::Cursor(b'C'),
        "ArrowLeft" | "NumpadLeft" => Named::Cursor(b'D'),
        "NumpadBegin" => Named::Cursor(b'E'),
        "Home" | "NumpadHome" => Named::Cursor(b'H'),
        "End" | "NumpadEnd" => Named::Cursor(b'F'),
        "Insert" | "NumpadInsert" => Named::Tilde(2),
        "Delete" | "NumpadDelete" => Named::Tilde(3),
        "PageUp" | "NumpadPageUp" => Named::Tilde(5),
        "PageDown" | "NumpadPageDown" => Named::Tilde(6),
        "F1" => Named::Function(b'P'),
        "F2" => Named::Function(b'Q'),
        "F3" => Named::F3,
        "F4" => Named::Function(b'S'),
        "F5" => Named::Tilde(15),
        "F6" => Named::Tilde(17),
        "F7" => Named::Tilde(18),
        "F8" => Named::Tilde(19),
        "F9" => Named::Tilde(20),
        "F10" => Named::Tilde(21),
        "F11" => Named::Tilde(23),
        "F12" => Named::Tilde(24),
        "Enter" => Named::Enter,
        "NumpadEnter" => Named::NumpadEnter,
        "Tab" => Named::Tab,
        "Backspace" | "NumpadBackspace" => Named::Backspace,
        "Escape" => Named::Escape,
        _ => return None,
    })
}

/// Writes `named` under `held`.
fn write_named(out: &mut Vec<u8>, named: Named, held: Modifiers) {
    let plain = held == Modifiers::NONE;
    let alt = Modifiers {
        alt: true,
        ..Modifiers::NONE
    };
    let shift = Modifiers {
        shift: true,
        ..Modifiers::NONE
    };
    match named {
        Named::Cursor(last) => {
            out.extend_from_slice(b"\x1b[");
            if !plain {
                out.extend_from_slice(b"1;");
                decimal(out, u32::from(parameter(held)));
            }
            out.push(last);
        }
        Named::Tilde(number) => {
            out.extend_from_slice(b"\x1b[");
            decimal(out, u32::from(number));
            if !plain {
                out.push(b';');
                decimal(out, u32::from(parameter(held)));
            }
            out.push(b'~');
        }
        Named::Function(last) if plain => out.extend_from_slice(&[ESC, b'O', last]),
        Named::Function(last) => write_named(out, Named::Cursor(last), held),
        Named::F3 if plain => out.extend_from_slice(b"\x1bOR"),
        Named::F3 => write_named(out, Named::Tilde(13), held),
        Named::Enter if plain => out.push(b'\r'),
        Named::Enter if held == alt => out.extend_from_slice(b"\x1b\r"),
        Named::Enter => csi_u(out, 13, held),
        Named::NumpadEnter => out.push(b'\r'),
        Named::Tab if plain => out.push(b'\t'),
        Named::Tab if held == shift => out.extend_from_slice(b"\x1b[Z"),
        Named::Tab if held == alt => out.extend_from_slice(b"\x1b\t"),
        Named::Tab => csi_u(out, 9, held),
        Named::Backspace => {
            if held.alt {
                out.push(ESC);
            }
            out.push(if held.ctrl { 0x08 } else { 0x7f });
        }
        Named::Escape if plain => out.push(ESC),
        Named::Escape if held == alt => out.extend_from_slice(&[ESC, ESC]),
        Named::Escape => csi_u(out, 27, held),
    }
}

/// Writes `CSI code;m u` for `code` under `held`.
fn csi_u(out: &mut Vec<u8>, code: u32, held: Modifiers) {
    out.extend_from_slice(b"\x1b[");
    decimal(out, code);
    out.push(b';');
    decimal(out, u32::from(parameter(held)));
    out.push(b'u');
}

/// The modifier parameter of a sequence: one more than the bits of Shift (1), Alt (2), Ctrl (4)
/// and Super (8).
fn parameter(held: Modifiers) -> u8 {
    1 + u8::from(held.shift)
        + 2 * u8::from(held.alt)
        + 4 * u8::from(held.ctrl)
        + 8 * u8::from(held.super_)
}

/// Writes `value` in decimal.
fn decimal(out: &mut Vec<u8>, value: u32) {
    let mut digits = [0_u8; 10];
    let mut start = digits.len();
    let mut rest = value;
    loop {
        start -= 1;
        digits[start] = b'0' + (rest % 10) as u8;
        rest /= 10;
        if rest == 0 {
            break;
        }
    }
    out.extend_from_slice(&digits[start..]);
}

#[cfg(test)]
mod tests;
