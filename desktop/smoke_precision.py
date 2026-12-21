"""Test a native offline download without opening the user's vault."""
import json
import sys
import tempfile
from pathlib import Path
from redline import Desktop, Gtk, GLib, ASSET


class TestDesktop(Desktop):
    def destination(self, download, suggested):
        assert suggested.endswith("-editable.pdf")
        download.set_destination(exported.as_uri())
        download.connect("finished", lambda *_: Gtk.main_quit())
        return True


with tempfile.TemporaryDirectory() as folder:
    exported = Path(folder) / "sheet.pdf"
    app = TestDesktop(Path(folder) / "library", Path(sys.argv[1]) if len(sys.argv) > 1 else ASSET)
    app.try_workspace.clicked()
    assert app.temporary and app.web.get_context().is_ephemeral()

    def check(view, result):
        info = json.loads(view.evaluate_javascript_finish(result).to_string())
        if info and info.startswith("Export failed"):
            print(info)
            Gtk.main_quit()
            return
        GLib.timeout_add(400, poll)

    def poll():
        app.web.evaluate_javascript("""JSON.stringify((()=>{
            const el=id=>document.getElementById(id);
            if(!el("startup")?.hidden || !document.querySelector(".sourceImage")?.naturalWidth)return "";
            if(!window.atMarkup){window.atMarkup=true;el("tab-markup").click();return "";}
            const canvas=document.querySelector("canvas.inkSurface.editing");
            if(canvas&&!window.sent&&!el("snapEnabled").disabled){
                window.sent=true;
                el("inkCount").click();
                const r=canvas.getBoundingClientRect();
                canvas.dispatchEvent(new PointerEvent("pointerdown",{isPrimary:true,
                  clientX:r.left+r.width/2,clientY:r.top+r.height/2,button:0}));
                el("editablePdf").click();
            }
            return el("exportNotice").textContent;
        })())""", -1, None, None, None, check)
        return False

    GLib.timeout_add(400, poll)
    GLib.timeout_add_seconds(45, Gtk.main_quit)
    Gtk.main()
    assert exported.is_file() and exported.read_bytes().startswith(b"%PDF-")
    assert not app.vault.path.exists()
    app.lock()
    print("Native temporary workspace indexed the workshop and exported an editable PDF.")
