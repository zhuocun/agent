import gi,sys
gi.require_version('Gtk','4.0');gi.require_version('WebKit','6.0')
from gi.repository import Gtk,WebKit,GLib,Gdk
url,out,w,h=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);js=sys.argv[5] if len(sys.argv)>5 else ''
print('WebKit',WebKit.get_major_version(),WebKit.get_minor_version())
def act(app):
    win=Gtk.ApplicationWindow(application=app);win.set_decorated(False);v=WebKit.WebView();s=v.get_settings();s.set_property('hardware-acceleration-policy',WebKit.HardwareAccelerationPolicy.ALWAYS)
    v.set_size_request(w,h);win.set_child(v);win.present();v.load_uri(url)
    def snap():
        v.get_snapshot(WebKit.SnapshotRegion.VISIBLE,WebKit.SnapshotOptions.NONE,None,lambda o,r:(v.get_snapshot_finish(r).save_to_png(out),GLib.timeout_add(1500,app.quit)))
        return False
    if js: GLib.timeout_add(1500,lambda:(v.evaluate_javascript(js,-1,None,None,None,None),False)[1])
    GLib.timeout_add(3500,snap)
a=Gtk.Application();a.connect('activate',act);a.run([])
