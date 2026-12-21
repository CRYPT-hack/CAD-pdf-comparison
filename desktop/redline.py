"""Readline Review for Linux. Only the bundled offline app can access the library."""
import json
from pathlib import Path
import sqlite3

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("GdkPixbuf", "2.0")
gi.require_version("WebKit2", "4.1")
gi.require_version("JavaScriptCore", "4.1")
from gi.repository import Gtk, GLib, WebKit2, GdkPixbuf, JavaScriptCore as JS

from vault import Vault, VaultError, LIMIT

ASSET = Path(__file__).resolve().parents[1] / "Redline-Review.html"


class Desktop:
    def __init__(self, folder=None, html=ASSET):
        self.vault = Vault(folder or Path(GLib.get_user_data_dir()) / "redline-review")
        self.uri = html.resolve(strict=True).as_uri()
        self.web = None
        self.temporary = False
        self.window = Gtk.Window(title="Readline Review")
        self.icon = GdkPixbuf.Pixbuf.new_from_file_at_scale(
            str(Path(__file__).with_name("icon.svg")), 60, 60, True)
        self.window.set_icon(self.icon)
        self.window.set_default_size(1180, 730)
        self.window.connect("delete-event", self.closing)
        self.window.connect("destroy", lambda *_: Gtk.main_quit())
        self.header = Gtk.HeaderBar(title="Readline Review", show_close_button=True)
        self.lock_button = Gtk.Button(label="Lock library")
        self.lock_button.connect("clicked", self.lock)
        self.header.pack_end(self.lock_button)
        self.window.set_titlebar(self.header)
        self.window.show_all()
        self.lock()

    def confirm(self, title, body, action):
        dialog = Gtk.MessageDialog(transient_for=self.window, modal=True,
                                   message_type=Gtk.MessageType.WARNING, text=title)
        dialog.format_secondary_text(body)
        dialog.add_button("Cancel", Gtk.ResponseType.CANCEL)
        dialog.add_button(action, Gtk.ResponseType.OK)
        dialog.set_default_response(Gtk.ResponseType.CANCEL)
        result = dialog.run()
        dialog.destroy()
        return result == Gtk.ResponseType.OK

    def closing(self, *_):
        if self.web and not self.confirm("Close Readline Review?",
                "Unsaved changes and any separate drawing register will be lost.", "Close"):
            return True
        self.vault.lock()
        return False

    def lock(self, button=None):
        if button and self.temporary:
            if not self.confirm("Leave temporary workspace?",
                    "Export notes first if you need them. Unsaved work will be lost.", "Leave"):
                return
        elif button and not self.confirm("Lock this library?",
                "Save a snapshot first if you need the current work. Unsaved edits and the separate drawing register will be lost.", "Lock"):
            return
        self.vault.lock()
        child = self.window.get_child()
        self.web = None
        if child:
            child.destroy()
        self.temporary = False
        self.header.set_subtitle("Local project library   /   Locked")
        self.lock_button.hide()
        self.creating = not self.vault.path.exists()
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=16,
                      halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER)
        self.window.add(box)
        badge = Gtk.Image.new_from_pixbuf(self.icon)
        badge.set_halign(Gtk.Align.START)
        box.add(badge)
        title = "Create your project library" if self.creating else "Unlock your project library"
        heading = Gtk.Label(xalign=0)
        heading.set_markup('<span size="xx-large" weight="bold">' + title + '</span>')
        box.add(heading)
        box.add(Gtk.Label(label="Drawings and review notes stay in encrypted snapshots on this computer.\n"
                         "Use a unique passphrase. There is no password recovery.", xalign=0))
        self.password = Gtk.Entry(visibility=False, max_length=1024, activates_default=True,
                                  placeholder_text="Enter passphrase")
        box.add(Gtk.Label(label="Passphrase   ·   12 characters minimum", xalign=0))
        box.add(self.password)
        self.repeat = None
        if self.creating:
            self.repeat = Gtk.Entry(visibility=False, max_length=1024, activates_default=True,
                                    placeholder_text="Repeat passphrase")
            box.add(self.repeat)
        self.submit = Gtk.Button(label="Create local library" if self.creating else "Unlock")
        self.submit.get_style_context().add_class("suggested-action")
        self.submit.set_can_default(True)
        self.submit.connect("clicked", self.unlock)
        box.add(self.submit)
        self.try_workspace = Gtk.Button(label="Open temporary workspace")
        self.try_workspace.set_tooltip_text("Compare files without opening the library. No snapshots.")
        self.try_workspace.connect("clicked", self.start_temporary)
        box.add(self.try_workspace)
        box.add(Gtk.Label(label=str(self.vault.path), selectable=True, xalign=0))
        box.add(Gtk.Label(label="Pilot build   ·   Use sample files until your organisation approves it.\n"
                                "Originals, downloads and printouts are outside the library.", xalign=0))
        self.error = Gtk.Label(label="", xalign=0)
        box.add(self.error)
        box.show_all()
        self.submit.grab_default()
        self.password.grab_focus()

    def unlock(self, *_):
        password = self.password.get_text()
        try:
            if self.creating:
                if self.repeat.get_text() != password:
                    raise VaultError("The two passphrases do not match.")
                self.vault.create(password)
            else:
                self.vault.unlock(password)
        except VaultError as error:
            self.error.set_text(str(error))
            return
        except (OSError, sqlite3.Error, ValueError, TypeError):
            self.error.set_text("Cannot read or create the library. Check its location and permissions.")
            return
        finally:
            self.password.set_text("")
            if self.repeat:
                self.repeat.set_text("")
        self.open_workspace()

    def start_temporary(self, *_):
        self.password.set_text("")
        if self.repeat:
            self.repeat.set_text("")
        self.vault.lock()
        self.open_workspace(temporary=True)

    def open_workspace(self, temporary=False):
        self.temporary = temporary
        self.window.get_child().destroy()
        self.header.set_subtitle("Temporary workspace   /   No snapshots" if temporary else
                                 "Local project library   /   Unlocked")
        self.lock_button.set_label("Project library" if temporary else "Lock library")
        self.lock_button.show()
        context = WebKit2.WebContext.new_ephemeral()
        context.set_sandbox_enabled(True)
        context.connect("download-started", self.download)
        self.web = WebKit2.WebView(web_context=context)
        settings = self.web.get_settings()
        settings.set_enable_developer_extras(False)
        settings.set_enable_page_cache(False)
        settings.set_allow_file_access_from_file_urls(False)
        settings.set_allow_universal_access_from_file_urls(False)
        self.web.connect("decide-policy", self.policy)
        self.web.connect("permission-request", self.deny)
        self.web.connect("context-menu", lambda *_: True)
        if not temporary:
            manager = self.web.get_user_content_manager()
            manager.connect("script-message-with-reply-received::redline", self.request)
            if not manager.register_script_message_handler_with_reply("redline", None):
                self.lock()
                self.error.set_text("Library bridge unavailable. Check WebKitGTK.")
                return
        self.window.add(self.web)
        self.web.show()
        self.web.load_uri(self.uri)

    def deny(self, web, request):
        request.deny()
        return True

    def policy(self, web, decision, kind):
        if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            decision.ignore()
            return True
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
            action = decision.get_navigation_action()
            uri = action.get_request().get_uri()
            if uri.startswith("blob:"):
                decision.download()
                return True
            if uri.partition("#")[0] != self.uri:
                decision.ignore()
                return True
        return False

    def download(self, context, download):
        if not self.web or self.web.get_context() != context or not download.get_request().get_uri().startswith("blob:"):
            download.cancel()
            return
        download.connect("decide-destination", self.destination)

    def destination(self, download, suggested):
        dialog = Gtk.FileChooserDialog(title="Export outside the encrypted library",
                    transient_for=self.window, action=Gtk.FileChooserAction.SAVE)
        dialog.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Export unencrypted", Gtk.ResponseType.OK)
        dialog.set_do_overwrite_confirmation(True)
        dialog.set_current_name(Path(suggested or "export").name)
        if dialog.run() == Gtk.ResponseType.OK and dialog.get_filename():
            path = Path(dialog.get_filename()).resolve()
            if self.vault.folder.resolve() in path.parents:
                download.cancel()
                self.confirm("Export cancelled", "Choose a folder outside the library.", "OK")
            else:
                download.set_allow_overwrite(True)
                download.set_destination(path.as_uri())
        else:
            download.cancel()
        dialog.destroy()
        return True

    def dispatch(self, req):
        op = req["op"]
        if op == "list":
            return self.vault.entries()
        if op == "save":
            return self.vault.save(req["title"], req["project"])
        if op == "load":
            return self.vault.load(req["key"])
        if op == "delete":
            if not self.confirm("Delete this saved snapshot?",
                    "This cannot be undone. Other snapshots and the original files will remain.", "Delete"):
                return False
            self.vault.delete(req["key"])
            return True
        raise VaultError("Unknown library operation.")

    def request(self, manager, value, reply):
        try:
            if (self.temporary or not self.web or self.web.get_user_content_manager() != manager
                    or (self.web.get_uri() or "").partition("#")[0] != self.uri or not value.is_string()):
                raise VaultError("Library unavailable.")
            data = value.to_string()
            if len(data) > LIMIT + 4096:
                raise VaultError("Project too large.")
            result = {"value": self.dispatch(json.loads(data))}
        except VaultError as error:
            result = {"error": str(error)}
        except (OSError, TypeError, KeyError, ValueError, sqlite3.Error, RecursionError):
            result = {"error": "Cannot complete this library operation. Check the database and free space."}
        reply.return_value(JS.Value.new_string(value.get_context(), json.dumps(result, ensure_ascii=False)))
        return True


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Review drawings offline")
    parser.add_argument("--temporary", action="store_true",
                        help="Open the drawing workspace with the library locked")
    args = parser.parse_args()
    GLib.set_application_name("Readline Review")
    app = Desktop()
    if args.temporary:
        app.start_temporary()
    Gtk.main()
