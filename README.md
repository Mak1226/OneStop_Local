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
```

---

## Status and limitations

- Prototype for a course project: payments are simulated, and there's no OTP check on sign-in.
- The server has no password yet, so keep it on a private network (Tailscale) rather than the open internet.
- Bundled libraries keep their own licences (React, Babel, Phosphor Icons, Inter); see `vendor/licenses/` inside each app bundle.

*Group 3 · The Entrepreneurial Manager · IIM Ranchi*
