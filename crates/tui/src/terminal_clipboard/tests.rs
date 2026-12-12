use super::*;

const SECRET: [u8; 16] = [0x11; 16];
const PROBE: &str = "11111111-1";
const READ: &str = "11111111-2";

fn reply(text: &str) -> Reply {
    Reply::parse(text.as_bytes(), true)
}

fn data(id: &str, mime: &str, bytes: &[u8]) -> Reply {
    reply(&format!(
        "type=read:status=DATA:id={id}:mime={};{}",
        encode(mime.as_bytes()),
        encode(bytes)
    ))
}

fn admitted(now: Instant) -> Reader {
    let mut reader = Reader::default();
    reader.begin(now, SECRET);
    reader.take_request();
    reader.observe(reply(&format!("type=read:status=OK:id={PROBE}")), now);
    assert_eq!(reader.take_paste_events_change(), Some(true));
    reader
}

/// A paste event as the terminal announces it, with `types` listed.
fn paste_event(reader: &mut Reader, types: &str, now: Instant) -> PasteEvent {
    reader.observe(reply("type=read:status=OK:pw=cGFzdGU="), now);
    assert!(reader.holds_input(), "input waits while the paste arrives");
    reader.observe(
        reply(&format!(
            "type=read:status=DATA:mime=Lg==;{}",
            encode(types.as_bytes())
        )),
        now,
    );
    reader.observe(reply("type=read:status=DONE"), now);
    reader.take_event().expect("the paste event completes")
}

#[test]
fn only_a_timely_answer_to_the_probe_admits_paste_events() {
    let now = Instant::now();
    let mut reader = Reader::default();
    reader.begin(now, SECRET);
    assert_eq!(
        reader.take_request().as_deref(),
        Some("\x1b]5522;type=read:id=11111111-1;Lg==\x1b\\")
    );
    reader.observe(reply("type=read:status=OK:id=11111111-9"), now);
    assert!(reader.pending(), "an answer to another read is inert");
    reader.observe(reply(&format!("type=read:status=OK:id={PROBE}")), now);
    assert!(reader.admitted());
    assert_eq!(reader.take_paste_events_change(), Some(true));
    reader.observe(data(PROBE, LISTING, b"text/plain"), now);
    reader.observe(reply(&format!("type=read:status=DONE:id={PROBE}")), now);
    assert!(reader.admitted());
    assert_eq!(reader.take_outcome(), None);

    let mut refused = Reader::default();
    refused.begin(now, SECRET);
    refused.observe(reply(&format!("type=read:status=EPERM:id={PROBE}")), now);
    assert!(!refused.admitted() && !refused.pending());
    assert_eq!(refused.take_paste_events_change(), None);

    let mut late = Reader::default();
    late.begin(now, SECRET);
    late.tick(now + PROBE_DEADLINE);
    assert!(late.take_unanswered());
    late.observe(reply(&format!("type=read:status=OK:id={PROBE}")), now);
    assert!(!late.admitted(), "a late answer is inert");
    assert_eq!(late.take_paste_events_change(), None);

    let mut withheld = Reader::default();
    withheld.withhold();
    withheld.begin(now, SECRET);
    assert_eq!(withheld.take_request(), None);
    assert!(!withheld.pending());
}

#[test]
fn a_paste_event_reads_its_text_with_its_one_time_password() {
    let now = Instant::now();
    let mut reader = admitted(now);
    let event = paste_event(&mut reader, "text/plain;charset=utf-8 image/png", now);
    let mime = event.text_type().expect("the paste holds text");
    reader.read_text(&event, mime, now);
    assert_eq!(
        reader.take_request(),
        Some(format!(
            "\x1b]5522;type=read:id={READ}:pw=cGFzdGU=:name=UGFzdGUgZXZlbnQ=;{}\x1b\\",
            encode(mime.as_bytes())
        ))
    );
    assert!(reader.holds_input(), "input waits while the text is read");
    reader.observe(reply(&format!("type=read:status=OK:id={READ}")), now);
    reader.observe(data(READ, "image/png", b"\x89PNG"), now);
    reader.observe(data(READ, mime, "line one\n".as_bytes()), now);
    reader.observe(data(READ, mime, "第二行".as_bytes()), now);
    reader.observe(reply(&format!("type=read:status=DONE:id={READ}")), now);
    assert!(
        reader.holds_input(),
        "input waits until the text is delivered"
    );
    assert_eq!(
        reader.take_outcome(),
        Some(Outcome::Text("line one\n第二行".to_owned()))
    );
    assert!(!reader.holds_input() && !reader.reading());
    reader.observe(reply(&format!("type=read:status=DONE:id={READ}")), now);
    assert_eq!(reader.take_outcome(), None, "a late packet is inert");
}

/// A paste read the terminal refuses or leaves unanswered loses its text and turns paste events
/// off, so the next paste arrives as a bracketed paste; a text over the bound is refused like an
/// oversized bracketed paste.
#[test]
fn a_failed_paste_read_settles_once_and_unanswered_ones_restore_bracketed_paste() {
    #[derive(Clone, Copy, Debug)]
    enum Failing {
        Refused,
        Unanswered,
        OverBound,
    }
    let now = Instant::now();
    let cases = [
        (Failing::Refused, Outcome::TextFailed, Some(false)),
        (Failing::Unanswered, Outcome::TextFailed, Some(false)),
        (Failing::OverBound, Outcome::TextRejected, None),
    ];
    for (fail, outcome, change) in cases {
        let mut reader = admitted(now);
        let event = paste_event(&mut reader, "text/plain", now);
        reader.read_text(&event, "text/plain", now);
        match fail {
            Failing::Refused => {
                reader.observe(reply(&format!("type=read:status=EPERM:id={READ}")), now);
            }
            Failing::Unanswered => reader.tick(now + PACKET_WAIT),
            Failing::OverBound => {
                reader.observe(reply(&format!("type=read:status=OK:id={READ}")), now);
                let chunk = vec![b'x'; 4096];
                for _ in 0..TEXT_LIMIT / chunk.len() {
                    reader.observe(data(READ, "text/plain", &chunk), now);
                }
                reader.observe(data(READ, "text/plain", b"x"), now);
            }
        }
        assert_eq!(reader.take_outcome(), Some(outcome), "{fail:?}");
        assert_eq!(reader.take_outcome(), None);
        assert_eq!(reader.take_paste_events_change(), change);
        assert!(!reader.reading());
        reader.observe(reply("type=read:status=OK:pw=cGFzdGU="), now);
        reader.observe(reply("type=read:status=DONE"), now);
        assert_eq!(reader.take_event().is_some(), change.is_none());
    }
}

/// An intercepted image key lists the clipboard first; only a listed image is read, and the key
/// goes on as typed unless an image begins to arrive.
#[test]
fn an_image_key_reads_an_image_only_after_a_listing_shows_one() {
    let now = Instant::now();
    let key: Box<[u8]> = Box::from(&b"\x16"[..]);
    let list = |reader: &mut Reader, id: &str, types: &[u8]| {
        reader.read_key(key.clone(), now);
        assert_eq!(
            reader.take_request(),
            Some(format!("\x1b]5522;type=read:id={id};Lg==\x1b\\"))
        );
        assert!(reader.holds_input(), "input waits for the listing");
        reader.observe(reply(&format!("type=read:status=OK:id={id}")), now);
        reader.observe(data(id, LISTING, types), now);
        reader.observe(reply(&format!("type=read:status=DONE:id={id}")), now);
        reader.take_outcome()
    };

    let mut reader = admitted(now);
    assert_eq!(
        list(&mut reader, READ, b"text/plain"),
        Some(Outcome::Listed {
            key: key.clone(),
            image: None
        })
    );

    let mut reader = admitted(now);
    assert_eq!(
        list(&mut reader, READ, b"text/plain image/png"),
        Some(Outcome::Listed {
            key: key.clone(),
            image: Some("image/png")
        })
    );
    reader.read_key_image(key.clone(), "image/png", now);
    let request = reader.take_request().expect("the image read goes out");
    assert!(
        request.contains(&format!(":pw={}:name=T3JjaGJlZQ==;", encode(&SECRET))),
        "{request:?}"
    );
    assert!(
        !reader.holds_input(),
        "typing goes on while an image travels"
    );
    reader.observe(reply("type=read:status=EPERM:id=11111111-3"), now);
    assert_eq!(reader.take_outcome(), Some(Outcome::Key(key.clone())));
    assert_eq!(reader.take_paste_events_change(), None);

    let image = "11111111-5";
    assert!(matches!(
        list(&mut reader, "11111111-4", b"image/png"),
        Some(Outcome::Listed {
            image: Some("image/png"),
            ..
        })
    ));
    reader.read_key_image(key.clone(), "image/png", now);
    reader.take_request();
    reader.observe(reply(&format!("type=read:status=OK:id={image}")), now);
    reader.observe(data(image, "image/png", &[1, 2]), now);
    reader.observe(data(image, "image/png", &[3]), now);
    reader.observe(reply(&format!("type=read:status=DONE:id={image}")), now);
    assert_eq!(reader.take_outcome(), Some(Outcome::ImageArriving));
    assert_eq!(
        reader.take_outcome(),
        Some(Outcome::Image(Image {
            bytes: vec![1, 2, 3],
            media_type: "image/png"
        }))
    );

    // Once the image began to arrive, its loss is an image failure, never the key.
    let broken = "11111111-7";
    list(&mut reader, "11111111-6", b"image/png");
    reader.read_key_image(key, "image/png", now);
    reader.take_request();
    reader.observe(reply(&format!("type=read:status=OK:id={broken}")), now);
    reader.observe(data(broken, "image/png", &[1]), now);
    reader.tick(now + PERMISSION_WAIT);
    assert_eq!(reader.take_outcome(), Some(Outcome::ImageArriving));
    assert_eq!(
        reader.take_outcome(),
        Some(Outcome::ImageFailed(Failure::NotRead))
    );
}
