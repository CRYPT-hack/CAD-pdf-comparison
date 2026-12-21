"""Exercise a standalone workshop without creating or opening a library."""
from pathlib import Path
import json
import sys
import tempfile
from redline import Desktop, Gtk, GLib, ASSET

with tempfile.TemporaryDirectory() as folder:
    app = Desktop(Path(folder), Path(sys.argv[1]) if len(sys.argv)>1 else ASSET)
    app.try_workspace.clicked()
    assert app.temporary and app.web.get_context().is_ephemeral()
    assert app.web.get_context().get_sandbox_enabled()
    passed = False

    def check(view, result):
        global passed
        info = json.loads(view.evaluate_javascript_finish(result).to_string())
        if info.get("ready"):
            if info["accessible"] or not info["hidden"]:
                print("Unexpected library access", info)
                Gtk.main_quit()
                return
            if info["count"] == 3:
                passed = True
                Gtk.main_quit()
                return
        GLib.timeout_add(400, poll)

    def poll():
        app.web.evaluate_javascript("""JSON.stringify((()=>{
            const el=id=>document.getElementById(id);
            const ready=el("startup")?.hidden;
            if(ready && !window.checked && document.querySelector(".sourceImage")?.naturalWidth){
                window.checked=true;
                el("startSample").click();
            }
            return {ready,accessible:!!window.webkit?.messageHandlers?.redline,
                hidden:el("projects")?.hidden,count:el("flagList")?.childElementCount};
        })())""", -1, None, None, None, check)
        return False

    GLib.timeout_add(400, poll)
    GLib.timeout_add_seconds(75, Gtk.main_quit)
    Gtk.main()
    assert passed and not app.vault.path.exists()
    app.lock()
    assert app.web is None and not app.temporary
    print("Temporary mode compared the sample without a library bridge or database.")
