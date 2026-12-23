use std::{
    error::Error,
    io,
    num::{NonZeroU8, NonZeroU32, NonZeroU64},
};

use orchbee_terminal_protocol::{
    EncodedInputMessage, Envelope, FOCUS_INPUT_BYTES, InputMessage, KEY_INPUT_HEADER_BYTES,
    KeyAction, MAXIMUM_INPUT_BYTES, MAXIMUM_KEY_TEXT_BYTES, MAXIMUM_PASTE_AUTO_INPUT_BYTES,
    MAXIMUM_PASTE_AUTO_INPUT_PAYLOAD_BYTES, MAXIMUM_REGION_GATED_PRESSES,
    MAXIMUM_SEMANTIC_INPUT_PAYLOAD_BYTES, MOUSE_INPUT_BYTES, MessageRole, MouseAction, MouseButton,
    PASTE_AUTO_INPUT_HEADER_BYTES, PASTE_INPUT_HEADER_BYTES, PROMPT_LINE_INPUT_HEADER_BYTES,
    PasteAutoInput, PasteInput, PayloadEncoding, PromptLineInput, ProtocolError, ProtocolErrorCode,
    REGION_GATED_KEY_INPUT_HEADER_BYTES, RegionGatedAction, RegionGatedKey, RegionGatedKeyInput,
    SCREEN_GATED_KEY_INPUT_BYTES, ScreenGatedAction, ScreenGatedKey, ScreenGatedKeyInput,
    ScreenGatedKeyRequest, ScreenGatedProcess, TEXT_INPUT_HEADER_BYTES, TerminalKeyCode, TextInput,
    decode_input_message, decode_transport_envelope, encode_input_message,
    encode_transport_envelope,
};

const KEY_FIXTURE: &[u8] = include_bytes!("../../../schemas/terminal/v1/fixtures/key-input.bin");
const TEXT_FIXTURE: &[u8] = include_bytes!("../../../schemas/terminal/v1/fixtures/text-input.bin");
const MOUSE_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/mouse-input.bin");
const FOCUS_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/focus-input.bin");
const PASTE_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/paste-input.bin");
const PASTE_AUTO_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/paste-auto-input.bin");
const PASTE_FILE_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/paste-file-input.bin");
const PROMPT_LINE_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/prompt-line-input.bin");
const SCREEN_GATED_KEY_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/screen-gated-key-input.bin");
const REGION_GATED_KEY_FIXTURE: &[u8] =
    include_bytes!("../../../schemas/terminal/v1/fixtures/region-gated-key-input.bin");

#[test]
fn every_canonical_semantic_input_decodes_and_reencodes_byte_for_byte() -> Result<(), Box<dyn Error>>
{
    for (kind, payload) in fixture_cases() {
        let decoded = decode_input_message(kind, MessageRole::Request, payload)?;
        let encoded = encode_input_message(&decoded)?;
        assert_eq!(encoded.kind, kind);
        assert_eq!(encoded.role, MessageRole::Request);
        assert_eq!(encoded.payload, payload);
    }
    Ok(())
}

#[test]
fn canonical_payloads_retain_complete_semantic_input_facts() -> Result<(), Box<dyn Error>> {
    let InputMessage::KeyInput(key) = decode_input_message(34, MessageRole::Request, KEY_FIXTURE)?
    else {
        return Err(fixture_error("key fixture decoded to the wrong variant").into());
    };
    assert_authority(key.attachment_id.to_text(), key.capability_revision);
    assert_eq!(key.action, KeyAction::Press);
    assert!(!key.composing);
    assert!(key.modifiers.shift);
    assert!(key.modifiers.shift_right);
    assert!(key.consumed_modifiers.shift);
    assert!(!key.consumed_modifiers.shift_right);
    assert_eq!(key.key.as_str(), "KeyA");
    assert!(key.option_as_alt);
    assert_eq!(key.text, "A");
    assert_eq!(key.unshifted_codepoint, u32::from('a'));

    let InputMessage::TextInput(text) =
        decode_input_message(35, MessageRole::Request, TEXT_FIXTURE)?
    else {
        return Err(fixture_error("text fixture decoded to the wrong variant").into());
    };
    assert_authority(text.attachment_id.to_text(), text.capability_revision);
    assert_eq!(text.text, "中文");

    let InputMessage::MouseInput(mouse) =
        decode_input_message(36, MessageRole::Request, MOUSE_FIXTURE)?
    else {
        return Err(fixture_error("mouse fixture decoded to the wrong variant").into());
    };
    assert_authority(mouse.attachment_id.to_text(), mouse.capability_revision);
    assert_eq!(mouse.action, MouseAction::Motion);
    assert_eq!(mouse.button, Some(MouseButton::Left));
    assert!(mouse.modifiers.alt);
    assert_eq!(mouse.pressed_buttons, 1);
    assert_eq!(mouse.x, 10.5);
    assert_eq!(mouse.y, -2.25);

    let InputMessage::FocusInput(focus) =
        decode_input_message(37, MessageRole::Request, FOCUS_FIXTURE)?
    else {
        return Err(fixture_error("focus fixture decoded to the wrong variant").into());
    };
    assert_authority(focus.attachment_id.to_text(), focus.capability_revision);
    assert!(focus.focused);

    let InputMessage::PasteInput(paste) =
        decode_input_message(38, MessageRole::Request, PASTE_FIXTURE)?
    else {
        return Err(fixture_error("paste fixture decoded to the wrong variant").into());
    };
    assert_authority(paste.attachment_id.to_text(), paste.capability_revision);
    assert!(paste.bracketed);
    assert_eq!(paste.text, "line 1\nline 2");

    let InputMessage::PasteAutoInput(paste) =
        decode_input_message(39, MessageRole::Request, PASTE_AUTO_FIXTURE)?
    else {
        return Err(fixture_error("paste-auto fixture decoded to the wrong variant").into());
    };
    assert_authority(paste.attachment_id.to_text(), paste.capability_revision);
    assert_eq!(paste.content, b"\x02\x80\xff\x1b\r\nraw-paste".as_slice());
    assert!(!paste.clipboard);

    let InputMessage::PasteFileInput(file) =
        decode_input_message(87, MessageRole::Request, PASTE_FILE_FIXTURE)?
    else {
        return Err(fixture_error("paste-file fixture decoded to the wrong variant").into());
    };
    assert_authority(file.attachment_id.to_text(), file.capability_revision);
    assert_eq!(file.media_type, "image/png");
    assert_eq!(
        file.path,
        "/home/orchbee/.cache/orchbee/terminal-files/截图 1.png"
    );

    let InputMessage::PromptLineInput(line) =
        decode_input_message(84, MessageRole::Request, PROMPT_LINE_FIXTURE)?
    else {
        return Err(fixture_error("prompt-line fixture decoded to the wrong variant").into());
    };
    assert_authority(line.attachment_id.to_text(), line.capability_revision);
    assert!(line.right_arrow);
    assert_eq!(line.content, "codex resume '中文'");

    let InputMessage::ScreenGatedKeyInput(gated) =
        decode_input_message(85, MessageRole::Request, SCREEN_GATED_KEY_FIXTURE)?
    else {
        return Err(fixture_error("screen-gated fixture decoded to the wrong variant").into());
    };
    assert_authority(gated.attachment_id.to_text(), gated.capability_revision);
    assert_eq!(gated.action, ScreenGatedAction::Key(fixture_gated_key()?));

    let InputMessage::RegionGatedKeyInput(region) =
        decode_input_message(88, MessageRole::Request, REGION_GATED_KEY_FIXTURE)?
    else {
        return Err(fixture_error("region-gated fixture decoded to the wrong variant").into());
    };
    assert_authority(region.attachment_id.to_text(), region.capability_revision);
    let pressed = |key: u8, count: u8| {
        RegionGatedKey::from_code(key)
            .zip(NonZeroU8::new(count))
            .map(|(key, count)| RegionGatedAction::Key { key, count })
    };
    assert_eq!(Some(region.action), pressed(b'2', 1));
    let request = region.request;
    assert_eq!(
        (
            request.pid.get(),
            request.creation_time.get(),
            request.generation.get()
        ),
        (4242, 133_769_000_000_000_000, 3)
    );
    assert_eq!((request.revision, request.age_milliseconds), (41, 250));
    let geometry = request.region;
    assert_eq!(
        (
            geometry.columns.get(),
            geometry.rows.get(),
            geometry.first_row,
            geometry.row_count.get()
        ),
        (120, 40, 30, 2)
    );
    assert_eq!(geometry.digest[..4], [0x9f, 0x03, 0xed, 0x07]);
    Ok(())
}

#[test]
fn every_semantic_input_uses_the_same_nonzero_little_endian_authority_header()
-> Result<(), Box<dyn Error>> {
    for (kind, payload) in fixture_cases() {
        assert_eq!(payload.get(..16), Some([0x22; 16].as_slice()));
        assert_eq!(payload.get(16..24), Some(7_u64.to_le_bytes().as_slice()));

        let mut zero_identity = payload.to_vec();
        zero_identity
            .get_mut(..16)
            .ok_or_else(|| fixture_error("fixture authority identity is truncated"))?
            .fill(0);
        assert_code(
            decode_input_message(kind, MessageRole::Request, &zero_identity),
            ProtocolErrorCode::InvalidIdentifier,
        );

        let mut zero_revision = payload.to_vec();
        write_u64(&mut zero_revision, 16, 0)?;
        assert_code(
            decode_input_message(kind, MessageRole::Request, &zero_revision),
            ProtocolErrorCode::InvalidField,
        );

        let mut maximum_revision = payload.to_vec();
        write_u64(&mut maximum_revision, 16, u64::MAX)?;
        let decoded = decode_input_message(kind, MessageRole::Request, &maximum_revision)?;
        assert_eq!(encode_input_message(&decoded)?.payload, maximum_revision);
    }
    Ok(())
}

#[test]
fn key_input_enforces_actions_flags_modifiers_lengths_and_unicode() -> Result<(), Box<dyn Error>> {
    let mut invalid_action = KEY_FIXTURE.to_vec();
    invalid_action[24] = 3;
    assert_payload_code(34, &invalid_action, ProtocolErrorCode::InvalidField);

    let mut unknown_flag = KEY_FIXTURE.to_vec();
    unknown_flag[25] |= 1 << 2;
    assert_payload_code(34, &unknown_flag, ProtocolErrorCode::UnknownRequiredFlag);

    let mut unknown_modifier = KEY_FIXTURE.to_vec();
    write_u16(&mut unknown_modifier, 26, 1 << 12)?;
    assert_payload_code(
        34,
        &unknown_modifier,
        ProtocolErrorCode::UnknownRequiredFlag,
    );

    let mut side_without_base = KEY_FIXTURE.to_vec();
    write_u16(&mut side_without_base, 26, 1 << 6)?;
    assert_payload_code(34, &side_without_base, ProtocolErrorCode::InvalidField);

    let mut consumed_but_inactive = KEY_FIXTURE.to_vec();
    write_u16(&mut consumed_but_inactive, 28, 1 << 1)?;
    assert_payload_code(34, &consumed_but_inactive, ProtocolErrorCode::InvalidField);

    for codepoint in [0x00d800, 0x11_0000] {
        let mut invalid_codepoint = KEY_FIXTURE.to_vec();
        write_u32(&mut invalid_codepoint, 32, codepoint)?;
        assert_payload_code(34, &invalid_codepoint, ProtocolErrorCode::InvalidField);
    }

    let mut malformed_key = KEY_FIXTURE.to_vec();
    malformed_key[40] = 0xff;
    assert_payload_code(34, &malformed_key, ProtocolErrorCode::InvalidUtf8);

    let mut unknown_key = KEY_FIXTURE.to_vec();
    unknown_key[43] = b'0';
    assert_payload_code(34, &unknown_key, ProtocolErrorCode::InvalidField);

    let mut mismatched_key_length = KEY_FIXTURE.to_vec();
    write_u16(&mut mismatched_key_length, 30, 3)?;
    assert_payload_code(
        34,
        &mismatched_key_length,
        ProtocolErrorCode::LengthMismatch,
    );

    let mut oversized_declared_text = KEY_FIXTURE.to_vec();
    write_u32(
        &mut oversized_declared_text,
        36,
        u32::try_from(MAXIMUM_KEY_TEXT_BYTES)? + 1,
    )?;
    assert_payload_code(
        34,
        &oversized_declared_text,
        ProtocolErrorCode::LimitExceeded,
    );

    assert_eq!(TerminalKeyCode::parse("F1")?.as_str(), "F1");
    assert_eq!(TerminalKeyCode::parse("F25")?.as_str(), "F25");
    assert_code(
        TerminalKeyCode::parse("F+1"),
        ProtocolErrorCode::InvalidField,
    );

    let InputMessage::KeyInput(mut key) =
        decode_input_message(34, MessageRole::Request, KEY_FIXTURE)?
    else {
        return Err(fixture_error("key fixture decoded to the wrong variant").into());
    };
    key.text = "a".repeat(MAXIMUM_KEY_TEXT_BYTES);
    assert!(encode_input_message(&InputMessage::KeyInput(key.clone())).is_ok());
    key.text.push('a');
    assert_code(
        encode_input_message(&InputMessage::KeyInput(key)),
        ProtocolErrorCode::InvalidField,
    );
    Ok(())
}

#[test]
fn text_and_paste_enforce_utf8_exact_lengths_flags_and_bounds() -> Result<(), Box<dyn Error>> {
    let mut zero_declared_text = TEXT_FIXTURE.to_vec();
    write_u32(&mut zero_declared_text, 24, 0)?;
    assert_payload_code(35, &zero_declared_text, ProtocolErrorCode::LengthMismatch);
    let header_only_text = authority_payload(TEXT_INPUT_HEADER_BYTES, 7)?;
    assert_payload_code(35, &header_only_text, ProtocolErrorCode::InvalidField);
    let mut malformed_text = TEXT_FIXTURE.to_vec();
    malformed_text[28] = 0xff;
    assert_payload_code(35, &malformed_text, ProtocolErrorCode::InvalidUtf8);

    let mut unknown_paste_flag = PASTE_FIXTURE.to_vec();
    unknown_paste_flag[24] = 2;
    assert_payload_code(
        38,
        &unknown_paste_flag,
        ProtocolErrorCode::UnknownRequiredFlag,
    );
    for offset in [25, 26, 27] {
        let mut reserved = PASTE_FIXTURE.to_vec();
        reserved[offset] = 1;
        assert_payload_code(38, &reserved, ProtocolErrorCode::UnknownRequiredFlag);
    }
    let mut zero_declared_paste = PASTE_FIXTURE.to_vec();
    write_u32(&mut zero_declared_paste, 28, 0)?;
    assert_payload_code(38, &zero_declared_paste, ProtocolErrorCode::LengthMismatch);

    for (kind, header_bytes, variant) in [
        (35, TEXT_INPUT_HEADER_BYTES, false),
        (38, PASTE_INPUT_HEADER_BYTES, true),
    ] {
        let text = "a".repeat(MAXIMUM_INPUT_BYTES);
        let value = if variant {
            InputMessage::PasteInput(PasteInput {
                attachment_id: fixture_attachment_id()?,
                bracketed: false,
                capability_revision: NonZeroU64::new(7)
                    .ok_or_else(|| fixture_error("fixture revision is zero"))?,
                text,
            })
        } else {
            InputMessage::TextInput(TextInput {
                attachment_id: fixture_attachment_id()?,
                capability_revision: NonZeroU64::new(7)
                    .ok_or_else(|| fixture_error("fixture revision is zero"))?,
                text,
            })
        };
        let encoded = encode_input_message(&value)?;
        assert_eq!(encoded.kind, kind);
        assert_eq!(encoded.payload.len(), header_bytes + MAXIMUM_INPUT_BYTES);
        let mut oversized = value;
        match &mut oversized {
            InputMessage::TextInput(value) => value.text.push('a'),
            InputMessage::PasteInput(value) => value.text.push('a'),
            _ => return Err(fixture_error("text boundary used the wrong variant").into()),
        }
        assert_code(
            encode_input_message(&oversized),
            ProtocolErrorCode::InvalidField,
        );
    }
    Ok(())
}

#[test]
fn semantic_text_preserves_a_leading_unicode_bom() -> Result<(), Box<dyn Error>> {
    for (kind, fixture) in [(35, TEXT_FIXTURE), (38, PASTE_FIXTURE)] {
        let mut value = decode_input_message(kind, MessageRole::Request, fixture)?;
        match &mut value {
            InputMessage::TextInput(value) => value.text = "\u{feff}".to_owned(),
            InputMessage::PasteInput(value) => value.text = "\u{feff}".to_owned(),
            _ => return Err(fixture_error("BOM case decoded to the wrong variant").into()),
        }
        let encoded = encode_input_message(&value)?;
        assert_eq!(
            encoded.payload.get(encoded.payload.len() - 3..),
            Some([0xef, 0xbb, 0xbf].as_slice())
        );
        assert_eq!(
            decode_input_message(kind, MessageRole::Request, &encoded.payload)?,
            value
        );
    }
    Ok(())
}

#[test]
fn mouse_input_enforces_float_modifier_button_and_motion_invariants() -> Result<(), Box<dyn Error>>
{
    for (offset, code) in [
        (24, ProtocolErrorCode::InvalidField),
        (25, ProtocolErrorCode::InvalidField),
    ] {
        let mut invalid = MOUSE_FIXTURE.to_vec();
        invalid[offset] = if offset == 24 { 3 } else { 12 };
        assert_payload_code(36, &invalid, code);
    }
    let mut unknown_modifier = MOUSE_FIXTURE.to_vec();
    write_u16(&mut unknown_modifier, 26, 1 << 12)?;
    assert_payload_code(
        36,
        &unknown_modifier,
        ProtocolErrorCode::UnknownRequiredFlag,
    );
    let mut reserved = MOUSE_FIXTURE.to_vec();
    reserved[38] = 1;
    assert_payload_code(36, &reserved, ProtocolErrorCode::UnknownRequiredFlag);
    let mut pressed_overflow = MOUSE_FIXTURE.to_vec();
    write_u16(&mut pressed_overflow, 36, 1 << 11)?;
    assert_payload_code(36, &pressed_overflow, ProtocolErrorCode::InvalidField);
    let mut infinite = MOUSE_FIXTURE.to_vec();
    write_u32(&mut infinite, 28, f32::INFINITY.to_bits())?;
    assert_payload_code(36, &infinite, ProtocolErrorCode::InvalidField);

    let InputMessage::MouseInput(mut mouse) =
        decode_input_message(36, MessageRole::Request, MOUSE_FIXTURE)?
    else {
        return Err(fixture_error("mouse fixture decoded to the wrong variant").into());
    };
    mouse.button = None;
    assert_code(
        encode_input_message(&InputMessage::MouseInput(mouse)),
        ProtocolErrorCode::InvalidField,
    );

    let InputMessage::MouseInput(mut mouse) =
        decode_input_message(36, MessageRole::Request, MOUSE_FIXTURE)?
    else {
        return Err(fixture_error("mouse fixture decoded to the wrong variant").into());
    };
    mouse.button = Some(MouseButton::Right);
    assert_code(
        encode_input_message(&InputMessage::MouseInput(mouse)),
        ProtocolErrorCode::InvalidField,
    );

    let InputMessage::MouseInput(mut wheel) =
        decode_input_message(36, MessageRole::Request, MOUSE_FIXTURE)?
    else {
        return Err(fixture_error("mouse fixture decoded to the wrong variant").into());
    };
    wheel.action = MouseAction::Press;
    wheel.button = Some(MouseButton::Four);
    wheel.pressed_buttons = 0;
    wheel.x = f32::MAX;
    wheel.y = -f32::MAX;
    let encoded = encode_input_message(&InputMessage::MouseInput(wheel))?;
    assert_eq!(encoded.payload.len(), MOUSE_INPUT_BYTES);

    wheel.x = f32::NAN;
    assert_code(
        encode_input_message(&InputMessage::MouseInput(wheel)),
        ProtocolErrorCode::InvalidField,
    );
    Ok(())
}

#[test]
fn focus_and_all_semantic_kinds_have_exact_physical_boundaries() -> Result<(), Box<dyn Error>> {
    assert_eq!(KEY_INPUT_HEADER_BYTES, 40);
    assert_eq!(TEXT_INPUT_HEADER_BYTES, 28);
    assert_eq!(PASTE_INPUT_HEADER_BYTES, 32);
    assert_eq!(PASTE_AUTO_INPUT_HEADER_BYTES, 32);
    assert_eq!(MOUSE_INPUT_BYTES, 40);
    assert_eq!(FOCUS_INPUT_BYTES, 28);
    assert_eq!(
        MAXIMUM_SEMANTIC_INPUT_PAYLOAD_BYTES,
        PASTE_INPUT_HEADER_BYTES + MAXIMUM_INPUT_BYTES
    );
    assert_eq!(
        MAXIMUM_PASTE_AUTO_INPUT_PAYLOAD_BYTES,
        PASTE_AUTO_INPUT_HEADER_BYTES + MAXIMUM_PASTE_AUTO_INPUT_BYTES
    );

    assert_code(
        decode_input_message(37, MessageRole::Request, &FOCUS_FIXTURE[..27]),
        ProtocolErrorCode::Truncated,
    );
    let mut long_focus = FOCUS_FIXTURE.to_vec();
    long_focus.push(0);
    assert_payload_code(37, &long_focus, ProtocolErrorCode::LengthMismatch);
    for (offset, value) in [(24, 2), (25, 1), (26, 1), (27, 1)] {
        let mut invalid = FOCUS_FIXTURE.to_vec();
        invalid[offset] = value;
        assert_payload_code(37, &invalid, ProtocolErrorCode::UnknownRequiredFlag);
    }

    assert_code(
        decode_input_message(36, MessageRole::Request, &MOUSE_FIXTURE[..39]),
        ProtocolErrorCode::Truncated,
    );
    let mut long_mouse = MOUSE_FIXTURE.to_vec();
    long_mouse.push(0);
    assert_payload_code(36, &long_mouse, ProtocolErrorCode::LengthMismatch);

    let oversized = vec![0; MAXIMUM_SEMANTIC_INPUT_PAYLOAD_BYTES + 1];
    assert_payload_code(34, &oversized, ProtocolErrorCode::LimitExceeded);
    assert_payload_code(38, &oversized, ProtocolErrorCode::LimitExceeded);
    assert_payload_code(39, &oversized, ProtocolErrorCode::LimitExceeded);

    for (kind, role) in [
        (34, MessageRole::Response),
        (34, MessageRole::Event),
        (35, MessageRole::Response),
        (36, MessageRole::Event),
        (37, MessageRole::Response),
        (38, MessageRole::Event),
        (39, MessageRole::Response),
        (39, MessageRole::Event),
    ] {
        assert_code(
            decode_input_message(kind, role, KEY_FIXTURE),
            ProtocolErrorCode::InvalidField,
        );
    }
    Ok(())
}

#[test]
fn paste_auto_input_carries_opaque_bytes_with_exact_bounds() -> Result<(), Box<dyn Error>> {
    let decoded = decode_input_message(39, MessageRole::Request, PASTE_AUTO_FIXTURE)?;
    let encoded = encode_input_message(&decoded)?;
    assert_eq!(encoded.kind, 39);
    assert_eq!(encoded.role, MessageRole::Request);
    assert_eq!(encoded.payload, PASTE_AUTO_FIXTURE);

    // Flag bit 0 says the paste came from the clipboard; every other flag bit and reserved byte
    // stays refused.
    let mut clipboard = PASTE_AUTO_FIXTURE.to_vec();
    clipboard[24] = 1;
    let InputMessage::PasteAutoInput(paste) =
        decode_input_message(39, MessageRole::Request, &clipboard)?
    else {
        return Err(fixture_error("paste-auto fixture decoded to the wrong variant").into());
    };
    assert!(paste.clipboard);
    assert_eq!(
        encode_input_message(&InputMessage::PasteAutoInput(paste))?.payload,
        clipboard
    );
    for (offset, value) in [(24, 1 << 1), (25, 1), (26, 1), (27, 1)] {
        let mut invalid = PASTE_AUTO_FIXTURE.to_vec();
        invalid[offset] = value;
        assert_payload_code(39, &invalid, ProtocolErrorCode::UnknownRequiredFlag);
    }

    let mut mismatched = PASTE_AUTO_FIXTURE.to_vec();
    write_u32(&mut mismatched, 28, 0)?;
    assert_payload_code(39, &mismatched, ProtocolErrorCode::LengthMismatch);

    let header_only = authority_payload(PASTE_AUTO_INPUT_HEADER_BYTES, 7)?;
    assert_payload_code(39, &header_only, ProtocolErrorCode::InvalidField);

    assert_code(
        decode_input_message(39, MessageRole::Request, &PASTE_AUTO_FIXTURE[..31]),
        ProtocolErrorCode::Truncated,
    );

    let attachment_id = fixture_attachment_id()?;
    let capability_revision =
        NonZeroU64::new(7).ok_or_else(|| fixture_error("fixture revision is zero"))?;
    for length in [1, MAXIMUM_PASTE_AUTO_INPUT_BYTES] {
        let content = vec![0xff; length];
        let encoded = encode_input_message(&InputMessage::PasteAutoInput(PasteAutoInput {
            attachment_id,
            capability_revision,
            clipboard: false,
            content: content.clone(),
        }))?;
        assert_eq!(
            encoded.payload.len(),
            PASTE_AUTO_INPUT_HEADER_BYTES + length
        );
        let decoded = decode_input_message(39, MessageRole::Request, &encoded.payload)?;
        assert_eq!(
            decoded,
            InputMessage::PasteAutoInput(PasteAutoInput {
                attachment_id,
                capability_revision,
                clipboard: false,
                content,
            })
        );
    }
    for length in [0, MAXIMUM_PASTE_AUTO_INPUT_BYTES + 1] {
        assert_code(
            encode_input_message(&InputMessage::PasteAutoInput(PasteAutoInput {
                attachment_id,
                capability_revision,
                clipboard: false,
                content: vec![0x61; length],
            })),
            ProtocolErrorCode::InvalidField,
        );
    }
    Ok(())
}

#[test]
fn prompt_line_input_admits_only_one_bounded_control_free_line() -> Result<(), Box<dyn Error>> {
    let mut unknown_flag = PROMPT_LINE_FIXTURE.to_vec();
    unknown_flag[24] |= 1 << 1;
    assert_payload_code(84, &unknown_flag, ProtocolErrorCode::UnknownRequiredFlag);
    for offset in 25..28 {
        let mut reserved = PROMPT_LINE_FIXTURE.to_vec();
        reserved[offset] = 1;
        assert_payload_code(84, &reserved, ProtocolErrorCode::UnknownRequiredFlag);
    }

    let mut mismatched = PROMPT_LINE_FIXTURE.to_vec();
    write_u32(&mut mismatched, 28, 0)?;
    assert_payload_code(84, &mismatched, ProtocolErrorCode::LengthMismatch);
    assert_code(
        decode_input_message(84, MessageRole::Request, &PROMPT_LINE_FIXTURE[..31]),
        ProtocolErrorCode::Truncated,
    );

    let mut malformed = PROMPT_LINE_FIXTURE.to_vec();
    malformed[PROMPT_LINE_INPUT_HEADER_BYTES] = 0xff;
    assert_payload_code(84, &malformed, ProtocolErrorCode::InvalidUtf8);
    for control in [0x00, 0x09, 0x0d, 0x1b, 0x1f, 0x7f] {
        let mut line = PROMPT_LINE_FIXTURE.to_vec();
        line[PROMPT_LINE_INPUT_HEADER_BYTES] = control;
        assert_payload_code(84, &line, ProtocolErrorCode::InvalidField);
    }

    let attachment_id = fixture_attachment_id()?;
    let capability_revision =
        NonZeroU64::new(7).ok_or_else(|| fixture_error("fixture revision is zero"))?;
    let line = |content: String, right_arrow: bool| {
        InputMessage::PromptLineInput(PromptLineInput {
            attachment_id,
            capability_revision,
            right_arrow,
            content,
        })
    };
    for (length, right_arrow) in [(1, false), (MAXIMUM_PASTE_AUTO_INPUT_BYTES, true)] {
        let value = line("a".repeat(length), right_arrow);
        let encoded = encode_input_message(&value)?;
        assert_eq!(
            encoded.payload.len(),
            PROMPT_LINE_INPUT_HEADER_BYTES + length
        );
        assert_eq!(encoded.payload[24], u8::from(right_arrow));
        assert_eq!(
            decode_input_message(84, MessageRole::Request, &encoded.payload)?,
            value
        );
    }
    for content in [
        String::new(),
        "a".repeat(MAXIMUM_PASTE_AUTO_INPUT_BYTES + 1),
        "line\r".to_owned(),
    ] {
        assert_code(
            encode_input_message(&line(content, false)),
            ProtocolErrorCode::InvalidField,
        );
    }
    Ok(())
}

#[test]
fn semantic_input_composes_with_the_transport_envelope() -> Result<(), Box<dyn Error>> {
    for (kind, payload) in fixture_cases() {
        let value = decode_input_message(kind, MessageRole::Request, payload)?;
        let EncodedInputMessage {
            kind,
            payload,
            role,
        } = encode_input_message(&value)?;
        let record = encode_transport_envelope(&Envelope {
            correlation_id: None,
            host_epoch: None,
            kind,
            optional_message: false,
            payload: &payload,
            payload_encoding: PayloadEncoding::RawBytes,
            protocol: orchbee_terminal_protocol::CURRENT_PROTOCOL_VERSION,
            role,
        })?;
        let envelope = decode_transport_envelope(&record)?;
        assert_eq!(envelope.payload_encoding, PayloadEncoding::RawBytes);
        assert_eq!(
            decode_input_message(envelope.kind, envelope.role, envelope.payload)?,
            value
        );
    }
    Ok(())
}

/// Key and prompt inputs name one frame and one process. A hold carries neither.
#[test]
fn screen_gated_input_checks_each_admitted_shape() -> Result<(), Box<dyn Error>> {
    let mut unknown_flag = SCREEN_GATED_KEY_FIXTURE.to_vec();
    unknown_flag[25] = 1 << 2;
    assert_payload_code(85, &unknown_flag, ProtocolErrorCode::UnknownRequiredFlag);
    for offset in 26..28 {
        let mut reserved = SCREEN_GATED_KEY_FIXTURE.to_vec();
        reserved[offset] = 1;
        assert_payload_code(85, &reserved, ProtocolErrorCode::UnknownRequiredFlag);
    }
    assert_code(
        decode_input_message(85, MessageRole::Request, &SCREEN_GATED_KEY_FIXTURE[..63]),
        ProtocolErrorCode::Truncated,
    );
    let mut longer = SCREEN_GATED_KEY_FIXTURE.to_vec();
    longer.push(0);
    assert_payload_code(85, &longer, ProtocolErrorCode::LengthMismatch);

    // Any key code but Enter, a missing process or generation, and a first-seen revision after
    // the frame are all refused.
    for key in [0, 2, 0x0d, 0x1b, b'y', 0xff] {
        let mut other_key = SCREEN_GATED_KEY_FIXTURE.to_vec();
        other_key[24] = key;
        assert_payload_code(85, &other_key, ProtocolErrorCode::InvalidField);
    }
    let mut no_process = SCREEN_GATED_KEY_FIXTURE.to_vec();
    write_u32(&mut no_process, 28, 0)?;
    assert_payload_code(85, &no_process, ProtocolErrorCode::InvalidField);
    let mut no_generation = SCREEN_GATED_KEY_FIXTURE.to_vec();
    write_u64(&mut no_generation, 32, 0)?;
    assert_payload_code(85, &no_generation, ProtocolErrorCode::InvalidField);
    let mut first_after = SCREEN_GATED_KEY_FIXTURE.to_vec();
    write_u64(&mut first_after, 48, 42)?;
    assert_payload_code(85, &first_after, ProtocolErrorCode::InvalidField);

    let attachment_id = fixture_attachment_id()?;
    let capability_revision =
        NonZeroU64::new(7).ok_or_else(|| fixture_error("fixture revision is zero"))?;
    let input = |action| {
        InputMessage::ScreenGatedKeyInput(ScreenGatedKeyInput {
            attachment_id,
            capability_revision,
            action,
        })
    };
    let key = input(ScreenGatedAction::Key(fixture_gated_key()?));
    assert_eq!(
        encode_input_message(&key)?.payload,
        SCREEN_GATED_KEY_FIXTURE
    );
    let mut backwards = fixture_gated_key()?;
    backwards.first_revision = backwards.revision + 1;
    assert_code(
        encode_input_message(&input(ScreenGatedAction::Key(backwards))),
        ProtocolErrorCode::InvalidField,
    );

    // A hold carries the authority and its flag, and nothing else.
    let hold = encode_input_message(&input(ScreenGatedAction::Hold))?;
    assert_eq!(hold.payload.len(), SCREEN_GATED_KEY_INPUT_BYTES);
    assert_eq!(hold.payload[25], 1);
    assert!(
        hold.payload[26..].iter().all(|byte| *byte == 0) && hold.payload[24] == 0,
        "a hold names no key, process or frame"
    );
    assert_eq!(
        decode_input_message(85, MessageRole::Request, &hold.payload)?,
        input(ScreenGatedAction::Hold)
    );
    for offset in [24, 28, 32, 40, 48, 56] {
        let mut named = hold.payload.clone();
        named[offset] = 1;
        assert_payload_code(85, &named, ProtocolErrorCode::InvalidField);
    }
    let prompt = |right_arrow| -> Result<_, io::Error> {
        Ok(input(ScreenGatedAction::Prompt {
            request: fixture_gated_key()?,
            content: "继续".into(),
            right_arrow,
        }))
    };
    for (right_arrow, flag) in [(false, 2), (true, 6)] {
        let prompt = prompt(right_arrow)?;
        let encoded = encode_input_message(&prompt)?;
        assert_eq!(encoded.payload[25], flag);
        assert_eq!(&encoded.payload[64..], "继续".as_bytes());
        assert_eq!(
            decode_input_message(85, MessageRole::Request, &encoded.payload)?,
            prompt
        );
    }
    let mut invalid = encode_input_message(&prompt(false)?)?.payload;
    invalid[25] |= 1;
    assert_payload_code(85, &invalid, ProtocolErrorCode::UnknownRequiredFlag);
    invalid[25] = 2;
    invalid[64] = b'\n';
    invalid.truncate(65);
    assert_payload_code(85, &invalid, ProtocolErrorCode::InvalidField);
    assert_payload_code(85, &invalid[..64], ProtocolErrorCode::InvalidField);
    invalid.resize(
        SCREEN_GATED_KEY_INPUT_BYTES
            + orchbee_terminal_protocol::MAXIMUM_PASTE_AUTO_INPUT_BYTES
            + 1,
        b'x',
    );
    assert_payload_code(85, &invalid, ProtocolErrorCode::LimitExceeded);
    Ok(())
}

/// A region-gated input names one key of its set, pressed more than once only where that moves or
/// deletes, or one paste, and rows inside its geometry.
#[test]
fn region_gated_input_checks_each_admitted_shape() -> Result<(), Box<dyn Error>> {
    for (offset, value) in [(26, 1), (27, 1)] {
        let mut flagged = REGION_GATED_KEY_FIXTURE.to_vec();
        flagged[offset] = value;
        assert_payload_code(88, &flagged, ProtocolErrorCode::UnknownRequiredFlag);
    }
    assert_payload_code(
        88,
        &REGION_GATED_KEY_FIXTURE[..REGION_GATED_KEY_INPUT_HEADER_BYTES - 1],
        ProtocolErrorCode::Truncated,
    );
    let mut longer = REGION_GATED_KEY_FIXTURE.to_vec();
    longer.push(b'x');
    assert_payload_code(88, &longer, ProtocolErrorCode::LengthMismatch);
    for key in [31, b' ', b'/', 0x7f, 0xff] {
        let mut other_key = REGION_GATED_KEY_FIXTURE.to_vec();
        other_key[24] = key;
        assert_payload_code(88, &other_key, ProtocolErrorCode::InvalidField);
    }
    // Only a key that moves or deletes is pressed more than once.
    let down = RegionGatedKey::ARROW_DOWN.code();
    for (key, count) in [(b'2', 0), (b'2', 2), (down, 0), (down, 65)] {
        let mut pressed = REGION_GATED_KEY_FIXTURE.to_vec();
        pressed[24..26].copy_from_slice(&[key, count]);
        assert_payload_code(88, &pressed, ProtocolErrorCode::InvalidField);
    }
    for (offset, width) in [(28, 4), (32, 8), (56, 8), (64, 2), (66, 2), (70, 2)] {
        let mut zero = REGION_GATED_KEY_FIXTURE.to_vec();
        write_bytes(&mut zero, offset, &vec![0; width])?;
        assert_payload_code(88, &zero, ProtocolErrorCode::InvalidField);
    }
    let mut below = REGION_GATED_KEY_FIXTURE.to_vec();
    write_bytes(&mut below, 68, &39_u16.to_le_bytes())?;
    assert_payload_code(88, &below, ProtocolErrorCode::InvalidField);

    let InputMessage::RegionGatedKeyInput(fixture) =
        decode_input_message(88, MessageRole::Request, REGION_GATED_KEY_FIXTURE)?
    else {
        return Err(fixture_error("region-gated fixture decoded to the wrong variant").into());
    };
    let paste = |content: &str| {
        InputMessage::RegionGatedKeyInput(RegionGatedKeyInput {
            action: RegionGatedAction::Paste(content.to_owned()),
            ..fixture.clone()
        })
    };
    let pasted = encode_input_message(&paste("第一行\n\tsecond"))?;
    assert_eq!(pasted.payload[24..26], [0, 0]);
    assert_eq!(
        &pasted.payload[REGION_GATED_KEY_INPUT_HEADER_BYTES..],
        "第一行\n\tsecond".as_bytes()
    );
    assert_eq!(
        decode_input_message(88, MessageRole::Request, &pasted.payload)?,
        paste("第一行\n\tsecond")
    );
    for content in ["", "a\rb", "a\u{1b}b", "a\u{7f}"] {
        assert_code(
            encode_input_message(&paste(content)),
            ProtocolErrorCode::InvalidField,
        );
        let mut raw = pasted.payload[..REGION_GATED_KEY_INPUT_HEADER_BYTES].to_vec();
        raw.extend_from_slice(content.as_bytes());
        assert_payload_code(88, &raw, ProtocolErrorCode::InvalidField);
    }
    let mut invalid_utf8 = pasted.payload[..REGION_GATED_KEY_INPUT_HEADER_BYTES].to_vec();
    invalid_utf8.push(0xff);
    assert_payload_code(88, &invalid_utf8, ProtocolErrorCode::InvalidUtf8);
    invalid_utf8.resize(
        REGION_GATED_KEY_INPUT_HEADER_BYTES
            + orchbee_terminal_protocol::MAXIMUM_PASTE_AUTO_INPUT_BYTES
            + 1,
        b'x',
    );
    assert_payload_code(88, &invalid_utf8, ProtocolErrorCode::LimitExceeded);
    for key in (0..=u8::MAX).filter_map(RegionGatedKey::from_code) {
        let most = if key.repeats() {
            MAXIMUM_REGION_GATED_PRESSES
        } else {
            1
        };
        let count = NonZeroU8::new(most).ok_or("a key is pressed at least once")?;
        let typed = InputMessage::RegionGatedKeyInput(RegionGatedKeyInput {
            action: RegionGatedAction::Key { key, count },
            ..fixture.clone()
        });
        let encoded = encode_input_message(&typed)?;
        assert_eq!(encoded.payload[24..26], [key.code(), count.get()]);
        assert_eq!(
            decode_input_message(88, MessageRole::Request, &encoded.payload)?,
            typed
        );
    }
    Ok(())
}

fn fixture_gated_key() -> Result<ScreenGatedKeyRequest, io::Error> {
    Ok(ScreenGatedKeyRequest {
        key: ScreenGatedKey::Enter,
        process: ScreenGatedProcess {
            pid: NonZeroU32::new(4242).ok_or_else(|| fixture_error("fixture pid is zero"))?,
            creation_time: 133_769_000_000_000_000,
        },
        generation: NonZeroU64::new(3)
            .ok_or_else(|| fixture_error("fixture generation is zero"))?,
        revision: 41,
        first_revision: 40,
    })
}

fn fixture_cases() -> [(u16, &'static [u8]); 10] {
    [
        (34, KEY_FIXTURE),
        (35, TEXT_FIXTURE),
        (36, MOUSE_FIXTURE),
        (37, FOCUS_FIXTURE),
        (38, PASTE_FIXTURE),
        (39, PASTE_AUTO_FIXTURE),
        (84, PROMPT_LINE_FIXTURE),
        (85, SCREEN_GATED_KEY_FIXTURE),
        (87, PASTE_FILE_FIXTURE),
        (88, REGION_GATED_KEY_FIXTURE),
    ]
}

fn fixture_attachment_id() -> Result<orchbee_terminal_protocol::AttachmentId, ProtocolError> {
    orchbee_terminal_protocol::AttachmentId::parse(&"22".repeat(16)).map_err(|_error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidIdentifier,
            "fixture attachment identity is invalid",
        )
    })
}

fn assert_authority(attachment_id: String, capability_revision: NonZeroU64) {
    assert_eq!(attachment_id, "22".repeat(16));
    assert_eq!(capability_revision.get(), 7);
}

fn authority_payload(length: usize, revision: u64) -> Result<Vec<u8>, io::Error> {
    let mut payload = vec![0; length];
    payload
        .get_mut(..16)
        .ok_or_else(|| fixture_error("authority payload identity is truncated"))?
        .fill(0x22);
    write_u64(&mut payload, 16, revision)?;
    Ok(payload)
}

fn write_u16(payload: &mut [u8], offset: usize, value: u16) -> Result<(), io::Error> {
    write_bytes(payload, offset, &value.to_le_bytes())
}

fn write_u32(payload: &mut [u8], offset: usize, value: u32) -> Result<(), io::Error> {
    write_bytes(payload, offset, &value.to_le_bytes())
}

fn write_u64(payload: &mut [u8], offset: usize, value: u64) -> Result<(), io::Error> {
    write_bytes(payload, offset, &value.to_le_bytes())
}

fn write_bytes(payload: &mut [u8], offset: usize, bytes: &[u8]) -> Result<(), io::Error> {
    let target = payload
        .get_mut(offset..offset.saturating_add(bytes.len()))
        .ok_or_else(|| fixture_error("test mutation exceeds the payload"))?;
    target.copy_from_slice(bytes);
    Ok(())
}

fn assert_payload_code(kind: u16, payload: &[u8], expected: ProtocolErrorCode) {
    assert_code(
        decode_input_message(kind, MessageRole::Request, payload),
        expected,
    );
}

fn fixture_error(message: &str) -> io::Error {
    io::Error::other(message.to_owned())
}

fn assert_code<ValueType>(result: Result<ValueType, ProtocolError>, expected: ProtocolErrorCode) {
    match result {
        Ok(_value) => panic!("expected protocol error {expected}"),
        Err(error) => assert_eq!(error.code(), expected),
    }
}
