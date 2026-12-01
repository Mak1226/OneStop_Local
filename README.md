# OneStop Local

**Find, book and pay trusted local businesses — electricians, phone repair, kirana stores and more — from one app.**

OneStop Local is a hyperlocal services marketplace prototype built for *The Entrepreneurial Manager* course at IIM Ranchi (Group 3). It connects three sides:

| | Who uses it | What they do |
|---|---|---|
| **Customer app** (Android) | Students and residents | Browse verified businesses, book services, order products, pay, review, raise complaints |
| **Business app** (Android) | Local shops and service providers | Register, list services and products, accept bookings and orders, track earnings, reply to reviews |
| **Admin website** | The OneStop team | Approve and verify businesses, moderate reviews, resolve complaints, set the commission, watch GMV and revenue |

All three share one live copy of the data through a small Python server, so a booking made on a phone shows up in the business app and the admin website within about a second.

<p>
  <img src="docs/screenshots/customer-cart-saved-address.png" width="230" alt="Customer cart with saved address">
  <img src="docs/screenshots/business-side-menu.png" width="230" alt="Business app side menu">
  <img src="docs/screenshots/business-register.png" width="230" alt="Business registration">
</p>

---

## Download

Ready-to-install Android apps (version 1.9) are in [`releases/`](releases/):

- [`OneStop-Local-Customer.apk`](releases/OneStop-Local-Customer.apk)
- [`OneStop-Local-Business.apk`](releases/OneStop-Local-Business.apk)

Android 7.0 or newer. On the phone, allow "Install unknown apps" for your browser or file manager when asked.

---

## Run it

### 1. Start the server (on a laptop)

Needs only Python 3.8+ — no packages to install.

```bash
cd server/onestop-server
python3 onestop_server.py            # port 8787
python3 onestop_server.py --reset    # start fresh with no data
```

- **Admin website:** open `http://localhost:8787` on the laptop.
- The terminal shows a live activity log, for example:

```
CONNECTED     CUS-1001 (Aditi Verma) · Customer app, device XVLX
SAVED #8      CUS-1001 (Aditi Verma) · Customer app
                • CUS-1001 (Aditi Verma) placed order OD-5001 at BIZ-1001 (Rawat Kirana) (₹50)
SAVED #11     BIZ-1001 (Rawat Kirana) · Business app
                • BIZ-1001 (Rawat Kirana) accepted OD-5001
DISCONNECTED  CUS-1001 (Aditi Verma) · no contact for 15 s
```

### 2. Connect the phones

The apps connect to the server address built into them (`100.84.148.45:8787`, the team laptop on [Tailscale](https://tailscale.com)). To use your own server:

1. Put the phone and the laptop on the same Tailscale network (or the same Wi-Fi).
2. **Long-press the app icon → Server address**, and enter the address the server prints at start-up (for example `100.x.y.z:8787`).

If the server can't be reached, the apps show a **Can't connect** screen with a **Reconnect** button. Data saved on the server is kept when the server or the apps are closed.

### 3. Hosting online (Railway or any host)

The server folder includes a `Dockerfile`. Set these environment variables on the host:

| Variable | What it does |
|---|---|
| `PORT` | Port to listen on (hosts set this themselves) |
| `ONESTOP_DATA` | Where to keep the data file, e.g. `/data/onestop-data.txt` on a mounted volume |
| `ONESTOP_ADMIN_PASSCODE` | Passcode the browser asks for before showing the Admin website (10+ characters, any user name) |
| `ONESTOP_APP_KEY` | Key the apps must send with every request (24+ letters/digits). Build the APKs with the same value: `ONESTOP_APP_KEY=... ONESTOP_SERVER=https://your-link python3 android/build_apk.py ...` |
| `ONESTOP_BEHIND_PROXY` | `1` = believe the visitor address in `X-Real-IP`, which Railway's proxy sets and overwrites. Already set in the `Dockerfile`. Leave it off when the server faces the internet directly, because anyone can fake that header. |

With neither secret set the server behaves as before, for a laptop on Tailscale. Ten wrong passcodes or keys from one address lock it out for 15 minutes. Once a day, before the first save, the server keeps a copy of the data file next to it (`onestop-data.txt.backup-YYYY-MM-DD`, last 7 days). With security on, an empty save is refused, so one request can't wipe the data. Security tests: `python3 tests/security_test.py`.

---

## Features

**Customer app**
- Sign up / sign in with name and mobile number (one number per account); each account gets an ID like `CUS-1001`
- Browse by category and locality, search, favourites, Trust Passport for every business
- Book a service slot (at the shop or a home visit) or order products for pickup or delivery
- Saved addresses picked at checkout, Swiggy/Zomato style; new addresses can be saved to the profile
- Simulated UPI / cash payment, live order and booking status, reviews, complaints

**Business app**
- Register a business (goes to the admin for approval); IDs like `BIZ-1001`
- Side menu: Dashboard, Bookings, Orders, Services/Products, Customers, Analytics, Reviews, Settings
- Accept or decline requests, move jobs through their stages, manage stock and delivery
- Free, Pro and Premium plans, promoted listings, replies to reviews

**Admin website**
- Approve, reject, verify, suspend and reactivate businesses
- Moderate reviews, resolve complaints with refunds or warnings
- **Dynamic commission:** a new rate applies to bookings and orders placed after the change; earlier ones keep their rate
- Revenue page with GMV, commission and payment records; manage categories and localities

Required fields are marked with a red **\***.

---

## Business model

- **Free at launch** to bring local businesses on board
- Then a **3–5% commission** on completed bookings and orders, set centrally by the admin
- **Subscriptions** (Pro, Premium) and **promoted listings** for businesses that want more visibility
- Expansion plan: IIM Ranchi campus first, then nearby localities such as Argora Chowk

Payments are **simulated**. Collecting real money needs an RBI-authorised payment gateway (with business KYC and an agreement); the payment step is built so it can be swapped for a gateway API later without changing the rest of the app.

---

## How it works

```mermaid
flowchart LR
  C[Customer app<br/>Android] -- HTTP --> S
  B[Business app<br/>Android] -- HTTP --> S
  A[Admin website<br/>browser] -- HTTP --> S
  S[(onestop_server.py<br/>Python · one JSON data file)]
```

- **Screens:** HTML + React (prototype designed in Claude Design), bundled into each app so they work without internet access to CDNs.
- **Android shell:** Java — a full-screen WebView, the connection screen, the Back button, and a bridge (`NativeBridge`) that reads and saves the shared data on the server.
- **Server:** Python standard library only (`ThreadingHTTPServer`). Every save says which version it was based on; if another app saved in between, the save is refused and redone, so no update is ever lost.
- **IDs and log:** every request says which app, device and account it comes from, so the server log can say who did what.

### Tech stack

| Area | Tools |
|---|---|
| Android apps | Java, Android WebView, aapt2, D8, apksigner (no Gradle needed) |
| Screens | HTML, CSS, JavaScript, React 18 |
| Server | Python 3 (standard library) |
| Networking | Tailscale (private network between phones and laptop) |
| Testing | Playwright (browser tests), Java unit tests |
| Tools | Android Studio, VS Code, Claude (AI) |

---

## Repository layout

| Path | What it is |
|---|---|
| `releases/` | Signed APKs, ready to install |
| `server/onestop-server/` | The server and the built Admin website — copy this folder to any computer and run it |
| `design/` | Source of the three apps' screens and their data layer |
| `build/` | Scripts that turn `design/` into offline app bundles, plus the phone-side helpers (`osl-native.js`, `osl-gate.js`) and icons |
| `android/` | Java source of the Android shell and the APK build script |
| `scripts/fetch_vendor.sh` | Downloads React, Babel, icons and the Inter font |
| `tests/` | End-to-end tests (sign-in, multiple phones, v1.9 features, business rules) and Java tests |
| `docs/screenshots/` | Screenshots |

---

## Build from source

```bash
# 1. libraries the apps bundle (needs npm)
bash scripts/fetch_vendor.sh

# 2. app bundles -> web/customer, web/business, web/admin
python3 build/make_web.py design vendor-src web

# 3. admin website for the server -> admin-build/site
python3 build/make_admin_site.py web/admin admin-build

# 4. APKs (needs JDK 17+, Python 3 with Pillow, and an Android toolchain folder containing
#    aapt2, android-34.jar, a D8 jar and apksigner.jar — paths are set at the top of build_apk.py)
keytool -genkeypair -keystore my-key.jks -alias onestop -keyalg RSA -validity 10000
python3 android/build_apk.py <tools folder> web build/icons apk my-key.jks <keystore password>
```

The APKs in `releases/` are signed with the team's key, which is not in this repository. Apps you build with your own key won't install over them: uninstall the old apps first.

### Tests

```bash
python3 -m http.server 8901 -d web &                                  # serve the app bundles
node tests/v19_e2e.js 8912 8901 server/onestop-server                 # side menu, addresses, IDs, server log
node tests/gate_e2e.js 8911 8901 server/onestop-server out.json       # connection screen, sign in / sign up
node tests/devices_e2e.js 8913 8901 server/onestop-server out.json    # several phones at once
node tests/rules_test.js 8901                                         # unique numbers, commission rules
python3 tests/security_test.py --slow                                 # passcode, app key, lockout, attacks (no setup needed)
```

---

## Project status

### Done

- **Apps (v1.9):** Customer and Business Android apps and the Admin website, all sharing live data through one Python server. Signed APKs are in `releases/`.
- **Ready to host online:** the server reads its port from `PORT` and its data file location from `ONESTOP_DATA`, and `server/onestop-server/Dockerfile` runs it on Railway or any other Docker host.
- **Security (server v1.10):**
  - The Admin website asks for a passcode (`ONESTOP_ADMIN_PASSCODE`).
  - The apps must send a secret app key (`ONESTOP_APP_KEY`) to read or save data.
  - Ten wrong passcodes or keys from one address lock it out for 15 minutes, and each wrong passcode is slowed to 1 second.
  - Requests forged from other websites are blocked.
  - Broken or oversized uploads and hanging connections are rejected.
  - Security headers are sent, folder listings are off, and server files can't be reached through path tricks.
  - The server refuses to start with a short passcode or key.
  - The lockout uses the address Railway's proxy reports (`X-Real-IP`) only when `ONESTOP_BEHIND_PROXY=1`. Elsewhere it uses the real connection address, so a faked header can neither dodge the lockout nor lock out someone else.
  - With security on, an empty save is refused, and a daily backup of the data file is kept (last 7 days).
- **App changes for the key:** `NativeBridge.java` sends the app key. `android/build_apk.py` builds it in from `ONESTOP_APP_KEY` (or `keys/app-key.txt`, which is never committed) and can build in a new server address from `ONESTOP_SERVER`. The app version is now 1.10.
- **Tests:** `tests/security_test.py` passes 64/64 (attack and setup scenarios). The Java server-mode tests pass 17/17 with security on and off. The Admin website was tested in a real browser (Chromium) with the passcode: it is refused without it and loads, reads and saves with it. The app tests (sign-in, several phones, v1.9 features, business rules) still pass.

### To do

1. **Deploy on Railway:**
   - Sign up with GitHub and create a project from this repo, with Root Directory `server/onestop-server`.
   - Add a volume mounted at `/data`.
   - Set `ONESTOP_DATA=/data/onestop-data.txt`, `ONESTOP_ADMIN_PASSCODE` and `ONESTOP_APP_KEY`.
   - Generate a public domain.
2. **Pick the secrets:** a passcode of 10+ characters, and an app key of 24+ random letters and digits that is different from the passcode. Keep both out of the repo.
3. **Rebuild both APKs (v1.10) on the laptop** with the team signing key: `ONESTOP_APP_KEY=... ONESTOP_SERVER=https://<your-link> python3 android/build_apk.py ...`. Then replace the files in `releases/`. The v1.9 APKs have no key and won't connect to a server that requires one.
4. **Hand over:** install the new APKs on the professor's phone and check sign-in, booking and the Admin website end to end.
5. **Check on the live server:**
   - Type a wrong passcode once on the Admin website and check that the server log's `WRONG PASSCODE` line shows your own public address. If it shows a Railway or CDN address instead, the lockout would treat everyone as one address.
6. **After Railway's 30-day trial,** switch to the Free plan and redeploy, or move to Hobby ($5 a month) so the server never sleeps. On Free it sleeps after 5 to 10 minutes idle, so the first tap may need **Reconnect**.

### Known limitations

- Prototype for a course project: payments are simulated, and there's no OTP check on sign-in.
- The app key is inside the APKs, so someone who unpacks an APK could find it.
- The apps save the whole data file, so anyone with the app (and key) can change any record. Fixing this needs per-user rules on the server.
- Bundled libraries keep their own licences (React, Babel, Phosphor Icons, Inter); see `vendor/licenses/` inside each app bundle.

*Group 3 · The Entrepreneurial Manager · IIM Ranchi*
