//! The outer terminal's clipboard over the kitty clipboard protocol (OSC 5522): one admission
//! probe, paste events, and one read at a time.
//!
//! The probe asks once at startup which types the clipboard holds. Only an answer that echoes the
//! probe's identity inside its window admits the protocol; a refusal, no answer, or a late one
//! leaves the terminal as it is, so every paste keeps arriving as a bracketed paste. Admission
//! turns paste events on: each paste then lists its types with a one-time password, and the read
//! that follows takes the text, or an image pasted alone. An Agent's image key reads an image
//! after a listing shows one. Every packet of a read carries that read's identity, so a reply to
//! anything else, and a late one, is inert.

// module-layer: workflow

use std::collections::VecDeque;
use std::time::Duration;

use orchbee_client_exchange::time::Instant;

use crate::terminal_events::clipboard::{
    Grant, IMAGE_TYPES, Image, LISTING, Packet, PasteEvent, ReadRequest, Reply, Status, encode,
    listed_types, preferred,
};

/// Long enough for the answer to cross an SSH connection.
const PROBE_DEADLINE: Duration = Duration::from_secs(1);
/// The wait for a read's first packet when no one must answer, and between packets.
const PACKET_WAIT: Duration = Duration::from_secs(5);
/// The wait for the first packet of a read the terminal may ask the person about.
const PERMISSION_WAIT: Duration = Duration::from_secs(30);
/// A paste event's packets arrive together; one left unfinished this long is dropped.
const EVENT_WAIT: Duration = Duration::from_secs(5);
/// A pasted text takes at most what a bracketed paste does.
const TEXT_LIMIT: usize = 256 * 1024;
/// An image takes at most what one paste carries to the terminal's machine.
const IMAGE_LIMIT: usize = 64 * 1024 * 1024;
const LISTING_LIMIT: usize = 16 * 1024;

enum Admission {
    Unissued,
    Probing { id: String, deadline: Instant },
    Admitted,
    Declined,
}

/// Why an image did not arrive.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Failure {
    /// The terminal refused the read, did not answer it in time, or broke its reply off.
    NotRead,
    /// The image is larger than one paste carries.
    TooLarge,
}

/// What one settled read leaves for its owner.
#[derive(Debug, Eq, PartialEq)]
pub(crate) enum Outcome {
    /// A paste event's text, for whoever takes input now.
    Text(String),
    /// A paste event's text that a bracketed paste of it would not carry: over its bound or not
    /// UTF-8.
    TextRejected,
    /// A paste event's text did not arrive; the next paste arrives as a bracketed paste again.
    TextFailed,
    /// The terminal began sending the image for the image paste in flight.
    ImageArriving,
    /// The image for the image paste in flight.
    Image(Image),
    /// The image paste in flight brought no image.
    ImageFailed(Failure),
    /// The listing an intercepted image key asked for: the image type to read, or none, and the
    /// key as typed.
    Listed {
        key: Box<[u8]>,
        image: Option<&'static str>,
    },
    /// The intercepted image key goes to the terminal as typed.
    Key(Box<[u8]>),
}

enum Purpose {
    Text,
    /// A paste event's image alone.
    Image,
    /// The listing an intercepted image key asks for before any image read.
    KeyListing(Box<[u8]>),
    KeyImage(Box<[u8]>),
}

struct Read {
    id: String,
    purpose: Purpose,
    mime: &'static str,
    /// Whether a paste event's one-time password carries the read.
    paste_event: bool,
    started: bool,
    /// Whether data of the type asked for arrived.
    arriving: bool,
    data: Vec<u8>,
    limit: usize,
    deadline: Instant,
}

struct Assembly {
    password: Option<String>,
    primary: bool,
    listing: Vec<u8>,
    deadline: Instant,
}

/// One terminal endpoint's clipboard conversation.
pub(crate) struct Reader {
    admission: Admission,
    nonce: String,
    password: String,
    next_id: u64,
    paste_events: bool,
    assembly: Option<Assembly>,
    events: VecDeque<PasteEvent>,
    read: Option<Read>,
    requests: VecDeque<String>,
    paste_events_change: Option<bool>,
    outcomes: VecDeque<Outcome>,
    unanswered: bool,
}

impl Default for Reader {
    fn default() -> Self {
        Self {
            admission: Admission::Unissued,
            nonce: String::new(),
            password: String::new(),
            next_id: 0,
            paste_events: false,
            assembly: None,
            events: VecDeque::new(),
            read: None,
            requests: VecDeque::new(),
            paste_events_change: None,
            outcomes: VecDeque::new(),
            unanswered: false,
        }
    }
}

impl Reader {
    /// Sends this endpoint's one probe, a listing read that needs no permission. `secret` is
    /// this run's random password and identity prefix. Later calls, and calls after
    /// [`Self::withhold`], are no-ops.
    pub(crate) fn begin(&mut self, now: Instant, secret: [u8; 16]) {
        if !matches!(self.admission, Admission::Unissued) {
            return;
        }
        self.nonce = secret[..4]
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        self.password = encode(&secret);
        let id = self.next_id();
        self.requests.push_back(
            ReadRequest {
                id: &id,
                types: &[LISTING],
                grant: Grant::None,
                primary: false,
            }
            .sequence(),
        );
        self.admission = Admission::Probing {
            id,
            deadline: now + PROBE_DEADLINE,
        };
    }

    /// Never probes: the terminal keeps every paste as a bracketed paste.
    pub(crate) fn withhold(&mut self) {
        if matches!(self.admission, Admission::Unissued) {
            self.admission = Admission::Declined;
        }
    }

    pub(crate) const fn pending(&self) -> bool {
        matches!(self.admission, Admission::Probing { .. })
    }

    pub(crate) const fn admitted(&self) -> bool {
        matches!(self.admission, Admission::Admitted)
    }

    /// Whether the probe went unanswered since the last call.
    pub(crate) fn take_unanswered(&mut self) -> bool {
        std::mem::take(&mut self.unanswered)
    }

    fn next_id(&mut self) -> String {
        self.next_id += 1;
        format!("{}-{}", self.nonce, self.next_id)
    }

    /// Whether input that arrives now waits, so that it reaches its owner after a paste or an
    /// intercepted key, in the order it was typed: while a paste event arrives, while its text or
    /// a key's listing is read, and until what they settled is delivered. An image travels while
    /// typing goes on.
    pub(crate) fn holds_input(&self) -> bool {
        self.assembly.is_some()
            || !self.outcomes.is_empty()
            || self
                .read
                .as_ref()
                .is_some_and(|read| matches!(read.purpose, Purpose::Text | Purpose::KeyListing(_)))
    }

    /// Whether a read is in flight; the next one waits for it.
    pub(crate) const fn reading(&self) -> bool {
        self.read.is_some()
    }

    pub(crate) fn take_request(&mut self) -> Option<String> {
        self.requests.pop_front()
    }

    pub(crate) fn take_paste_events_change(&mut self) -> Option<bool> {
        self.paste_events_change.take()
    }

    pub(crate) fn take_outcome(&mut self) -> Option<Outcome> {
        self.outcomes.pop_front()
    }

    /// The next paste the terminal announced, in order.
    pub(crate) fn take_event(&mut self) -> Option<PasteEvent> {
        self.events.pop_front()
    }

    /// Reads a paste event's text in `mime`, one of its types.
    pub(crate) fn read_text(&mut self, event: &PasteEvent, mime: &'static str, now: Instant) {
        self.read_event(event, Purpose::Text, mime, TEXT_LIMIT, now);
    }

    /// Reads a paste event's image in `mime`, one of its types.
    pub(crate) fn read_image(&mut self, event: &PasteEvent, mime: &'static str, now: Instant) {
        self.read_event(event, Purpose::Image, mime, IMAGE_LIMIT, now);
    }

    fn read_event(
        &mut self,
        event: &PasteEvent,
        purpose: Purpose,
        mime: &'static str,
        limit: usize,
        now: Instant,
    ) {
        let id = self.next_id();
        let grant = match &event.password {
            Some(password) => Grant::PasteEvent(password),
            None => Grant::Client(&self.password),
        };
        self.requests.push_back(
            ReadRequest {
                id: &id,
                types: &[mime],
                grant,
                primary: event.primary,
            }
            .sequence(),
        );
        let wait = if event.password.is_some() {
            PACKET_WAIT
        } else {
            PERMISSION_WAIT
        };
        self.read = Some(Read {
            id,
            purpose,
            mime,
            paste_event: event.password.is_some(),
            started: false,
            arriving: false,
            data: Vec::new(),
            limit,
            deadline: now + wait,
        });
    }

    /// Asks which types the clipboard holds for an intercepted image key; `key` is the key as
    /// typed, which goes to the terminal unless an image arrives.
    pub(crate) fn read_key(&mut self, key: Box<[u8]>, now: Instant) {
        let id = self.next_id();
        self.requests.push_back(
            ReadRequest {
                id: &id,
                types: &[LISTING],
                grant: Grant::None,
                primary: false,
            }
            .sequence(),
        );
        self.read = Some(Read {
            id,
            purpose: Purpose::KeyListing(key),
            mime: LISTING,
            paste_event: false,
            started: false,
            arriving: false,
            data: Vec::new(),
            limit: LISTING_LIMIT,
            deadline: now + PACKET_WAIT,
        });
    }

    /// Reads the image a listing showed for an intercepted image key in `mime`. The read carries
    /// this Client's own password, so the terminal may ask the person first.
    pub(crate) fn read_key_image(&mut self, key: Box<[u8]>, mime: &'static str, now: Instant) {
        let id = self.next_id();
        self.requests.push_back(
            ReadRequest {
                id: &id,
                types: &[mime],
                grant: Grant::Client(&self.password),
                primary: false,
            }
            .sequence(),
        );
        self.read = Some(Read {
            id,
            purpose: Purpose::KeyImage(key),
            mime,
            paste_event: false,
            started: false,
            arriving: false,
            data: Vec::new(),
            limit: IMAGE_LIMIT,
            deadline: now + PERMISSION_WAIT,
        });
    }

    /// Takes one packet; it never becomes input.
    pub(crate) fn observe(&mut self, reply: Reply, now: Instant) {
        let id = match &reply {
            Reply::Packet(packet) => packet.id.clone(),
            Reply::Unusable { id } => id.clone(),
        };
        let Some(id) = id else {
            self.paste_event_packet(reply, now);
            return;
        };
        if let Admission::Probing { id: probe, .. } = &self.admission
            && *probe == id
        {
            self.admission = match reply {
                Reply::Packet(Packet {
                    status: Status::Ok, ..
                }) => {
                    self.paste_events = true;
                    self.paste_events_change = Some(true);
                    Admission::Admitted
                }
                Reply::Packet(Packet {
                    status: Status::Data | Status::Done,
                    ..
                }) => return,
                Reply::Packet(_) | Reply::Unusable { .. } => Admission::Declined,
            };
            return;
        }
        if self.read.as_ref().is_some_and(|read| read.id == id) {
            self.advance_read(reply, now);
        }
    }

    fn paste_event_packet(&mut self, reply: Reply, now: Instant) {
        if !self.paste_events {
            return;
        }
        let Reply::Packet(packet) = reply else {
            self.assembly = None;
            return;
        };
        match packet.status {
            Status::Ok => {
                self.assembly = Some(Assembly {
                    password: packet.password,
                    primary: packet.primary,
                    listing: Vec::new(),
                    deadline: now + EVENT_WAIT,
                });
            }
            Status::Data => {
                if let Some(assembly) = self.assembly.as_mut()
                    && packet.mime.as_deref() == Some(LISTING)
                {
                    if assembly.listing.len() + packet.data.len() > LISTING_LIMIT {
                        self.assembly = None;
                    } else {
                        assembly.listing.extend_from_slice(&packet.data);
                    }
                }
            }
            Status::Done => {
                if let Some(assembly) = self.assembly.take() {
                    self.events.push_back(PasteEvent {
                        types: listed_types(&assembly.listing),
                        password: assembly.password,
                        primary: assembly.primary,
                    });
                }
            }
            Status::Refused => self.assembly = None,
        }
    }

    fn advance_read(&mut self, reply: Reply, now: Instant) {
        let Some(read) = self.read.as_mut() else {
            return;
        };
        let Reply::Packet(packet) = reply else {
            self.fail_read(Failure::NotRead);
            return;
        };
        match packet.status {
            Status::Ok => {
                read.started = true;
                read.deadline = now + PACKET_WAIT;
            }
            Status::Data | Status::Done if !read.started => self.fail_read(Failure::NotRead),
            // A type this read did not ask for is passed over.
            Status::Data if packet.mime.as_deref() != Some(read.mime) => {
                read.deadline = now + PACKET_WAIT;
            }
            Status::Data => {
                if read.data.len() + packet.data.len() > read.limit {
                    self.fail_read(Failure::TooLarge);
                    return;
                }
                read.data.extend_from_slice(&packet.data);
                read.deadline = now + PACKET_WAIT;
                if !read.arriving && matches!(read.purpose, Purpose::Image | Purpose::KeyImage(_)) {
                    read.arriving = true;
                    self.outcomes.push_back(Outcome::ImageArriving);
                }
            }
            Status::Done => {
                if let Some(read) = self.read.take() {
                    self.complete(read);
                }
            }
            Status::Refused => self.fail_read(Failure::NotRead),
        }
    }

    fn complete(&mut self, read: Read) {
        let outcome = match read.purpose {
            Purpose::Text => match String::from_utf8(read.data) {
                Ok(text) if text.is_empty() => return,
                Ok(text) => Outcome::Text(text),
                Err(_) => Outcome::TextRejected,
            },
            Purpose::Image | Purpose::KeyImage(_) if !read.data.is_empty() => {
                Outcome::Image(Image {
                    bytes: read.data,
                    media_type: read.mime,
                })
            }
            Purpose::Image => Outcome::ImageFailed(Failure::NotRead),
            Purpose::KeyImage(key) => Outcome::Key(key),
            Purpose::KeyListing(key) => Outcome::Listed {
                key,
                image: preferred(IMAGE_TYPES, &listed_types(&read.data)),
            },
        };
        self.outcomes.push_back(outcome);
    }

    /// Ends the read in flight. A paste event's read the terminal refused turns paste events off,
    /// so the next paste arrives as a bracketed paste again; an intercepted key goes to the
    /// terminal as typed.
    fn fail_read(&mut self, failure: Failure) {
        let Some(read) = self.read.take() else {
            return;
        };
        if read.paste_event && failure == Failure::NotRead && self.paste_events {
            self.paste_events = false;
            self.paste_events_change = Some(false);
            self.assembly = None;
        }
        self.outcomes.push_back(match read.purpose {
            Purpose::KeyImage(_) if read.arriving => Outcome::ImageFailed(failure),
            Purpose::KeyListing(key) | Purpose::KeyImage(key) => Outcome::Key(key),
            Purpose::Text if failure == Failure::TooLarge => Outcome::TextRejected,
            Purpose::Text => Outcome::TextFailed,
            Purpose::Image => Outcome::ImageFailed(failure),
        });
    }

    /// Gives up the read in flight, as if the terminal had not answered it.
    pub(crate) fn abandon(&mut self) {
        self.assembly = None;
        self.fail_read(Failure::NotRead);
    }

    /// Settles every wait that ended by `now`.
    pub(crate) fn tick(&mut self, now: Instant) {
        if let Admission::Probing { deadline, .. } = self.admission
            && now >= deadline
        {
            self.admission = Admission::Declined;
            self.unanswered = true;
        }
        if self
            .assembly
            .as_ref()
            .is_some_and(|assembly| now >= assembly.deadline)
        {
            self.assembly = None;
        }
        if self.read.as_ref().is_some_and(|read| now >= read.deadline) {
            self.fail_read(Failure::NotRead);
        }
    }
}

#[cfg(test)]
mod tests;
