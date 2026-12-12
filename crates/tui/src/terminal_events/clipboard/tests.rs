use super::*;

fn packet(text: &str) -> Reply {
    Reply::parse(text.as_bytes(), true)
}

/// The protocol carries strict standard base64; the RFC 4648 vectors are the reference.
#[test]
fn base64_follows_rfc_4648_and_refuses_what_the_protocol_forbids() {
    for (plain, coded) in [
        ("", ""),
        ("f", "Zg=="),
        ("fo", "Zm8="),
        ("foo", "Zm9v"),
        ("foob", "Zm9vYg=="),
        ("fooba", "Zm9vYmE="),
        ("foobar", "Zm9vYmFy"),
    ] {
        assert_eq!(encode(plain.as_bytes()), coded);
        assert_eq!(decode(coded.as_bytes()).as_deref(), Some(plain.as_bytes()));
    }
    let bytes = [0xff, 0x00, 0x7f, 0x80, 0x10, 0xfe, 0x3e];
    for length in 0..=bytes.len() {
        let coded = encode(&bytes[..length]);
        assert_eq!(decode(coded.as_bytes()).as_deref(), Some(&bytes[..length]));
    }
    for refused in [
        "Zg", "Zg=", "Z===", "Zg==Zm8=", "Zh==", "Zm9=", "Zm9-", "Zm9_", "Zm 9", "Zm9v\n",
    ] {
        assert_eq!(decode(refused.as_bytes()), None, "{refused:?}");
    }
}

/// A paste event's packets carry no identity, and a reply's carry the read's on every packet.
#[test]
fn paste_event_and_reply_packets_parse_as_the_protocol_sends_them() {
    let Reply::Packet(opened) = packet("type=read:status=OK:loc=primary:pw=cGFzdGU=") else {
        panic!("a paste event opens with a usable packet");
    };
    assert_eq!(
        (
            opened.status,
            opened.id,
            opened.password.as_deref(),
            opened.primary
        ),
        (Status::Ok, None, Some("cGFzdGU="), true)
    );
    let Reply::Packet(listing) = packet(&format!(
        "type=read:status=DATA:mime=Lg==;{}",
        encode(b"text/plain image/png")
    )) else {
        panic!("a paste event lists its types");
    };
    assert_eq!(listing.mime.as_deref(), Some(LISTING));
    assert_eq!(listed_types(&listing.data), ["text/plain", "image/png"]);
    assert!(matches!(
        packet("type=read:status=DONE"),
        Reply::Packet(Packet {
            status: Status::Done,
            id: None,
            ..
        })
    ));

    let Reply::Packet(chunk) = packet("type=read:status=DATA:id=ab-2:mime=aW1hZ2UvcG5n;AAEC")
    else {
        panic!("a reply's data packet is usable");
    };
    assert_eq!(
        (chunk.id.as_deref(), chunk.mime.as_deref(), chunk.data),
        (Some("ab-2"), Some("image/png"), vec![0, 1, 2])
    );
    assert!(matches!(
        packet("type=read:status=EPERM:id=ab-2"),
        Reply::Packet(Packet {
            status: Status::Refused,
            ..
        })
    ));

    // An unusable packet still names the read it ends.
    for unusable in [
        "type=read:status=DATA:id=ab-2;AAEC",
        "type=read:status=OK:id=ab-2;AAEC",
        "type=write:status=OK:id=ab-2",
        "type=read:status=DATA:id=ab-2:mime=aW1hZ2UvcG5n;AAE",
        "type=read:status=OK:status=DONE:id=ab-2",
        "type=read:status=maybe:id=ab-2",
    ] {
        assert_eq!(
            packet(unusable),
            Reply::Unusable {
                id: Some("ab-2".to_owned())
            },
            "{unusable}"
        );
    }
    assert_eq!(
        Reply::parse(b"type=read:status=OK:id=ab-2", false),
        Reply::Unusable {
            id: Some("ab-2".to_owned())
        }
    );
    assert_eq!(
        packet("type=read:status=OK:id=a!b"),
        Reply::Unusable { id: None }
    );
}

#[test]
fn read_requests_take_the_form_the_protocol_names() {
    let listing = ReadRequest {
        id: "ab-1",
        types: &[LISTING],
        grant: Grant::None,
        primary: false,
    };
    assert_eq!(listing.sequence(), "\x1b]5522;type=read:id=ab-1;Lg==\x1b\\");
    // A paste event's read sends its password back under the name the protocol asks for.
    let pasted = ReadRequest {
        id: "ab-2",
        types: &["text/plain"],
        grant: Grant::PasteEvent("cGFzdGU="),
        primary: true,
    };
    assert_eq!(
        pasted.sequence(),
        "\x1b]5522;type=read:id=ab-2:loc=primary:pw=cGFzdGU=:name=UGFzdGUgZXZlbnQ=;dGV4dC9wbGFpbg==\x1b\\"
    );
    let own = ReadRequest {
        id: "ab-3",
        types: &["image/png"],
        grant: Grant::Client("c2VjcmV0"),
        primary: false,
    };
    assert_eq!(
        own.sequence(),
        "\x1b]5522;type=read:id=ab-3:pw=c2VjcmV0:name=T3JjaGJlZQ==;aW1hZ2UvcG5n\x1b\\"
    );
}

#[test]
fn a_paste_reads_its_most_precise_text_and_a_known_image_without_regard_to_case() {
    let event = PasteEvent {
        types: listed_types(b"image/PNG TEXT/plain;charset=UTF-8 text/plain application/x-other"),
        password: None,
        primary: false,
    };
    assert_eq!(event.text_type(), Some("text/plain;charset=utf-8"));
    assert_eq!(event.image_type(), Some("image/png"));
    let other = PasteEvent {
        types: listed_types(b"application/x-other"),
        password: None,
        primary: false,
    };
    assert_eq!((other.text_type(), other.image_type()), (None, None));
}
