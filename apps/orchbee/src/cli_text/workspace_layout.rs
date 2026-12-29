//! The `workspace layout` text: the Workspace's Areas as a tree, with what the named window shows
//! marked beside its lines. It reads the machine document alone, so both formats say the same.
use super::Locale;
use crate::cli_text::escape::{display_width, escape, quoted, unquoted};
use crate::invocation::handles;
use orchbee_workbench_protocol::{ClientKind, WebContentFileUrl};
use serde_json::Value;
use std::borrow::Cow;

/// The furthest column marks start at; a wider line keeps two spaces before its marks.
const MARK_COLUMN: usize = 60;

struct Words {
    workspace: &'static str,
    area: &'static str,
    file_bar: &'static str,
    floating_area: &'static str,
    floating_file_bar: &'static str,
    tab: &'static str,
    panel: &'static str,
    terminal: &'static str,
    child_terminal: &'static str,
    file: &'static str,
    page: &'static str,
    blank_page: &'static str,
    processes: &'static str,
    usage: &'static str,
    group: &'static str,
    pinned: &'static str,
    not_running: &'static str,
    on: &'static str,
    this_computer: &'static str,
    client: &'static str,
    focus: &'static str,
    shown: &'static str,
    caller: &'static str,
    covered: &'static str,
    folded: &'static str,
    hidden: &'static str,
    visibility_unknown: &'static str,
    maximized: &'static str,
    maximized_unknown: &'static str,
    normal: &'static str,
    expanded: &'static str,
    picture_in_picture: &'static str,
    mode_unknown: &'static str,
    position_unknown: &'static str,
    stack: &'static str,
    stack_unknown: &'static str,
    explorer: &'static str,
    search: &'static str,
    source_control: &'static str,
    view_unknown: &'static str,
    follows: &'static str,
    input_here: &'static str,
    input_elsewhere: &'static str,
    input_unknown: &'static str,
    peek_shown: &'static str,
    peek_unknown: &'static str,
    pixels: &'static str,
    cells: &'static str,
    size_unknown: &'static str,
    focus_none: &'static str,
    focus_unknown: &'static str,
    ready: &'static str,
    none_ready: &'static str,
    shows_workspace: &'static str,
    /// Left, right and between across; top, bottom and between down; between both ways.
    places: [&'static str; 7],
}

const EN: Words = Words {
    workspace: "Workspace",
    area: "Area",
    file_bar: "File Bar",
    floating_area: "Floating window",
    floating_file_bar: "Floating File Bar",
    tab: "Tab",
    panel: "Panel",
    terminal: "terminal",
    child_terminal: "child terminal",
    file: "file",
    page: "page",
    blank_page: "blank page",
    processes: "Ports & Processes",
    usage: "Usage",
    group: "group",
    pinned: "pinned",
    not_running: "not running",
    on: "on",
    this_computer: "this computer",
    client: "Client",
    focus: "← focus",
    shown: "← shown",
    caller: "← you are here",
    covered: "covered",
    folded: "folded",
    hidden: "hidden",
    visibility_unknown: "visibility unknown",
    maximized: "maximized",
    maximized_unknown: "maximize unknown",
    normal: "normal",
    expanded: "expanded",
    picture_in_picture: "picture in picture",
    mode_unknown: "mode unknown",
    position_unknown: "position unknown",
    stack: "stack",
    stack_unknown: "stack unknown",
    explorer: "Explorer",
    search: "Search",
    source_control: "Source Control",
    view_unknown: "view unknown",
    follows: "follows",
    input_here: "input: this window",
    input_elsewhere: "input: elsewhere",
    input_unknown: "input: unknown",
    peek_shown: "Peek: ",
    peek_unknown: "Peek: unknown",
    pixels: "px",
    cells: "cells",
    size_unknown: "size unknown",
    focus_none: "no Area has focus",
    focus_unknown: "focus unknown",
    ready: "Ready windows:",
    none_ready: "No window is ready.",
    shows_workspace: "shows this Workspace",
    places: [
        "left", "right", "middle", "top", "bottom", "middle", "center",
    ],
};

const ZH: Words = Words {
    workspace: "工作区",
    area: "区域",
    file_bar: "文件栏",
    floating_area: "浮窗",
    floating_file_bar: "浮窗 文件栏",
    tab: "标签页",
    panel: "面板",
    terminal: "终端",
    child_terminal: "子终端",
    file: "文件",
    page: "网页",
    blank_page: "空白页",
    processes: "端口与进程",
    usage: "用量",
    group: "分组",
    pinned: "置顶",
    not_running: "未运行",
    on: "在",
    this_computer: "这台电脑",
    client: "客户端",
    focus: "← 焦点",
    shown: "← 显示中",
    caller: "← 你在这里",
    covered: "被遮住",
    folded: "收起",
    hidden: "隐藏",
    visibility_unknown: "可见性未知",
    maximized: "已最大化",
    maximized_unknown: "最大化未知",
    normal: "普通",
    expanded: "展开",
    picture_in_picture: "画中画",
    mode_unknown: "模式未知",
    position_unknown: "位置未知",
    stack: "叠放",
    stack_unknown: "叠放未知",
    explorer: "资源管理器",
    search: "搜索",
    source_control: "源代码管理",
    view_unknown: "视图未知",
    follows: "跟着",
    input_here: "输入：此窗口",
    input_elsewhere: "输入：别处",
    input_unknown: "输入：未知",
    peek_shown: "弹出预览：",
    peek_unknown: "弹出预览：未知",
    pixels: "像素",
    cells: "单元格",
    size_unknown: "尺寸未知",
    focus_none: "焦点不在任何区域",
    focus_unknown: "焦点未知",
    ready: "就绪的窗口：",
    none_ready: "没有就绪的窗口。",
    shows_workspace: "显示此工作区",
    places: ["左", "右", "中", "上", "下", "中", "正中"],
};

/// Where a leaf of a split tree sits across one direction, by the splits it went first or second
/// in: touching only the first edge, only the second, neither, or both, which needs no word.
#[derive(Clone, Copy, Default)]
struct Sides {
    first: bool,
    second: bool,
}

#[derive(Clone, Copy)]
enum Place {
    Start,
    End,
    Middle,
}

impl Sides {
    const fn place(self) -> Option<Place> {
        match (self.first, self.second) {
            (false, false) => None,
            (true, false) => Some(Place::Start),
            (false, true) => Some(Place::End),
            (true, true) => Some(Place::Middle),
        }
    }
}

/// The leaves of a split tree of Areas or Panels, each with where it sits across and down.
fn leaves<'a>(
    node: &'a Value,
    across: Sides,
    down: Sides,
    out: &mut Vec<(Sides, Sides, &'a Value)>,
) {
    if node["kind"] != "split" {
        out.push((across, down, node));
        return;
    }
    let horizontal = node["orientation"] == "horizontal";
    for (index, child) in node["children"]
        .as_array()
        .into_iter()
        .flatten()
        .enumerate()
    {
        let (mut across, mut down) = (across, down);
        let sides = if horizontal { &mut across } else { &mut down };
        if index == 0 {
            sides.first = true;
        } else {
            sides.second = true;
        }
        leaves(child, across, down, out);
    }
}

/// The branch a tree line starts with, and the prefix its own children continue.
fn branch(prefix: &str, last: bool) -> (String, String) {
    if last {
        (format!("{prefix}└─ "), format!("{prefix}   "))
    } else {
        (format!("{prefix}├─ "), format!("{prefix}│  "))
    }
}

fn text(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

/// A page's address as the tree names it, which the document already gives without its query and
/// fragment: without its scheme, and a site's root without its lone `/`; a page that shows a file
/// goes by the file's path.
fn address(url: &str) -> Cow<'_, str> {
    if let Ok(file) = WebContentFileUrl::parse(url) {
        return Cow::Owned(file.path());
    }
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .unwrap_or(url);
    Cow::Borrowed(match rest.split_once('/') {
        Some((host, "")) => host,
        _ => rest,
    })
}

impl super::CliText {
    pub(crate) fn cli_workspace_layout(self, document: &Value) -> String {
        let result = &document["result"];
        let window = &result["window"];
        let view = Some(&window["view"]).filter(|view| view.is_object() && view["kind"].is_null());
        let mut tree = Tree {
            cli: self,
            words: match self.locale {
                Locale::EnUs => &EN,
                Locale::ZhCn => &ZH,
            },
            shared: &result["shared"],
            // A window that does not show the Workspace marks nothing in it.
            view: view.filter(|view| view["shown"] == true),
            lines: Vec::new(),
        };
        tree.heading(document, window, view);
        tree.areas();
        tree.peek();
        if window.is_null() {
            tree.ready(&result["readyClients"]);
        }
        tree.finish()
    }
}

struct Tree<'a> {
    cli: super::CliText,
    words: &'static Words,
    shared: &'a Value,
    view: Option<&'a Value>,
    lines: Vec<(String, Vec<String>)>,
}

impl<'a> Tree<'a> {
    fn push(&mut self, line: String, marks: Vec<String>) {
        self.lines.push((line, marks));
    }

    fn finish(self) -> String {
        let column = self
            .lines
            .iter()
            .filter(|(_, marks)| !marks.is_empty())
            .map(|(line, _)| display_width(line))
            .filter(|width| *width <= MARK_COLUMN)
            .max()
            .unwrap_or_default();
        let mut text = String::new();
        for (line, marks) in self.lines {
            text.push_str(&line);
            if !marks.is_empty() {
                let width = display_width(&line);
                text.push_str(&" ".repeat(column.saturating_sub(width) + 2));
                text.push_str(&marks.join(" · "));
            }
            text.push('\n');
        }
        text
    }

    fn heading(&mut self, document: &Value, window: &Value, view: Option<&Value>) {
        let shared = self.shared;
        let mut line = format!(
            "{} {} {}",
            self.words.workspace,
            quoted(text(&shared["label"])),
            handles::workspace(text(&shared["workspaceId"]))
        );
        if shared["machine"] != "local" {
            line.push_str(&format!(" · {}", self.machine(text(&shared["machine"]))));
        }
        self.push(line, Vec::new());
        if window.is_object() {
            let line = self.window(document, window, view);
            self.push(line, Vec::new());
        }
    }

    /// The named window's line: what it is and how it draws this Workspace, or why it says nothing.
    fn window(&self, document: &Value, window: &Value, view: Option<&Value>) -> String {
        let id = escape(text(&window["clientId"]));
        let kind = match window["clientKind"].as_str() {
            Some("desktop") => self.cli.client_kind_label(ClientKind::Desktop),
            Some("tui") => self.cli.client_kind_label(ClientKind::Tui),
            _ => self.words.client,
        };
        let english = self.cli.locale == Locale::EnUs;
        let Some(view) = view else {
            return if english {
                format!(
                    "Window {id} ({kind}) does not report how it shows a Workspace; it may be an earlier build."
                )
            } else {
                format!("窗口 {id}（{kind}）不报告它怎样显示工作区，它可能是较早的版本。")
            };
        };
        if view["shown"] != true {
            return if english {
                format!("Window {id} ({kind}) does not show this Workspace.")
            } else {
                format!("窗口 {id}（{kind}）没有显示这个工作区。")
            };
        }
        let mut parts = vec![if english {
            format!("Window {id} ({kind})")
        } else {
            format!("窗口 {id}（{kind}）")
        }];
        let size = &view["window"];
        parts.push(match (size["width"].as_u64(), size["height"].as_u64()) {
            (Some(width), Some(height)) => format!(
                "{width}×{height} {}",
                if size["unit"] == "cell" {
                    self.words.cells
                } else {
                    self.words.pixels
                }
            ),
            _ => self.words.size_unknown.to_owned(),
        });
        match view["focus"]["kind"].as_str() {
            Some("none") => parts.push(self.words.focus_none.to_owned()),
            Some("unknown") => parts.push(self.words.focus_unknown.to_owned()),
            _ => {}
        }
        let (drawn, shared) = (
            text(&view["workbenchRevision"]),
            text(&document["source"]["revision"]),
        );
        if drawn != shared {
            parts.push(if english {
                format!("drawn at revision {drawn}; the layout above is revision {shared}")
            } else {
                format!("窗口按版本 {drawn} 绘制，上面的布局是版本 {shared}")
            });
        }
        parts.join(" · ")
    }

    /// Where something is placed, by the label the Session saved for that machine.
    fn machine(&self, machine: &str) -> String {
        if machine == "local" {
            return format!("{} {}", self.words.on, self.words.this_computer);
        }
        let label = self.shared["machines"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|entry| entry["machine"] == machine)
            .and_then(|entry| entry["label"].as_str());
        format!(
            "{} {}",
            self.words.on,
            label.map_or_else(|| escape(machine), quoted)
        )
    }

    fn place(&self, across: Sides, down: Sides) -> Option<String> {
        let [left, right, between, top, bottom, middle, center] = self.words.places;
        Some(match (across.place(), down.place()) {
            (None, None) => return None,
            (Some(Place::Middle), Some(Place::Middle)) => center.to_owned(),
            (Some(across), down) => {
                let across = match across {
                    Place::Start => left,
                    Place::End => right,
                    Place::Middle => between,
                };
                match down.map(|down| Self::down(down, top, bottom, middle)) {
                    None => across.to_owned(),
                    Some(down) if self.cli.locale == Locale::EnUs => format!("{down} {across}"),
                    Some(down) => format!("{across}{down}"),
                }
            }
            (None, Some(down)) => Self::down(down, top, bottom, middle).to_owned(),
        })
    }

    const fn down(
        place: Place,
        top: &'static str,
        bottom: &'static str,
        middle: &'static str,
    ) -> &'static str {
        match place {
            Place::Start => top,
            Place::End => bottom,
            Place::Middle => middle,
        }
    }

    fn areas(&mut self) {
        let shared = self.shared;
        let mut docked = Vec::new();
        leaves(
            &shared["root"],
            Sides::default(),
            Sides::default(),
            &mut docked,
        );
        let floating = shared["floating"].as_array().map_or(&[][..], Vec::as_slice);
        let count = docked.len();
        for (index, (across, down, node)) in docked.into_iter().enumerate() {
            let place = self.place(across, down);
            self.area(
                node,
                place,
                false,
                floating.is_empty() && index + 1 == count,
            );
        }
        for (index, node) in floating.iter().enumerate() {
            self.area(node, None, true, index + 1 == floating.len());
        }
    }

    fn area(&mut self, node: &'a Value, place: Option<String>, floating: bool, last: bool) {
        let (mut line, prefix) = branch("", last);
        if let Some(place) = place {
            line.push_str(&place);
            line.push(' ');
        }
        if node["kind"] == "file-bar" {
            line.push_str(if floating {
                self.words.floating_file_bar
            } else {
                self.words.file_bar
            });
            if let Some(id) = node["areaId"].as_str() {
                line.push(' ');
                line.push_str(&handles::area(id));
            }
            let marks = self.file_bar_marks();
            self.push(line, marks);
            return;
        }
        let context = text(&node["terminalContextId"]);
        line.push_str(&format!(
            "{} {}",
            if floating {
                self.words.floating_area
            } else {
                self.words.area
            },
            handles::area(context)
        ));
        let area = self.view.and_then(|view| {
            view["areas"]
                .as_array()?
                .iter()
                .find(|area| area["terminalContextId"] == context)
        });
        let marks = self.area_marks(context, area);
        self.push(line, marks);
        let tabs = node["tabs"].as_array().map_or(&[][..], Vec::as_slice);
        for (index, tab) in tabs.iter().enumerate() {
            self.tab(tab, &node["groups"], area, &prefix, index + 1 == tabs.len());
        }
    }

    fn focused(&self, context: &str) -> bool {
        self.view.is_some_and(|view| {
            view["focus"]["kind"] == "area" && view["focus"]["terminalContextId"] == context
        })
    }

    fn area_marks(&self, context: &str, area: Option<&Value>) -> Vec<String> {
        let mut marks = Vec::new();
        if self.focused(context) {
            marks.push(self.words.focus.to_owned());
        }
        let Some(area) = area else {
            return marks;
        };
        marks.extend(self.visibility(&area["visibility"]).map(str::to_owned));
        match area["maximized"].as_bool() {
            Some(true) => marks.push(self.words.maximized.to_owned()),
            Some(false) => {}
            None => marks.push(self.words.maximized_unknown.to_owned()),
        }
        if area["floating"].is_object() {
            self.floating_marks(&area["floating"], &mut marks);
        }
        marks
    }

    fn file_bar_marks(&self) -> Vec<String> {
        let Some(view) = self.view else {
            return Vec::new();
        };
        let bar = &view["fileBar"];
        let mut marks = Vec::new();
        if view["focus"]["kind"] == "file-bar" {
            marks.push(self.words.focus.to_owned());
        }
        marks.extend(self.visibility(&bar["visibility"]).map(str::to_owned));
        // A hidden File Bar shows no view and follows nothing a person can see.
        if bar["visibility"] != "hidden" {
            marks.push(
                match bar["view"].as_str() {
                    Some("explorer") => self.words.explorer,
                    Some("search") => self.words.search,
                    Some("source-control") => self.words.source_control,
                    _ => self.words.view_unknown,
                }
                .to_owned(),
            );
            if let Some(presentation) = bar["followsPresentationId"].as_str() {
                marks.push(format!(
                    "{} {}",
                    self.words.follows,
                    self.presentation_label(presentation)
                ));
            }
        }
        if bar["floating"].is_object() {
            self.floating_marks(&bar["floating"], &mut marks);
        }
        marks
    }

    fn visibility(&self, visibility: &Value) -> Option<&'static str> {
        match visibility.as_str() {
            Some("covered") => Some(self.words.covered),
            Some("folded") => Some(self.words.folded),
            Some("hidden") => Some(self.words.hidden),
            Some("unknown") => Some(self.words.visibility_unknown),
            _ => None,
        }
    }

    fn floating_marks(&self, floating: &Value, marks: &mut Vec<String>) {
        marks.push(
            match floating["mode"].as_str() {
                Some("normal") => self.words.normal,
                Some("expanded") => self.words.expanded,
                Some("picture-in-picture") => self.words.picture_in_picture,
                _ => self.words.mode_unknown,
            }
            .to_owned(),
        );
        let bounds = &floating["bounds"];
        marks.push(
            match (
                bounds["x"].as_i64(),
                bounds["y"].as_i64(),
                bounds["width"].as_u64(),
                bounds["height"].as_u64(),
            ) {
                (Some(x), Some(y), Some(width), Some(height)) => {
                    format!("{x},{y} {width}×{height}")
                }
                _ => self.words.position_unknown.to_owned(),
            },
        );
        marks.push(floating["stack"].as_u64().map_or_else(
            || self.words.stack_unknown.to_owned(),
            |stack| format!("{} {stack}", self.words.stack),
        ));
    }

    /// The label of the terminal `id` names anywhere in the Workspace, else its ID.
    fn presentation_label(&self, id: &str) -> String {
        fn find<'v>(node: &'v Value, id: &str) -> Option<&'v Value> {
            match node["kind"].as_str() {
                Some("split") => node["children"]
                    .as_array()?
                    .iter()
                    .find_map(|child| find(child, id)),
                Some("tabs") => node["tabs"]
                    .as_array()?
                    .iter()
                    .find_map(|tab| find(&tab["root"], id)),
                Some("panel") => {
                    let content = &node["content"];
                    std::iter::once(&content["primaryPresentation"])
                        .chain(
                            content["childPresentations"]
                                .as_array()
                                .into_iter()
                                .flatten(),
                        )
                        .find(|presentation| presentation["presentationId"] == id)
                }
                _ => None,
            }
        }
        std::iter::once(&self.shared["root"])
            .chain(self.shared["floating"].as_array().into_iter().flatten())
            .find_map(|node| find(node, id))
            .map_or_else(
                || escape(id),
                |presentation| quoted(text(&presentation["displayLabel"])),
            )
    }

    fn tab(
        &mut self,
        tab: &'a Value,
        groups: &Value,
        area: Option<&'a Value>,
        prefix: &str,
        last: bool,
    ) {
        let (mut line, rest) = branch(prefix, last);
        line.push_str(&format!(
            "{} {} {}",
            self.words.tab,
            quoted(text(&tab["label"])),
            handles::tab(text(&tab["tabId"]))
        ));
        if let Some(group) = groups
            .as_array()
            .into_iter()
            .flatten()
            .find(|group| tab["groupId"].is_string() && group["groupId"] == tab["groupId"])
        {
            line.push_str(&format!(
                " · {} {}",
                self.words.group,
                quoted(text(&group["label"]))
            ));
        }
        if tab["pinned"] == true {
            line.push_str(&format!(" · {}", self.words.pinned));
        }
        // Only the Tab the window shows in its Area has Panels the window draws.
        let area = area.filter(|area| area["shownTabId"] == tab["tabId"]);
        let marks = if area.is_some() {
            vec![self.words.shown.to_owned()]
        } else {
            Vec::new()
        };
        self.push(line, marks);
        let mut panels = Vec::new();
        leaves(
            &tab["root"],
            Sides::default(),
            Sides::default(),
            &mut panels,
        );
        let count = panels.len();
        for (index, (across, down, panel)) in panels.into_iter().enumerate() {
            let place = self.place(across, down);
            self.panel(panel, place, area, &rest, index + 1 == count);
        }
    }

    /// One Panel and its content; `area` is the window's Area while it shows this Panel's Tab.
    fn panel(
        &mut self,
        panel: &'a Value,
        place: Option<String>,
        area: Option<&'a Value>,
        prefix: &str,
        last: bool,
    ) {
        let (mut line, rest) = branch(prefix, last);
        let id = text(&panel["panelId"]);
        if let Some(place) = place {
            line.push_str(&place);
            line.push(' ');
        }
        line.push_str(&format!("{} {}", self.words.panel, handles::panel(id)));
        let mut marks = Vec::new();
        if let Some(area) = area {
            if area["focusedPanelId"] == id && self.focused(text(&area["terminalContextId"])) {
                marks.push(self.words.focus.to_owned());
            }
            if area["maximizedPanelId"] == id {
                marks.push(self.words.maximized.to_owned());
            }
        }
        self.push(line, marks);
        let content = &panel["content"];
        let indent = format!("{rest}   ");
        match content["kind"].as_str() {
            Some("terminal") => {
                let shown = area.and_then(|area| {
                    area["terminals"]
                        .as_array()?
                        .iter()
                        .find(|terminal| terminal["panelId"] == id)
                });
                self.presentation(
                    &indent,
                    &content["primaryPresentation"],
                    content,
                    shown,
                    true,
                );
                for child in content["childPresentations"]
                    .as_array()
                    .into_iter()
                    .flatten()
                {
                    self.presentation(&indent, child, content, shown, false);
                }
            }
            Some("file") => {
                let mut line = format!(
                    "{indent}{}{} {}",
                    if area.is_some() { "▸ " } else { "  " },
                    self.words.file,
                    quoted(text(&content["label"]))
                );
                if let Some(path) = content["path"].as_str() {
                    line.push(' ');
                    line.push_str(&unquoted(path));
                }
                if content["machine"] != self.shared["machine"] {
                    line.push_str(&format!(" · {}", self.machine(text(&content["machine"]))));
                }
                line.push(' ');
                line.push_str(&handles::content(text(&content["contentId"])));
                self.push(line, Vec::new());
            }
            Some("web") => {
                let mut line = format!(
                    "{indent}{}{} {}",
                    if area.is_some() { "▸ " } else { "  " },
                    self.words.page,
                    content["url"].as_str().map_or_else(
                        || self.words.blank_page.to_owned(),
                        |url| unquoted(&address(url))
                    )
                );
                if content["machine"] != self.shared["machine"] {
                    line.push_str(&format!(" · {}", self.machine(text(&content["machine"]))));
                }
                line.push(' ');
                line.push_str(&handles::content(text(&content["contentId"])));
                self.push(line, Vec::new());
            }
            Some(page @ ("processes" | "usage")) => {
                let line = format!(
                    "{indent}{}{} {}",
                    if area.is_some() { "▸ " } else { "  " },
                    if page == "usage" {
                        self.words.usage
                    } else {
                        self.words.processes
                    },
                    handles::content(text(&content["contentId"]))
                );
                self.push(line, Vec::new());
            }
            _ => {}
        }
    }

    /// One terminal of a terminal content: its main terminal, which names the content, or a
    /// child terminal. `shown` is the terminal the window draws in this Panel.
    fn presentation(
        &mut self,
        indent: &str,
        presentation: &Value,
        content: &Value,
        shown: Option<&Value>,
        main: bool,
    ) {
        let id = text(&presentation["presentationId"]);
        let shown = shown.filter(|terminal| terminal["presentationId"] == id);
        let mut line = format!("{indent}{}", if shown.is_some() { "▸ " } else { "  " });
        let running = !presentation["binding"].is_null();
        if main {
            line.push_str(&format!(
                "{} {}",
                self.words.terminal,
                quoted(text(&presentation["displayLabel"]))
            ));
            if let Some(status) = content["agentStatus"].as_str() {
                line.push_str(&format!(
                    " · {}",
                    self.cli.cli_workbench_agent_status(status)
                ));
            }
            if !running {
                line.push_str(&format!(" · {}", self.words.not_running));
            }
            if content["machine"] != self.shared["machine"] {
                line.push_str(&format!(" · {}", self.machine(text(&content["machine"]))));
            }
            line.push(' ');
            line.push_str(&handles::content(id));
        } else {
            line.push_str(&format!(
                "  {} {}",
                self.words.child_terminal,
                quoted(text(&presentation["displayLabel"]))
            ));
            if !running {
                line.push_str(&format!(" · {}", self.words.not_running));
            }
            if let Some(terminal) = presentation["binding"]["terminalId"].as_str() {
                line.push(' ');
                line.push_str(&handles::terminal(terminal));
            }
        }
        let mut marks = Vec::new();
        if self.shared["caller"]["presentationId"] == id {
            marks.push(self.words.caller.to_owned());
        }
        if let Some(shown) = shown {
            marks.push(
                match shown["holdsInput"].as_bool() {
                    Some(true) => self.words.input_here,
                    Some(false) => self.words.input_elsewhere,
                    None => self.words.input_unknown,
                }
                .to_owned(),
            );
        }
        self.push(line, marks);
    }

    /// The page a window of an earlier release shows over the Workspace, as its Peek; nothing when
    /// it shows none.
    fn peek(&mut self) {
        let Some(peek) = self.view.map(|view| &view["peek"]) else {
            return;
        };
        let line = match peek["state"].as_str() {
            Some("shown") => format!(
                "{}{}",
                self.words.peek_shown,
                handles::content(text(&peek["contentId"]))
            ),
            Some("unknown") => self.words.peek_unknown.to_owned(),
            _ => return,
        };
        self.push(line, Vec::new());
    }

    /// The windows a read can name with `--client` now.
    fn ready(&mut self, clients: &Value) {
        let clients = clients.as_array().map_or(&[][..], Vec::as_slice);
        if clients.is_empty() {
            self.push(self.words.none_ready.to_owned(), Vec::new());
            return;
        }
        self.push(self.words.ready.to_owned(), Vec::new());
        for client in clients {
            let kind = match client["clientKind"].as_str() {
                Some("desktop") => self.cli.client_kind_label(ClientKind::Desktop),
                Some("tui") => self.cli.client_kind_label(ClientKind::Tui),
                _ => self.words.client,
            };
            let mut line = format!("  {}  {kind}", escape(text(&client["clientId"])));
            if client["showsWorkspace"] == true {
                line.push_str(&format!("  {}", self.words.shows_workspace));
            }
            self.push(line, Vec::new());
        }
    }
}
