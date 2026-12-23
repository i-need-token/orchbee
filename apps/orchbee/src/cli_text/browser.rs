//! The words of the `browser` commands: their help, the receipts and lists they print, and their
//! own refusals. Each text reads the command's machine document alone, so both formats say the
//! same; a page's title and address are the site's, escaped before they reach the terminal.

mod operations;

use super::{
    CliText, HelpDetails,
    escape::{escape, table_label},
};
use crate::{cli_outcome::Failure, invocation::CommandPath, localization::Locale};
use serde_json::{Map, Value};

impl CliText {
    pub(crate) const fn cli_browser_help(self, path: CommandPath) -> HelpDetails {
        let en = matches!(self.locale, Locale::EnUs);
        match path {
            CommandPath::BrowserOpen => HelpDetails::new(
                "orchbee browser open <url> [--placement beside|tab|float|peek] [--panel <panel> | --area <area> | --workspace <workspace>] [--profile <name> | --temporary] [--focus --client <id>] [--format text|json]",
                if en {
                    "Open a web page. <url> reads as a page's address field reads it: 5173 opens localhost:5173, localhost:5173 and devbox:3000 get http://, other hosts get https://, and an http or https address opens as written; anything else is refused url-invalid before the Session is asked.\nbeside, the default in an Orchbee terminal, puts the page right of the caller's Panel, or of --panel; tab opens a new Tab after the caller's Tab, or at the end of --area or --workspace, and --area takes only tab; float opens it in that Workspace's floating window; peek opens it in one Desktop window's Peek, the one --client names or the only ready one, and never in a TUI. Outside an Orchbee terminal, name --panel, --area or --workspace. A caller terminal that no longer exists is an error, never the place a window focuses.\nThe page runs on the caller terminal's machine, whose localhost it loads, unless orchbee --machine <name-or-id> browser open names another; outside a terminal, on the named place's machine. It uses the Default profile unless --profile names one or --temporary asks for a new blank one; an unknown name lists the profiles. An Area that already shows the address on that machine and profile shows that page instead.\nThe keyboard stays where it is unless --focus moves it to the page in the window --client names. The receipt names the page and where it went, which windows show it or hold it in the background, and whether the keyboard moved. With no Desktop running, the page waits in the layout and loads once Desktop shows this Session. Close a page with orchbee content close. JSON emits orchbee.browser.open v1."
                } else {
                    "打开一个网页。<url> 的读法与网页地址栏相同：5173 打开 localhost:5173，localhost:5173 和 devbox:3000 补 http://，其他主机补 https://，http 或 https 地址照写打开；其余输入在询问会话之前就以 url-invalid 拒绝。\nbeside 在 Orchbee 终端里是默认值，把网页放在调用方面板或 --panel 指定面板的右边；tab 在调用方标签页后面新建标签页，或放在 --area、--workspace 的最后，--area 只能与 tab 一起用；float 放进那个工作区的浮窗；peek 在一个桌面端窗口的弹出预览里打开，即 --client 指定的窗口或唯一就绪的窗口，绝不放进 TUI。不在 Orchbee 终端里运行时，请给出 --panel、--area 或 --workspace。调用方终端已不存在时报错，绝不改用窗口焦点所在的地方。\n网页在调用方终端的机器上运行，加载那台机器的 localhost，orchbee --machine <name-or-id> browser open 可指定别的机器；不在终端里时用所指位置的机器。默认使用「默认」身份，--profile 指定一个身份，--temporary 使用新的空白临时身份；名字不存在时列出所有身份。区域里已经在同一机器、同一身份下显示这个地址时，改为显示那个网页。\n键盘默认不动，--focus 把键盘移到 --client 所指窗口里的这个网页。回执写明网页和它的位置、哪些窗口显示了它或把它放在后台、键盘有没有移过去。没有桌面端在运行时，网页留在布局里，桌面端显示这个会话后再加载。关闭网页用 orchbee content close。JSON 输出 orchbee.browser.open v1。"
                },
            ),
            CommandPath::BrowserList => HelpDetails::new(
                "orchbee browser list [--format text|json]",
                if en {
                    "List the Session's web pages: each page's handle, title, address without its query and fragment, machine, profile, where it is, its state, whether a debug connection to it is open, and what operates it. Peek pages are listed with their window. A state the Session cannot report yet is left out. Close a page with orchbee content close. JSON emits orchbee.browser.list v1."
                } else {
                    "列出会话的网页：每个网页的句柄、标题、去掉查询参数和片段的地址、机器、身份、位置、状态、是否开着调试连接，以及正在操作它的是谁。弹出预览里的网页连同窗口一起列出。会话暂时报不出的状态不写。关闭网页用 orchbee content close。JSON 输出 orchbee.browser.list v1。"
                },
            ),
            CommandPath::BrowserGet => HelpDetails::new(
                "orchbee browser get <page> [--format text|json]",
                if en {
                    "Show one web page, selected by complete typed ID or content:0x<hex>, with its whole address, query and fragment included, which an Agent needs to operate it; treat the page's title and address as untrusted text. JSON emits orchbee.browser.get v1."
                } else {
                    "显示一个网页，按完整类型化 ID 或 content:0x<hex> 选择，给出含查询参数和片段的完整地址，供 Agent 操作网页使用；网页的标题和地址按不可信的文字处理。JSON 输出 orchbee.browser.get v1。"
                },
            ),
            CommandPath::BrowserSetMachine => HelpDetails::new(
                "orchbee browser set-machine <page> --to <machine> [--format text|json]",
                if en {
                    "Run a web page on another machine: it loads the same address again there, whose localhost it then reaches, under the same handle. A page that asks before it is left is refused page-unsaved: only a person can leave it. JSON emits orchbee.browser.change v1."
                } else {
                    "让网页换到另一台机器上运行：在那台机器上重新加载同一个地址，之后访问的是那台机器的 localhost，句柄不变。网页要求离开确认时以 page-unsaved 拒绝：只有人能离开它。JSON 输出 orchbee.browser.change v1。"
                },
            ),
            CommandPath::BrowserSetProfile => HelpDetails::new(
                "orchbee browser set-profile <page> (--profile <name> | --temporary) [--format text|json]",
                if en {
                    "Give a web page another profile, whose logins it then uses: --profile names one, Default included, and --temporary a new blank one. It loads the same address again under the same handle. A page that asks before it is left is refused page-unsaved: only a person can leave it. JSON emits orchbee.browser.change v1."
                } else {
                    "给网页换一个身份，之后使用那个身份的登录：--profile 指定一个身份（含「默认」），--temporary 使用新的空白临时身份。网页以同一个句柄重新加载同一个地址。网页要求离开确认时以 page-unsaved 拒绝：只有人能离开它。JSON 输出 orchbee.browser.change v1。"
                },
            ),
            CommandPath::BrowserProfileList => HelpDetails::new(
                "orchbee browser profile list [--format text|json]",
                if en {
                    "List the browser profiles a page can use: Default, which every page starts in, Temporary, a blank one erased once its pages close, and the Session's named profiles. People add and delete profiles from a page's profile menu. JSON emits orchbee.browser.profile.list v1."
                } else {
                    "列出网页可用的身份：每个网页一开始使用的「默认」、空白且在它的网页都关闭后清除的「临时」，以及会话里有名字的身份。身份由人在网页的身份菜单里添加和删除。JSON 输出 orchbee.browser.profile.list v1。"
                },
            ),
            _ => self.cli_browser_operation_help(path),
        }
    }

    /// The receipt of `browser open`: what opened where, which windows show it, and whether the
    /// keyboard moved to it.
    pub(crate) fn cli_browser_opened(self, document: &Value) -> String {
        let result = &document["result"];
        let en = matches!(self.locale, Locale::EnUs);
        let handle = text(&result["handle"]);
        let url = escape(text(&result["url"]));
        let mut lines = Vec::new();
        if result["outcome"] == "existing" {
            lines.push(if en {
                format!("That Area already shows {url} as {handle}; nothing new was opened.")
            } else {
                format!("那个区域已经以 {handle} 显示 {url}，没有打开新网页。")
            });
        } else {
            let place = match (text(&result["placed"]), en) {
                ("new-area", true) => "in a new Area",
                ("new-area", false) => "放进新区域",
                ("split", true) => "split beside the Panel",
                ("split", false) => "拆分到面板旁边",
                ("float", true) => "in the floating window",
                ("float", false) => "放进浮窗",
                ("peek", true) => "in a Desktop window's Peek",
                ("peek", false) => "在桌面端窗口的弹出预览里",
                (_, true) => "in a new Tab",
                (_, false) => "放进新标签页",
            };
            let fallback = match (text(&result["fallback"]), en) {
                ("area-limit", true) => " (no room for another Area)",
                ("area-limit", false) => "（放不下新区域）",
                ("split-limit", true) => " (the Panel is too narrow to split)",
                ("split-limit", false) => "（面板太窄，拆不开）",
                _ => "",
            };
            let machine = self.browser_machine(result);
            let profile = self.browser_profile(&result["profile"]);
            lines.push(if en {
                format!("Opened {url} as {handle} {place}{fallback}, {machine}, with {profile}.")
            } else {
                format!("已打开 {url}（{handle}），{place}{fallback}，{machine}，使用{profile}。")
            });
        }
        if let Some(line) = self.browser_shown(result) {
            lines.push(line);
        }
        match (&result["focus"]["requested"], &result["focus"]["moved"]) {
            (Value::Bool(true), Value::Bool(true)) => lines.push(
                if en {
                    "The keyboard moved to the page."
                } else {
                    "键盘已移到这个网页。"
                }
                .to_owned(),
            ),
            (Value::Bool(true), _) => lines.push(if en {
                format!(
                    "The keyboard stayed where it was ({}).",
                    text(&result["focus"]["reason"])
                )
            } else {
                format!("键盘没有移动（{}）。", text(&result["focus"]["reason"]))
            }),
            _ => {}
        }
        lines.join("\n") + "\n"
    }

    /// Which windows show a page that just opened, or why none can yet.
    fn browser_shown(self, result: &Value) -> Option<String> {
        let en = matches!(self.locale, Locale::EnUs);
        match (text(&result["desktop"]), en) {
            ("not-running", true) => {
                return Some(
                    "Desktop is not running: the page waits in the layout and loads once Desktop shows this Session."
                        .to_owned(),
                );
            }
            ("not-running", false) => {
                return Some(
                    "桌面端没有在运行：网页留在布局里，桌面端显示这个会话后再加载。".to_owned(),
                );
            }
            ("elsewhere", true) => {
                return Some(
                    "Desktop shows another Session: the page loads once it shows this one again."
                        .to_owned(),
                );
            }
            ("elsewhere", false) => {
                return Some("桌面端正显示别的会话：切回这个会话后网页再加载。".to_owned());
            }
            _ => {}
        }
        self.windows_showing(&result["windows"])
    }

    /// How many of the `windows` of a receipt show its content, or that none shows its Workspace.
    pub(super) fn windows_showing(self, windows: &Value) -> Option<String> {
        let en = matches!(self.locale, Locale::EnUs);
        let windows = windows.as_array()?;
        let count = |shows: &str| {
            windows
                .iter()
                .filter(|window| window["shows"] == shows)
                .count()
        };
        let (shown, background) = (count("shown"), count("background"));
        let mut parts = Vec::new();
        if shown > 0 {
            parts.push(match (en, shown) {
                (true, 1) => "Shown in 1 window".to_owned(),
                (true, _) => format!("Shown in {shown} windows"),
                (false, _) => format!("{shown} 个窗口显示了它"),
            });
        }
        if background > 0 {
            parts.push(match (en, background) {
                (true, 1) => "in the background in 1 window".to_owned(),
                (true, _) => format!("in the background in {background} windows"),
                (false, _) => format!("{background} 个窗口把它放在后台"),
            });
        }
        if parts.is_empty() {
            return Some(
                if en {
                    "No window shows its Workspace now."
                } else {
                    "现在没有窗口显示它所在的工作区。"
                }
                .to_owned(),
            );
        }
        let mut line = parts.join(if en { "; " } else { "，" });
        if let Some(first) = line.get(..1)
            && en
        {
            line = first.to_uppercase() + &line[1..];
        }
        line.push_str(if en { "." } else { "。" });
        Some(line)
    }

    /// `on this computer` for the one the command ran on, which a terminal on another machine makes
    /// that machine; else the Session's computer, or the machine `owner` names by its saved label.
    fn browser_machine(self, owner: &Value) -> String {
        let en = matches!(self.locale, Locale::EnUs);
        if owner["onThisComputer"] == true {
            return if en {
                "on this computer"
            } else {
                "在这台电脑上"
            }
            .to_owned();
        }
        if owner["machine"] == "local" {
            return if en {
                "on the Session's computer"
            } else {
                "在会话所在的电脑上"
            }
            .to_owned();
        }
        let name = owner["machineLabel"]
            .as_str()
            .map_or_else(|| escape(text(&owner["machine"])), table_label);
        if en {
            format!("on {name}")
        } else {
            format!("在 {name} 上")
        }
    }

    /// A profile as a person reads it.
    fn browser_profile(self, profile: &Value) -> String {
        let en = matches!(self.locale, Locale::EnUs);
        match (text(&profile["kind"]), en) {
            ("default", true) => "the Default profile".to_owned(),
            ("default", false) => "「默认」身份".to_owned(),
            ("temporary", true) => "a Temporary profile".to_owned(),
            ("temporary", false) => "临时身份".to_owned(),
            (_, true) => format!(
                "the profile {}",
                profile["name"]
                    .as_str()
                    .map_or_else(|| escape(text(&profile["profileId"])), table_label)
            ),
            (_, false) => format!(
                "身份 {}",
                profile["name"]
                    .as_str()
                    .map_or_else(|| escape(text(&profile["profileId"])), table_label)
            ),
        }
    }

    /// A page's state as a person reads it, or nothing while the Session reports none.
    fn browser_state(self, state: &Value) -> Option<String> {
        let en = matches!(self.locale, Locale::EnUs);
        Some(
            match (text(&state["kind"]), en) {
                ("placed", true) => "placed",
                ("placed", false) => "已放置",
                ("waiting-for-desktop", true) => "waiting for Desktop",
                ("waiting-for-desktop", false) => "等待桌面端",
                ("loading", true) => "loading",
                ("loading", false) => "加载中",
                ("ready", true) => "ready",
                ("ready", false) => "可以操作",
                ("closed", true) => "closed itself; loads again when opened or operated",
                ("closed", false) => "网页自己关闭了；再次打开或操作时重新加载",
                ("failed", _) => {
                    let reason = match (text(&state["reason"]), en) {
                        ("unreachable", true) => "did not answer",
                        ("unreachable", false) => "没有响应",
                        ("machine-disconnected", true) => "machine not connected",
                        ("machine-disconnected", false) => "机器未连接",
                        ("certificate", true) => "certificate not trusted",
                        ("certificate", false) => "证书不受信任",
                        ("crashed", true) => "crashed",
                        ("crashed", false) => "崩溃了",
                        (_, true) => "not responding",
                        (_, false) => "无响应",
                    };
                    return Some(if en {
                        format!("failed: {reason}")
                    } else {
                        format!("失败：{reason}")
                    });
                }
                _ => return None,
            }
            .to_owned(),
        )
    }

    /// The facts of one page after its title and address, joined into one line.
    fn browser_facts(self, page: &Value) -> String {
        let en = matches!(self.locale, Locale::EnUs);
        let mut facts = vec![
            self.browser_machine(page),
            self.browser_profile(&page["profile"]),
        ];
        if page["place"]["kind"] == "peek" {
            facts.push(
                if en {
                    "in a Peek"
                } else {
                    "在弹出预览里"
                }
                .to_owned(),
            );
        }
        if let Some(state) = self.browser_state(&page["state"]) {
            facts.push(state);
        }
        if page["debugConnection"] == true {
            facts.push(
                if en {
                    "debug connection open"
                } else {
                    "调试连接开着"
                }
                .to_owned(),
            );
        }
        match (text(&page["operator"]["kind"]), en) {
            ("terminal", true) => facts.push(format!(
                "operated by {}",
                table_label(text(&page["operator"]["name"]))
            )),
            ("terminal", false) => facts.push(format!(
                "{} 正在操作",
                table_label(text(&page["operator"]["name"]))
            )),
            ("external", true) => facts.push("operated from outside Orchbee".to_owned()),
            ("external", false) => facts.push("Orchbee 之外的程序正在操作".to_owned()),
            _ => {}
        }
        if page["confirmsLeaving"] == true {
            facts.push(
                if en {
                    "asks before it is left"
                } else {
                    "离开前会确认"
                }
                .to_owned(),
            );
        }
        facts.join(" · ")
    }

    pub(crate) fn cli_browser_list(self, document: &Value) -> String {
        let pages = document["result"]["pages"]
            .as_array()
            .map_or(&[][..], Vec::as_slice);
        if pages.is_empty() {
            return match self.locale {
                Locale::EnUs => "No web pages are open.\n",
                Locale::ZhCn => "没有打开的网页。\n",
            }
            .to_owned();
        }
        let mut out = String::new();
        for page in pages {
            out.push_str(&format!(
                "{}  {}  {}\n    {}\n",
                text(&page["handle"]),
                table_label(text(&page["title"])),
                escape(text(&page["url"])),
                self.browser_facts(page)
            ));
        }
        out
    }

    pub(crate) fn cli_browser_get(self, document: &Value) -> String {
        let page = &document["result"]["page"];
        format!(
            "{}  {}\n{}\n{}\n",
            text(&page["handle"]),
            table_label(text(&page["title"])),
            escape(text(&page["url"])),
            self.browser_facts(page)
        )
    }

    pub(crate) fn cli_browser_changed(self, document: &Value) -> String {
        let result = &document["result"];
        let en = matches!(self.locale, Locale::EnUs);
        let handle = text(&result["handle"]);
        let to = if result["action"] == "set-machine" {
            self.browser_machine(result)
        } else if en {
            format!("with {}", self.browser_profile(&result["profile"]))
        } else {
            format!("使用{}", self.browser_profile(&result["profile"]))
        };
        if result["outcome"] == "unchanged" {
            return if en {
                format!("{handle} already runs {to}; nothing changed.\n")
            } else {
                format!("{handle} 已经{to}运行，没有改变。\n")
            };
        }
        if en {
            format!("{handle} now loads its address again {to}.\n")
        } else {
            format!("{handle} 已改为{to}，重新加载了它的地址。\n")
        }
    }

    pub(crate) fn cli_browser_profiles(self, document: &Value) -> String {
        let en = matches!(self.locale, Locale::EnUs);
        let mut out = String::from(if en {
            "Default    every page starts in it\nTemporary  blank, erased once its pages close\n"
        } else {
            "默认  每个网页一开始使用它\n临时  空白，它的网页都关闭后清除\n"
        });
        for profile in document["result"]["profiles"]
            .as_array()
            .map_or(&[][..], Vec::as_slice)
        {
            out.push_str(&table_label(text(&profile["name"])));
            if profile["deleting"] == true {
                out.push_str(if en {
                    "  being deleted"
                } else {
                    "  正在删除"
                });
            }
            out.push('\n');
        }
        out
    }

    /// A browser command's own refusal.
    pub(crate) fn cli_browser_failure(self, failure: &Failure) -> String {
        self.cli_browser_refusal(failure.details.as_ref())
    }

    /// A browser command's own refusal from its machine details, with what the page raised before
    /// it.
    pub(crate) fn cli_browser_refusal(self, details: Option<&Map<String, Value>>) -> String {
        let raised = details
            .and_then(|details| details.get("raised"))
            .map(|raised| self.browser_raised(raised))
            .unwrap_or_default();
        format!("{}{raised}", self.browser_refusal_line(details))
    }

    fn browser_refusal_line(self, details: Option<&Map<String, Value>>) -> String {
        let en = matches!(self.locale, Locale::EnUs);
        let reason = details
            .and_then(|details| details.get("reason"))
            .and_then(Value::as_str)
            .unwrap_or_default();
        if let Some(line) =
            details.and_then(|details| self.browser_operation_refusal(reason, details))
        {
            return format!("{line}\n");
        }
        let line = match (reason, en) {
            ("url-invalid", true) => {
                "That is not an address a page can open: give an http or https address, a host such as localhost:5173, or a port. Nothing was opened."
            }
            ("url-invalid", false) => {
                "这不是网页能打开的地址：请给出 http 或 https 地址、localhost:5173 这样的主机，或一个端口。未打开任何网页。"
            }
            ("agent-pages-disabled", true) => {
                "This Session does not allow Agents to use web pages. A person can turn on Settings › Agents › Allow Agents to use web pages."
            }
            ("agent-pages-disabled", false) => {
                "这个会话不允许 Agent 使用网页。人可以在 设置 › Agent › 允许 Agent 使用网页 中打开。"
            }
            ("page-unsaved", true) => {
                "The page asks before it is left, as a page with unsent input does: only a person can leave it, in Desktop. Nothing changed."
            }
            ("page-unsaved", false) => {
                "这个网页要求离开前确认，例如有没提交的输入：只有人能在桌面端离开它。没有任何改变。"
            }
            ("profile-unavailable", true) => {
                "That profile is being deleted or no longer exists. Nothing changed."
            }
            ("profile-unavailable", false) => "那个身份正在删除或已不存在。没有任何改变。",
            ("profile-not-found", _) => {
                let names = std::iter::once(if en { "Default" } else { "默认" }.to_owned())
                    .chain(std::iter::once(
                        if en { "Temporary" } else { "临时" }.to_owned(),
                    ))
                    .chain(
                        details
                            .and_then(|details| details.get("profiles"))
                            .and_then(Value::as_array)
                            .into_iter()
                            .flatten()
                            .map(|name| table_label(text(name))),
                    )
                    .collect::<Vec<_>>();
                return if en {
                    format!(
                        "No profile has that name. The profiles are: {}.\n",
                        names.join(", ")
                    )
                } else {
                    format!("没有这个名字的身份。可用的身份：{}。\n", names.join("、"))
                };
            }
            ("no-client", true) => {
                "No Desktop window is ready to show a Peek, and a TUI never takes one. Open the page beside the terminal instead: --placement beside."
            }
            ("no-client", false) => {
                "没有就绪的桌面端窗口能显示弹出预览，TUI 也不接收。请改为在终端旁边打开：--placement beside。"
            }
            ("peek-busy", true) => {
                "A person is using that window's Peek, which a new page never replaces. Open the page beside the terminal instead: --placement beside."
            }
            ("peek-busy", false) => {
                "有人正在用那个窗口的弹出预览，新网页不会替换它。请改为在终端旁边打开：--placement beside。"
            }
            ("not-a-page", true) => "That content is not a web page. Nothing changed.",
            ("not-a-page", false) => "那个内容不是网页。没有任何改变。",
            (_, true) => "The browser command was refused.",
            (_, false) => "浏览器命令被拒绝。",
        };
        format!("{line}\n")
    }
}

fn text(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}
