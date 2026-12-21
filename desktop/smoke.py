"""Run on an isolated display with synthetic files. No use of the real library."""
import json
from pathlib import Path
import secrets
import sys
import tempfile

from redline import Desktop, Gtk, GLib, ASSET

temp = tempfile.TemporaryDirectory()
exported = Path(temp.name) / "review-counts.json"


class TestDesktop(Desktop):
    def destination(self, download, suggested):
        # Only for this synthetic test, replace the native save dialog with an isolated destination.
        download.set_destination(exported.as_uri())
        return True


app = TestDesktop(Path(temp.name) / "library", Path(sys.argv[1]) if len(sys.argv) > 1 else ASSET)
password = secrets.token_urlsafe(20)
finished = False
phase = 0
last = None


def status_message(data):
    return data[2] or data[-1] or data[-2] or "Loading…"


def login():
    app.password.set_text(password)
    if app.repeat:
        app.repeat.set_text(password)
    app.submit.clicked()
    assert app.web and app.web.get_context().is_ephemeral() and app.web.get_context().get_sandbox_enabled()


def evaluate(script, callback):
    app.web.evaluate_javascript(script, -1, None, None, None, callback)


def tick():
    evaluate("""JSON.stringify([!!document.querySelector('#startup[hidden]'),
        !!document.querySelector('#summary.show'),document.querySelector('#projectStatus')?.textContent,
        document.querySelector('#snapshots')?.value,document.querySelector('#note')?.value,
        document.querySelector('#decision')?.value,document.querySelector('#issueRef')?.value,
        document.querySelector('#countsPreview')?.textContent,
        document.querySelector('#results .notice')?.textContent,
        document.querySelector('#startup')?.textContent,document.querySelector('#counter')?.textContent,document.querySelector('#reviewType')?.value, document.querySelector('#estimateLine')?.value,document.querySelector('#statusText')?.textContent,window.problem])""", progress)
    return False


def progress(view, result):
    global phase, last, finished
    try:
        data = json.loads(view.evaluate_javascript_finish(result).to_string())
        if data != last:
            print("Step",phase, status_message(data),flush=True)
            last = data
        ready, compared, status, key, note, decision, ref, preview = data[:8]
        if phase == 0 and ready:
            evaluate("window.alert=(s)=>window.problem=s;window.addEventListener('unhandledrejection',e=>window.problem=String(e.reason));window.addEventListener('error',e=>window.problem=e.message);document.querySelector('#demo').click()", None)
            phase = 1
        elif phase == 1 and compared:
            evaluate("""(()=>{
              if(document.querySelector('#tab-review').getAttribute('aria-selected')!=='true')throw Error("Review tab not selected");
              const set=(id,value,event='input')=>{const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event(event))};
              document.getElementById('tab-markup').click();
              document.getElementById('inkCount').click();
              const sheet=document.querySelector('.inkSurface'), pos=sheet.getBoundingClientRect();
              sheet.dispatchEvent(new PointerEvent('pointerdown',{isPrimary:true,button:0,clientX:pos.left+50,clientY:pos.top+50}));
              if(document.getElementById('markTotal').textContent!=='1 · 1 counted')throw Error('Count tool failed');
              set('reviewType','Removed','change');
              set('note','SYNTHETIC secret note 742');set('issueRef','private-12');
              set('decision','Confirmed','change');set('projectName','Demo 743');
              document.getElementById('tab-estimate').click();
              set('impact','Priced','change');set('estimateLine','Line 623');
              document.getElementById('tab-compare').click();
              document.getElementById('sensitivity').value='9';
              document.getElementById('tab-project').click();
              document.getElementById('saveSnapshot').click();
            })()""", None)
            phase = 2
        elif phase == 2 and key and status:
            assert status.startswith("Saved")
            assert b'Demo 743' not in app.vault.path.read_bytes()
            app.lock()
            assert app.web is None
            login()
            phase = 3
        elif phase == 3 and ready and key:
            evaluate("document.querySelector('#openSnapshot').click()", None)
            phase = 4
        elif phase == 4 and status:
            assert status.startswith("Opened") and compared
            assert (note,decision,ref) == ('SYNTHETIC secret note 742','Confirmed','private-12')
            assert data[-3]=='Line 623'
            assert data[-4]=='Removed'
            evaluate("""document.getElementById('tab-markup').click();
                     if(document.getElementById('markTotal').textContent!=='1 · 1 counted')throw Error('Missing count on reload');
                     if(document.getElementById('sensitivity').value!=='6')throw Error('Comparison settings changed');
                     document.getElementById('tab-export').click();document.querySelector('#showCounts').click()""", None)
            phase = 5
        elif phase == 5 and preview:
            counts=json.loads(preview)
            assert counts["confirmed"]==1 and counts["confirmedPricingGaps"]==0 and counts["totalFlags"]==3
            assert all(type(n)==int for n in counts.values()) and "secret" not in preview
            evaluate("document.querySelector('#downloadCounts').click()", None)
            phase = 6
        elif phase == 6 and exported.is_file() and exported.stat().st_size:
            assert exported.read_text() == preview
            finished = True
            Gtk.main_quit()
            return
        GLib.timeout_add(200, tick)
    except Exception:
        Gtk.main_quit()
        raise


login()
GLib.timeout_add(300, tick)
GLib.timeout_add_seconds(40, Gtk.main_quit)
Gtk.main()
app.vault.lock()
temp.cleanup()
if not finished:
    raise SystemExit(f"Desktop smoke test failed at step {phase}")
print("Verified native save, lock, unlock, reopen, notes and count redaction.")
