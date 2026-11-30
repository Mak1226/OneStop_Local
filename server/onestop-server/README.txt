OneStop Local server (Tailscale)  -  for app version 1.9
=======================================================
Starts with no businesses, customers or transactions. Everything is created live in the apps.

1. Laptop: Tailscale on.  Start the server:
     cd onestop-server
     python3 onestop_server.py
   Fresh start for a demo (clears all data):
     python3 onestop_server.py --reset
2. Admin website on the laptop: http://localhost:8787
3. Phone: Tailscale on. The apps connect to 100.84.148.45:8787 by themselves (built in).
   If they can't, they show "Can't connect to OneStop" with a Reconnect button.
   Another address: long-press the app icon > Server address.

Activity log (in this terminal)
  CONNECTED     CUS-1001 (Aditi Verma) · Customer app, device 7KQ2 · 100.x.y.z
  SIGNED IN     BIZ-1001 (Rawat Kirana) · Business app, device 8OM7
  SAVED #8      CUS-1001 (Aditi Verma) · Customer app ...
                  • CUS-1001 (Aditi Verma) placed order OD-5001 at BIZ-1001 (Rawat Kirana) (₹50)
  DISCONNECTED  CUS-1001 (Aditi Verma) · no contact for 15 s (closed, asleep or off the network)
  RETRY         two apps saved at the same moment; the app re-reads and saves again (nothing is lost)

IDs: customers get CUS-1001, CUS-1002 ...; businesses get BIZ-1001, BIZ-1002 ...
Data from an older version keeps its old IDs. Either start fresh with --reset, or convert them once:
     python3 onestop_server.py --renumber
(a backup is kept as onestop-data.txt.before-renumber; people sign in again once with their mobile number)

Stop with Ctrl+C; data is saved in onestop-data.txt.
