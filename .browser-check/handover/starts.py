"""Starting an Agent whose program this machine has under its other name only: Qoder's edition for China."""
import json, os, shutil, signal, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matrix, ob
from matrix import *  # noqa: F401,F403


def shown_path(folder):
    """Puts `folder` on the PATH of every new terminal. On Windows that is the person's own, in the registry; its old value comes back."""
    if os.name != "nt":
        return None
    assert os.environ.get("GITHUB_ACTIONS") == "true", "only on a disposable machine"
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment", 0, winreg.KEY_READ | winreg.KEY_WRITE) as key:
        try:
            before = winreg.QueryValueEx(key, "Path")
        except FileNotFoundError:
            before = ("", winreg.REG_EXPAND_SZ)
        winreg.SetValueEx(key, "Path", 0, before[1], f"{folder};{before[0]}" if isinstance(folder, str) else folder[0])
    return before


def start(sb, a, names, expected):
    """With `names` on the PATH, `agent start qodercli` must run `expected`, and be known as an Agent when that is Qoder's own."""
    ending = ".exe" if os.name == "nt" else ""
    folder = sb.root / "bin"
    folder.mkdir()
    for each in names:
        shutil.copy(os.environ["STANDIN"], folder / (each + ending))
    plain = sb.env
    sb.env = lambda **extra: plain(**{"PATH": str(folder) + os.pathsep + plain()["PATH"], **extra})
    sb.install(a)
    before = shown_path(str(folder))
    try:
        sb.start()
        first = sb.open("echo")
        time.sleep(4)
        since = time.time()

        def running():
            # macOS names a program as its shell did, without the folder.
            low = str(folder).lower()
            return [(pid, p[0], os.path.basename(p[2]).removesuffix(".exe")) for pid, p in ob.processes().items()
                    if (p[2] or "").lower().startswith(low) or p[2] in names]

        code, doc = sb.doc("agent", "start", "qodercli", "--panel", first["panel"], "--cwd", str(sb.root / "work"))
        sb.say("agent start: exit", code, json.dumps(doc.get("result") or doc)[:500])
        found = []
        for _ in range(100):
            found = running()
            if found:
                break
            time.sleep(0.25)
        sb.say("*** with", " and ".join(names), "installed, a start runs", [name for _, _, name in found], f"after {time.time() - since:.1f}s")
        time.sleep(2.5)
        _, agents = sb.doc("agent", "list")
        known = [x.get("provider") for x in (agents.get("result") or {}).get("items") or []]
        sb.say("*** known as an Agent:", known)
        _, listed = sb.doc("terminal", "list")
        for each in (listed.get("result") or {}).get("terminals") or []:
            if (each.get("boundTo") or {}).get("panelId") != first["panel"]:
                done = sb.run(sb.client(), "terminal", "read", each["terminalId"], "--source", "visible", "--plain")
                for line in done.stdout.splitlines():
                    if line.strip():
                        sb.say("   |", line[:150])
        for pid, created, _ in running():
            if not ob.end_exact(pid, created, sb.root) and os.name == "posix" and ob.alive(pid, created):
                os.kill(pid, signal.SIGKILL)
        return since, code == 0 and [name for _, _, name in found] == [expected] and (expected == "qoder" or known == ["qodercli"])
    finally:
        if before is not None:
            shown_path(before)


def qoder(sb, a):
    """Only `qoderclicn` first, then in an install of its own both; the dispatcher `qoder` is no Agent by itself."""
    since, one = start(sb, a, ("qoderclicn",), "qoderclicn")
    second = ob.Sandbox(sb.name + "-both").create()
    second.t0 = sb.t0
    try:
        _, both = start(second, a, ("qoderclicn", "qoder"), "qoder")
    finally:
        second.cleanup()
    report(sb, since, a, one and both)


if __name__ == "__main__":
    matrix.__dict__.update(qoder=qoder)
    matrix.main()
