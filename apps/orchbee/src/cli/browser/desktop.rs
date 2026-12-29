//! `orchbee --desktop-pages`: the Session's page host, for the desktop window's Main over pipes.
//! Main writes one JSON object per line on standard input and reads the same on standard output.
//! Once Main names its own process, the process joins the Session's running Server as its page
//! host, hands Main the operations, unloads and reloads the Server gives it, and carries Main's page
//! reports, operation answers and Peek pages to the Server. For each remote Machine Main names, it
//! runs the loopback front the pages of that Machine reach the network through, and tells Main the
//! front and whether the Machine is connected. It holds the ports Main asks for on a Machine, whose
//! connections reach this computer. It ends when its standard input ends.
//! `apps/orchbee/docs/desktop-pages.md` owns the contract.

mod host;
mod machines;

use self::{
    host::{Event, Host, Purpose},
    machines::Machines,
};
use crate::{cli::Output, workbench_client::UiWakeup};
use orchbee_machine_protocol::MachineId;
use orchbee_workbench_protocol::{
    MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES, MAXIMUM_WEB_CONTENT_TITLE_LENGTH, PageHostAction,
    PageHostDeparture, PageOperationOutcome, PageRaised, PageState, WebContentAddress,
    WebContentOpener, WebContentProfileChoice, WebContentTitle, WebContentUrl, WorkbenchAction,
    WorkbenchBrowserProfileId, WorkbenchClientId, WorkbenchContentId, WorkbenchPlacement,
    WorkbenchRequestId,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    io::{self, BufRead, Write},
    num::{NonZeroU16, NonZeroU32},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

/// The longest line Main writes, an answer with the longest outcome; a longer one is discarded up
/// to its LF.
const MAIN_LINE: usize = MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES + 64 * 1024;
/// The largest request number Main may choose, JavaScript's largest safe integer.
const LARGEST_REQUEST: u64 = (1 << 53) - 1;
/// How long the process waits without a wake, so its timers still run.
const IDLE: Duration = Duration::from_millis(250);
/// How long the process waits before it joins the Server again, doubled after each failed join up
/// to the longest, since each join checks the cohort's files again.
const RECONNECT: Duration = Duration::from_secs(1);
const LONGEST_RECONNECT: Duration = Duration::from_secs(8);
/// How long a Peek page waits for the process to become the page host.
const PEEK_WAIT: Duration = Duration::from_secs(10);
/// How long the process still sends what Main asked once its standard input ended.
const DRAIN: Duration = Duration::from_secs(1);

/// One line of Main's.
#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Line {
    /// The Desktop's main process, whose life tells the Server whether that Desktop still runs.
    Desktop {
        process_id: NonZeroU32,
    },
    /// The remote Machines whose pages the window holds, each of which needs its front.
    Machines {
        machines: Vec<MachineId>,
    },
    /// Main wants a port of the Machine's loopback whose connections reach its own port here.
    Listen {
        request: u64,
        machine: MachineId,
        port: NonZeroU16,
    },
    /// Main no longer needs the port it asked for with that request.
    EndListen {
        request: u64,
    },
    /// What a page of the window is now.
    Report {
        content_id: WorkbenchContentId,
        state: PageState,
        confirms_leaving: bool,
        debug_connection: bool,
        /// Whether it is the window's Peek page rather than a content of the layout.
        peek: bool,
        shows: Option<Shows>,
    },
    Answer {
        operation_id: WorkbenchRequestId,
        outcome: PageOperationOutcome,
        #[serde(default)]
        raised: Vec<PageRaised>,
    },
    Unloaded {
        unload_id: WorkbenchRequestId,
        unloaded: bool,
    },
    Reloaded {
        reload_id: WorkbenchRequestId,
    },
    /// The window opens a Peek page, which waits for the Server to name it.
    RegisterPeek {
        request: u64,
        client_id: WorkbenchClientId,
        url: WebContentUrl,
        machine: WorkbenchPlacement,
        profile: WebContentProfileChoice,
        #[serde(default)]
        opener: Option<WebContentOpener>,
    },
    EndPeek {
        content_id: WorkbenchContentId,
    },
    /// A page Main reported left the window's pages, which the Server learns from the Workbench.
    Forget {
        content_id: WorkbenchContentId,
    },
    /// Main cleared the logins of a profile being deleted on every machine.
    ProfileCleared {
        profile_id: WorkbenchBrowserProfileId,
    },
    /// The window leaves the Session, for another one or as Desktop quits.
    Detach {
        reason: PageHostDeparture,
    },
}

/// The address and title a page shows.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Shows {
    title: String,
    url: Option<String>,
}

/// A page's facts the Server keeps from this process: the registry's, and what it shows.
#[derive(Clone, Default, PartialEq)]
struct Facts {
    registry: Option<(PageState, bool, bool)>,
    title: Option<WebContentTitle>,
    address: Option<WebContentAddress>,
}

/// One page as Main last reported it, and what the Server has of it.
struct Reported {
    peek: bool,
    latest: Facts,
    sent: Facts,
}

/// A Peek page that waits for the process to become the page host.
struct Waiting {
    request: u64,
    action: PageHostAction,
    until: Instant,
}

#[derive(Default)]
struct Pages {
    reported: BTreeMap<WorkbenchContentId, Reported>,
    waiting: Vec<Waiting>,
}

impl Pages {
    /// Sends what changed of each page the Server does not have yet.
    fn send(&mut self, host: &mut Host) {
        for (content_id, page) in &mut self.reported {
            send_changes(content_id, page, host);
        }
    }

    /// The process became the page host: the Server has nothing of the pages yet, but what they
    /// show, which the Workbench keeps.
    fn hosting(&mut self, host: &mut Host) {
        for page in self.reported.values_mut() {
            page.sent.registry = None;
        }
        self.send(host);
        for waiting in self.waiting.drain(..) {
            host.page_host(waiting.action, Purpose::Peek(waiting.request));
        }
    }
}

/// Queues the changes of `page` the Server does not have: the registry's report, and once the page
/// is loaded, its address and title, as `content.web.update` names a content and `update-peek` a
/// Peek page, which shows no file.
fn send_changes(content_id: &WorkbenchContentId, page: &mut Reported, host: &mut Host) {
    if page.latest == page.sent {
        return;
    }
    if page.latest.registry != page.sent.registry
        && let Some((state, confirms_leaving, debug_connection)) = page.latest.registry.clone()
    {
        host.page_host(
            PageHostAction::Report {
                content_id: content_id.clone(),
                state,
                confirms_leaving,
                debug_connection,
            },
            Purpose::Plain,
        );
        page.sent.registry = page.latest.registry.clone();
    }
    let ready = matches!(&page.latest.registry, Some((PageState::Ready { .. }, _, _)));
    let title = page
        .latest
        .title
        .clone()
        .filter(|title| ready && page.sent.title.as_ref() != Some(title));
    let address = page.latest.address.clone().filter(|address| {
        ready && page.sent.address.as_ref() != Some(address) && host.keeps(address)
    });
    if title.is_none() && address.is_none() {
        return;
    }
    if let Some(title) = &title {
        page.sent.title = Some(title.clone());
    }
    if let Some(address) = &address {
        page.sent.address = Some(address.clone());
    }
    let (url, file_url) = address.map_or((None, None), WebContentAddress::members);
    let content_id = content_id.clone();
    if page.peek {
        host.page_host(
            PageHostAction::UpdatePeek {
                content_id,
                url,
                title,
            },
            Purpose::Plain,
        );
    } else {
        let action = WorkbenchAction::WebContentUpdate {
            content_id,
            url,
            file_url,
            title,
        };
        host.command(action, Purpose::Plain);
    }
}

/// A title the Workbench keeps: line breaks and control characters become spaces, and it is cut to
/// its bound.
fn kept_title(text: &str) -> Option<WebContentTitle> {
    let title: String = text
        .chars()
        .map(|character| {
            if character.is_control() || matches!(character, '\u{2028}' | '\u{2029}') {
                ' '
            } else {
                character
            }
        })
        .take(MAXIMUM_WEB_CONTENT_TITLE_LENGTH)
        .collect();
    WebContentTitle::parse(&title).ok()
}

pub(crate) fn serve() -> Output {
    let wakeup = UiWakeup::current();
    let (sender, lines) = mpsc::channel();
    let reader = wakeup.clone();
    if thread::Builder::new()
        .name("desktop-pages-input".to_owned())
        .spawn(move || read(&sender, &reader))
        .is_err()
    {
        return finished(1);
    }
    let mut out = io::stdout().lock();
    let mut desktop = None;
    let mut host: Option<Host> = None;
    let mut connect_at = Instant::now();
    let mut reconnect = RECONNECT;
    let mut pages = Pages::default();
    let mut machines = Machines::new(wakeup.clone());
    let mut ending: Option<Instant> = None;
    'serve: loop {
        let now = Instant::now();
        loop {
            match lines.try_recv() {
                Ok(Line::Desktop { process_id }) => desktop = Some(process_id),
                Ok(Line::Machines { machines: wanted }) => machines.want(wanted),
                Ok(Line::Listen {
                    request,
                    machine,
                    port,
                }) => machines.listen(request, machine, port, now),
                Ok(Line::EndListen { request }) => machines.end_listen(request),
                Ok(Line::Detach { reason }) => {
                    if let Some(host) = &mut host {
                        host.detach(reason);
                    }
                    ending.get_or_insert(now + DRAIN);
                }
                Ok(line) => receive(line, host.as_mut(), &mut pages, now),
                Err(mpsc::TryRecvError::Empty) => break,
                // Standard input ended: Main closed it, or Main is gone.
                Err(mpsc::TryRecvError::Disconnected) => {
                    ending.get_or_insert(now + DRAIN);
                    break;
                }
            }
        }
        if host.is_none()
            && ending.is_none()
            && now >= connect_at
            && let Some(desktop) = desktop
        {
            host = Host::connect(desktop, wakeup.clone());
            reconnect = if host.is_some() {
                RECONNECT
            } else {
                (reconnect * 2).min(LONGEST_RECONNECT)
            };
            connect_at = Instant::now() + reconnect;
        }
        let mut events = Vec::new();
        if let Some(joined) = &mut host {
            events = joined.poll(now);
            if joined.lost()
                && let Some(lost) = host.take()
            {
                events.extend(lost.abandon());
                connect_at = now + reconnect;
            }
        }
        for event in events {
            if deliver(event, host.as_mut(), &mut pages, &mut out).is_err() {
                break 'serve;
            }
        }
        for line in machines.poll(now) {
            if write(&mut out, &line).is_err() {
                break 'serve;
            }
        }
        let refused = pages
            .waiting
            .iter()
            .filter(|waiting| now >= waiting.until)
            .map(|waiting| waiting.request)
            .collect::<Vec<_>>();
        pages.waiting.retain(|waiting| now < waiting.until);
        for request in refused {
            if write(&mut out, &peek_refused(request)).is_err() {
                break 'serve;
            }
        }
        if let Some(until) = ending
            && (now >= until || host.as_ref().is_none_or(Host::settled))
        {
            break;
        }
        let due = [
            host.as_ref().and_then(Host::due),
            pages.waiting.iter().map(|waiting| waiting.until).min(),
            ending,
            (host.is_none() && desktop.is_some()).then_some(connect_at),
            machines.due(),
        ]
        .into_iter()
        .flatten()
        .min()
        .map_or(IDLE, |due| {
            due.saturating_duration_since(Instant::now()).min(IDLE)
        });
        #[cfg(unix)]
        wakeup.drain_wait();
        if !wakeup.take() {
            thread::park_timeout(due);
        }
    }
    machines.end();
    finished(0)
}

/// Carries out one of Main's lines.
fn receive(line: Line, host: Option<&mut Host>, pages: &mut Pages, now: Instant) {
    let hosting = host.as_ref().is_some_and(|host| host.hosting());
    match line {
        Line::Report {
            content_id,
            state,
            confirms_leaving,
            debug_connection,
            peek,
            shows,
        } => {
            let page = pages
                .reported
                .entry(content_id.clone())
                .or_insert_with(|| Reported {
                    peek,
                    latest: Facts::default(),
                    sent: Facts::default(),
                });
            // A Peek page that entered the layout is updated as a content from now on.
            page.peek = peek;
            page.latest.registry = Some((state, confirms_leaving, debug_connection));
            if let Some(shows) = shows {
                page.latest.title = kept_title(&shows.title);
                page.latest.address = shows.url.and_then(|url| WebContentAddress::parse(&url));
            }
            if let Some(host) = host
                && hosting
            {
                send_changes(&content_id, page, host);
            }
        }
        Line::Answer {
            operation_id,
            outcome,
            raised,
        } => {
            if let Some(host) = host {
                host.answer(operation_id, outcome, raised);
            }
        }
        Line::Unloaded {
            unload_id,
            unloaded,
        } => {
            if let Some(host) = host {
                let action = PageHostAction::Unloaded {
                    unload_id,
                    unloaded,
                };
                host.page_host(action, Purpose::Plain);
            }
        }
        Line::Reloaded { reload_id } => {
            if let Some(host) = host {
                host.page_host(PageHostAction::Reloaded { reload_id }, Purpose::Plain);
            }
        }
        Line::RegisterPeek {
            request,
            client_id,
            url,
            machine,
            profile,
            opener,
        } => {
            if !(1..=LARGEST_REQUEST).contains(&request) {
                eprintln!("desktop-pages: dropped a Peek page without a request number");
                return;
            }
            let action = PageHostAction::RegisterPeek {
                client_id,
                url,
                machine,
                profile,
                opener,
            };
            match host {
                Some(host) if hosting => host.page_host(action, Purpose::Peek(request)),
                _ => pages.waiting.push(Waiting {
                    request,
                    action,
                    until: now + PEEK_WAIT,
                }),
            }
        }
        Line::EndPeek { content_id } => {
            pages.reported.remove(&content_id);
            if let Some(host) = host
                && hosting
            {
                host.page_host(PageHostAction::EndPeek { content_id }, Purpose::Plain);
            }
        }
        Line::Forget { content_id } => {
            pages.reported.remove(&content_id);
        }
        // A page host that attaches later is asked to clear the profile again.
        Line::ProfileCleared { profile_id } => {
            if let Some(host) = host
                && hosting
            {
                host.complete(profile_id);
            }
        }
        Line::Desktop { .. }
        | Line::Machines { .. }
        | Line::Listen { .. }
        | Line::EndListen { .. }
        | Line::Detach { .. } => {}
    }
}

/// Tells Main what the Server handed over, or what became of a Peek page.
fn deliver(
    event: Event,
    host: Option<&mut Host>,
    pages: &mut Pages,
    out: &mut impl Write,
) -> io::Result<()> {
    let line = match event {
        Event::Hosting(hosting) => {
            if hosting && let Some(host) = host {
                pages.hosting(host);
            }
            json!({ "version": 1, "kind": "host", "attached": hosting })
        }
        Event::AgentPages(enabled) => {
            json!({ "version": 1, "kind": "agent-pages", "enabled": enabled })
        }
        Event::ClearProfile(profile_id) => json!({
            "version": 1,
            "kind": "profile-clear",
            "profileId": profile_id,
        }),
        Event::Operation(operation) => entry("operation", serde_json::to_value(operation)?),
        Event::Withdraw(operation_id) => json!({
            "version": 1,
            "kind": "withdraw",
            "operationId": operation_id,
        }),
        Event::Unload(unload) => entry("unload", serde_json::to_value(unload)?),
        Event::Reload(reload) => entry("reload", serde_json::to_value(reload)?),
        Event::Peek {
            request,
            named: Some((content_id, profile)),
        } => json!({
            "version": 1,
            "kind": "peek-registered",
            "request": request,
            "contentId": content_id,
            "profile": profile,
        }),
        Event::Peek {
            request,
            named: None,
        } => peek_refused(request),
    };
    write(out, &line)
}

fn peek_refused(request: u64) -> Value {
    json!({ "version": 1, "kind": "peek-refused", "request": request })
}

/// The inbox entry `value` as a line of kind `kind`.
fn entry(kind: &str, mut value: Value) -> Value {
    if let Value::Object(fields) = &mut value {
        fields.insert("version".to_owned(), json!(1));
        fields.insert("kind".to_owned(), json!(kind));
    }
    value
}

fn finished(status: u8) -> Output {
    Output {
        status,
        stdout: Vec::new(),
        stderr: String::new(),
        finalization: None,
    }
}

fn write(out: &mut impl Write, line: &Value) -> io::Result<()> {
    let mut bytes = serde_json::to_vec(line)?;
    bytes.push(b'\n');
    out.write_all(&bytes)?;
    out.flush()
}

/// Reads Main's lines until standard input ends; dropping `sender` then says so.
fn read(sender: &mpsc::Sender<Line>, wakeup: &UiWakeup) {
    let mut input = io::stdin().lock();
    let mut buffer = Vec::new();
    loop {
        buffer.clear();
        match read_line(&mut input, &mut buffer) {
            Ok(Some(true)) => match parse(&buffer) {
                Some(line) => {
                    if sender.send(line).is_err() {
                        return;
                    }
                    wakeup.signal();
                }
                None => eprintln!("desktop-pages: dropped a line of another shape"),
            },
            Ok(Some(false)) => eprintln!("desktop-pages: dropped a line over its bound"),
            Ok(None) | Err(_) => break,
        }
    }
    wakeup.signal();
}

/// One LF-ended line of at most [`MAIN_LINE`] bytes, `Some(false)` for a longer one, which is
/// discarded up to its LF, and `None` at the end; an unended last line is no line.
fn read_line(input: &mut impl BufRead, buffer: &mut Vec<u8>) -> io::Result<Option<bool>> {
    let mut fits = true;
    loop {
        let available = input.fill_buf()?;
        if available.is_empty() {
            return Ok(None);
        }
        let end = available.iter().position(|&byte| byte == b'\n');
        let take = end.unwrap_or(available.len());
        if fits && buffer.len() + take <= MAIN_LINE {
            buffer.extend_from_slice(&available[..take]);
        } else {
            fits = false;
            buffer.clear();
        }
        input.consume(end.map_or(take, |end| end + 1));
        if end.is_some() {
            return Ok(Some(fits));
        }
    }
}

fn parse(bytes: &[u8]) -> Option<Line> {
    let mut line: Value = serde_json::from_slice(bytes).ok()?;
    let fields = line.as_object_mut()?;
    if fields.remove("version")?.as_u64()? != 1 {
        return None;
    }
    serde_json::from_value(line).ok()
}
