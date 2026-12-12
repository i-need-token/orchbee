use super::*;
use crate::terminal_clipboard::Failure;
use crate::terminal_events::clipboard::encode;
use crate::workbench_client::input::ImagePasteTarget;

const SECRET: [u8; 16] = [0x11; 16];

fn packet(text: &str) -> String {
    format!("\x1b]5522;{text}\x1b\\")
}

fn deliver(
    dispatcher: &mut InputDispatcher,
    view: &mut ClientView,
    port: &mut UnavailablePort,
    bytes: &[u8],
    now: Instant,
) {
    let calls = Rc::clone(&port.0);
    dispatcher
        .dispatch(
            view,
            bytes,
            port,
            now,
            |_, _| Ok::<bool, io::Error>(false),
            &mut |request| {
                calls.borrow_mut().push(Call::Mode(request));
                Ok(())
            },
        )
        .unwrap();
}

/// A paste the terminal announces as a paste event reaches the terminal taking typed input as one
/// paste, after the input typed before it and before the input typed while its text was read.
#[test]
fn a_paste_event_text_reaches_the_terminal_between_the_input_typed_around_it() {
    let calls = Rc::new(RefCell::new(Vec::new()));
    let mut port = UnavailablePort(Rc::clone(&calls));
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(100);
    let now = Instant::now();
    let modes = Rc::clone(&calls);
    dispatcher
        .begin_clipboard(now, Some(SECRET), false, &mut |request| {
            modes.borrow_mut().push(Call::Mode(request));
            Ok::<(), io::Error>(())
        })
        .unwrap();
    let probe = [
        packet("type=read:status=OK:id=11111111-1"),
        packet("type=read:status=DATA:id=11111111-1:mime=Lg==;dGV4dC9wbGFpbg=="),
        packet("type=read:status=DONE:id=11111111-1"),
    ]
    .concat();
    deliver(&mut dispatcher, &mut view, &mut port, probe.as_bytes(), now);
    assert_eq!(
        calls.take(),
        [
            Call::Mode(ModeRequest::ClipboardRead(packet(
                "type=read:id=11111111-1;Lg=="
            ))),
            Call::Mode(ModeRequest::PasteEvents(true)),
        ]
    );

    let pasted = [
        "a".to_owned(),
        packet("type=read:status=OK:pw=cGFzdGU="),
        packet(&format!(
            "type=read:status=DATA:mime=Lg==;{}",
            encode(b"text/plain image/png")
        )),
        packet("type=read:status=DONE"),
        "b".to_owned(),
    ]
    .concat();
    deliver(
        &mut dispatcher,
        &mut view,
        &mut port,
        pasted.as_bytes(),
        now,
    );
    let read = Call::Mode(ModeRequest::ClipboardRead(packet(
        "type=read:id=11111111-2:pw=cGFzdGU=:name=UGFzdGUgZXZlbnQ=;dGV4dC9wbGFpbg==",
    )));
    let sent = calls.take();
    assert!(sent.contains(&read), "{sent:?}");
    assert_eq!(forwarded(&Rc::new(RefCell::new(sent))), b"a");

    let text = "line one\nline two";
    let reply = [
        packet("type=read:status=OK:id=11111111-2"),
        packet(&format!(
            "type=read:status=DATA:id=11111111-2:mime=dGV4dC9wbGFpbg==;{}",
            encode(text.as_bytes())
        )),
        packet("type=read:status=DONE:id=11111111-2"),
        "c".to_owned(),
    ]
    .concat();
    deliver(&mut dispatcher, &mut view, &mut port, reply.as_bytes(), now);
    let delivered = calls.take();
    assert_eq!(delivered.first(), Some(&Call::Paste(text.to_owned())));
    assert!(
        delivered[1..]
            .iter()
            .all(|call| matches!(call, Call::Forward(_))),
        "{delivered:?}"
    );
    assert_eq!(forwarded(&Rc::new(RefCell::new(delivered))), b"bc");
}

#[derive(Default)]
struct ImagePort {
    target: Option<ImagePasteTarget>,
    forwarded: Vec<u8>,
    arriving: usize,
    finished: Vec<Result<crate::terminal_events::clipboard::Image, Failure>>,
}

impl TerminalInputPort for ImagePort {
    fn forward(&mut self, bytes: &[u8]) -> Result<(), TerminalInputUnavailable> {
        self.forwarded.extend_from_slice(bytes);
        Ok(())
    }

    fn paste(&mut self, _text: &str) -> Result<(), TerminalInputUnavailable> {
        Ok(())
    }

    fn image_paste_target(&self) -> Option<ImagePasteTarget> {
        self.target.clone()
    }

    fn begin_image_paste(&mut self, target: &ImagePasteTarget, _now: Instant) {
        assert_eq!(Some(target), self.target.as_ref());
        self.arriving += 1;
    }

    fn finish_image_paste(
        &mut self,
        target: ImagePasteTarget,
        image: Result<crate::terminal_events::clipboard::Image, Failure>,
    ) {
        assert_eq!(Some(&target), self.target.as_ref());
        self.finished.push(image);
    }
}

/// An image pasted alone travels to the terminal's machine only where the clipboard is not that
/// machine's and its Session stores pasted files there; otherwise the terminal gets the image key,
/// as the window sends it.
#[test]
fn an_image_pasted_alone_travels_only_where_the_clipboard_is_another_computers() {
    let image = [0x89, b'P', b'N', b'G'];
    for (remote_login, on_another_machine, files_travel, travels) in [
        (false, false, true, false),
        (true, false, true, true),
        (false, true, true, true),
        (true, true, false, false),
    ] {
        let mut port = ImagePort {
            target: Some(ImagePasteTarget {
                pane: pane_ref(),
                presentation: orchbee_workbench_protocol::TerminalPresentationId::parse(
                    "0000000000000000000000000000000c",
                )
                .unwrap(),
                on_another_machine,
                files_travel,
            }),
            ..ImagePort::default()
        };
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(100);
        let now = Instant::now();
        let mut requests = Vec::new();
        let mut mode = |request| {
            if let ModeRequest::ClipboardRead(request) = request {
                requests.push(request);
            }
            Ok::<(), io::Error>(())
        };
        dispatcher
            .begin_clipboard(now, Some(SECRET), remote_login, &mut mode)
            .unwrap();
        let mut send =
            |dispatcher: &mut InputDispatcher, port: &mut ImagePort, bytes: &[String]| {
                dispatcher
                    .dispatch(
                        &mut view,
                        bytes.concat().as_bytes(),
                        port,
                        now,
                        |_, _| Ok::<bool, io::Error>(false),
                        &mut mode,
                    )
                    .unwrap();
            };
        send(
            &mut dispatcher,
            &mut port,
            &[packet("type=read:status=OK:id=11111111-1")],
        );
        send(
            &mut dispatcher,
            &mut port,
            &[
                packet("type=read:status=OK:pw=cGFzdGU="),
                packet(&format!(
                    "type=read:status=DATA:mime=Lg==;{}",
                    encode(b"image/png")
                )),
                packet("type=read:status=DONE"),
                "typed".to_owned(),
            ],
        );
        if travels {
            assert_eq!(
                port.forwarded, b"typed",
                "typing goes on while the image is read"
            );
            send(
                &mut dispatcher,
                &mut port,
                &[
                    packet("type=read:status=OK:id=11111111-2"),
                    packet(&format!(
                        "type=read:status=DATA:id=11111111-2:mime=aW1hZ2UvcG5n;{}",
                        encode(&image)
                    )),
                    packet("type=read:status=DONE:id=11111111-2"),
                ],
            );
            assert_eq!(port.arriving, 1);
            assert_eq!(
                port.finished,
                [Ok(crate::terminal_events::clipboard::Image {
                    bytes: image.to_vec(),
                    media_type: "image/png",
                })]
            );
        } else {
            assert_eq!(port.forwarded, b"\x16typed");
            assert!(port.finished.is_empty());
        }
        assert_eq!(
            requests.len(),
            if travels { 2 } else { 1 },
            "{remote_login} {on_another_machine} {files_travel}: {requests:?}"
        );
    }
}
