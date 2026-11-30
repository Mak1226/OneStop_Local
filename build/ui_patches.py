"""v1.9 UI changes, applied to the design pages at build time.

business: the top pill navigation becomes a slide-in side menu (hamburger) on phones.
customer: no "added to cart" pop-up; toasts sit at the top; Swiggy/Zomato-style saved-address
          picker for delivery and home visits (new addresses can be saved to the profile).
both:     customer / business ID shown in the profile / side menu.
"""


def rep(html, a, b, name):
    assert html.count(a) == 1, (name, a[:80], html.count(a))
    return html.replace(a, b)


# ---------------------------------------------------------------- business
NARROW_PILLS_START = '          <sc-if value="{{ narrow }}">\n            <div style="display:flex;gap:4px;overflow-x:auto;padding:0 8px 8px">'

MENU_BTN = ('<sc-if value="{{ narrow }}"><button data-qa="nav-menu" aria-label="Menu" onClick="{{ openMenu }}" '
            'style="flex:none;width:40px;height:40px;border-radius:10px;border:1px solid var(--color-divider);background:var(--color-surface);'
            'color:var(--color-text);display:flex;align-items:center;justify-content:center;font-size:20px"><i class="ph ph-list"></i></button></sc-if>\n            ')

DRAWER = '''
      <sc-if value="{{ narrow }}">
        <div data-qa="menu-overlay" onClick="{{ closeMenu }}" style="position:fixed;inset:0;z-index:80;background:rgba(8,9,16,{{ menuDim }});visibility:{{ menuVis }};transition:background .2s ease, visibility .2s">
          <aside data-qa="side-menu" onClick="{{ stopMenu }}" style="position:absolute;left:0;top:0;bottom:0;width:min(290px,84vw);background:var(--color-surface);color:var(--color-text);display:flex;flex-direction:column;gap:4px;padding:calc(16px + env(safe-area-inset-top)) 12px 16px;overflow:auto;transform:translateX({{ menuX }});transition:transform .22s ease;box-shadow:12px 0 40px rgba(0,0,0,.45)">
            <div style="display:flex;align-items:center;gap:10px;padding:0 6px 14px"><span style="width:32px;height:32px;border-radius:9px;box-shadow:inset 0 0 0 1px var(--color-accent), 0 0 18px -4px var(--color-accent);color:var(--color-accent-300);display:flex;align-items:center;justify-content:center;font-size:18px"><i class="ph-fill ph-storefront"></i></span><span style="flex:1;display:flex;flex-direction:column;line-height:1.15"><span style="font-size:15px;font-weight:500">OneStop Local</span><span style="font-size:11px;color:var(--color-neutral-400)">for Business</span></span><button aria-label="Close menu" onClick="{{ closeMenu }}" style="width:36px;height:36px;border-radius:10px;border:none;background:var(--color-neutral-900);color:var(--color-text);display:flex;align-items:center;justify-content:center;font-size:18px"><i class="ph ph-x"></i></button></div>
            <div style="display:flex;gap:10px;align-items:center;background:var(--color-accent-900);border-radius:12px;padding:10px;margin-bottom:8px">
              <span style="width:38px;height:38px;flex:none;border-radius:10px;background:{{ me.tone }};color:var(--color-text);display:flex;align-items:center;justify-content:center;font-weight:500;font-size:13px;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.25);background-image:{{ me.logoUrl }};background-size:cover">{{ me.ini }}</span>
              <span style="min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:13.5px;font-weight:500;line-height:1.25">{{ me.name }}</span><span style="font-size:11.5px;color:var(--color-accent-300);font-weight:500">{{ me.statusShort }}</span><span data-qa="biz-id" style="font-size:11px;color:var(--color-neutral-400)">ID {{ bizIdText }}</span></span>
            </div>
            <sc-for list="{{ nav }}" as="n">
              <button data-qa="nav-{{ n.id }}" onClick="{{ n.go }}" style="display:flex;align-items:center;gap:12px;background:{{ n.sideBg }};color:var(--color-text);border:none;border-radius:10px;min-height:48px;padding:0 12px;font-size:15px;font-weight:500;text-align:left"><i class="{{ n.icon }}" style="font-size:20px"></i><span style="flex:1">{{ n.label }}</span><sc-if value="{{ n.hasBadge }}"><span style="min-width:20px;height:20px;border-radius:10px;background:var(--color-accent-800);color:var(--color-accent-100);font-size:11.5px;font-weight:500;display:flex;align-items:center;justify-content:center;padding:0 6px">{{ n.badge }}</span></sc-if></button>
            </sc-for>
            <div style="flex:1"></div>
            <span style="font-size:11.5px;line-height:1.45;color:var(--color-neutral-400);padding:8px 6px">Payments are simulated.</span>
          </aside>
        </div>
      </sc-if>'''


def business(html):
    n = 'business'
    # drop the pill row under the header
    i = html.index(NARROW_PILLS_START)
    j = html.index('</sc-if>', html.index('</sc-for>', i)) + len('</sc-if>')
    assert html.count(NARROW_PILLS_START) == 1
    html = html[:i].rstrip(' ') + html[j:].lstrip('\n')
    # hamburger first in the header
    html = rep(html, '<sc-if value="{{ canBack }}"><button data-qa="back"', MENU_BTN + '<sc-if value="{{ canBack }}"><button data-qa="back"', n)
    # the side menu itself
    html = rep(html, '  <sc-if value="{{ signedIn }}">\n    <div style="min-height:100vh;display:flex">',
               '  <sc-if value="{{ signedIn }}">\n    <div style="min-height:100vh;display:flex">' + DRAWER, n)
    # business ID in the wide sidebar too
    html = rep(html, '<span style="font-size:11.5px;color:var(--color-accent-300);font-weight:500">{{ me.statusShort }}</span></span>\n          </div>',
               '<span style="font-size:11.5px;color:var(--color-accent-300);font-weight:500">{{ me.statusShort }}</span><span style="font-size:11px;color:var(--color-neutral-400)">ID {{ bizIdText }}</span></span>\n          </div>', n)
    # state + logic
    html = rep(html, "go = (screen, tab, backHist) => { const cur = this.state, h = cur.hist || []; this.setState(Object.assign({ hist:",
               "go = (screen, tab, backHist) => { const cur = this.state, h = cur.hist || []; this.setState(Object.assign({ menuOpen: false, hist:", n)
    html = rep(html, "    v.me = { name: b.name,",
               "    v.bizIdText = b.id; v.menuVis = s.menuOpen ? 'visible' : 'hidden'; v.menuDim = s.menuOpen ? '0.6' : '0'; v.menuX = s.menuOpen ? '0' : '-105%';\n"
               "    v.openMenu = () => this.setState({ menuOpen: true }); v.closeMenu = () => this.setState({ menuOpen: false }); v.stopMenu = e => e.stopPropagation();\n"
               "    v.nav.forEach(n => { n.sideBg = scr === n.id ? 'var(--color-accent-900)' : 'transparent'; });\n"
               "    v.me = { name: b.name,", n)
    html = rep(html, "v.showLogo = !wide && !v.canBack;", "v.showLogo = false;", n)
    return html


# ---------------------------------------------------------------- customer
CHIP_ROW_BK = '<sc-if value="{{ hasSavedAddr }}"><div style="display:flex;gap:6px;flex-wrap:wrap"><sc-for list="{{ savedAddr }}" as="a">'
CHIP_ROW_CO = '<sc-if value="{{ hasSavedAddr }}"><div style="display:flex;gap:6px;flex-wrap:wrap"><sc-for list="{{ savedAddrCo }}" as="a">'


def picker(P, textarea):
    """Saved addresses as cards (Swiggy/Zomato style) + 'Add a new address'."""
    return ('''<sc-if value="{{ P.hasList }}"><div style="display:flex;flex-direction:column;gap:8px">
              <sc-for list="{{ P.list }}" as="a"><button data-qa="{{ a.qa }}" onClick="{{ a.pick }}" style="text-align:left;display:flex;gap:12px;align-items:flex-start;border:1.5px solid {{ a.bd }};background:{{ a.bg }};color:var(--color-text);border-radius:12px;padding:11px 12px"><i class="{{ a.icon }}" style="font-size:20px;color:var(--color-accent-300);margin-top:1px"></i><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:14px;font-weight:600">{{ a.label }}</span><span style="font-size:13px;color:var(--color-neutral-300);line-height:1.4;overflow-wrap:anywhere">{{ a.text }}</span></span><i class="{{ a.radio }}" style="font-size:20px;color:{{ a.rc }};margin-top:1px"></i></button></sc-for>
              <button data-qa="P-addr-new" onClick="{{ P.pickNew }}" style="text-align:left;display:flex;gap:12px;align-items:center;border:1.5px dashed {{ P.newBd }};background:{{ P.newBg }};color:var(--color-accent-200);border-radius:12px;padding:11px 12px;font-size:14px;font-weight:500"><i class="ph ph-plus-circle" style="font-size:20px"></i>Add a new address</button>
            </div></sc-if>
            <sc-if value="{{ P.showNew }}"><div style="display:flex;flex-direction:column;gap:8px">
              ''' + textarea + '''
              <div style="display:flex;gap:6px;flex-wrap:wrap"><sc-for list="{{ P.labels }}" as="l"><button onClick="{{ l.pick }}" style="border:1px solid {{ l.bd }};background:{{ l.bg }};color:var(--color-text);border-radius:999px;padding:0 12px;min-height:32px;font-size:12.5px;font-weight:500">{{ l.label }}</button></sc-for></div>
              <button data-qa="P-addr-save" role="checkbox" aria-checked="{{ P.save }}" onClick="{{ P.toggleSave }}" style="align-self:flex-start;display:flex;align-items:center;gap:8px;background:none;border:none;color:var(--color-neutral-200);padding:4px 0;font-size:13.5px"><i class="{{ P.saveIcon }}" style="font-size:19px;color:var(--color-accent-300)"></i>Save this address to my profile</button>
            </div></sc-if>''').replace('P.', P + '.').replace('P-', P + '-')


ADDR_METHOD = r'''
  addrPick(K, me) {
    const s = this.state[K] || {}, list = me ? me.addresses : [], pickedNew = !!s.newAddr || !list.length;
    const set = o => this.setState({ [K]: Object.assign({}, this.state[K], o), err: '' });
    const icon = l => { l = String(l || '').toLowerCase(); return /home|house|flat/.test(l) ? 'ph ph-house' : /hostel|room|pg/.test(l) ? 'ph ph-bed' : /work|office|college|campus/.test(l) ? 'ph ph-briefcase' : 'ph ph-map-pin'; };
    const lab = s.newLabel || (list.length ? 'Other' : 'Home'), save = s.saveAddr !== false;
    return {
      hasList: list.length > 0, showNew: pickedNew,
      list: list.map((a, i) => { const on = !pickedNew && s.address === a.text; return { qa: K + '-addr-' + i, label: a.label, text: a.text, icon: icon(a.label), radio: on ? 'ph-fill ph-check-circle' : 'ph ph-circle', rc: on ? 'var(--color-accent)' : 'var(--color-neutral-500)', bd: on ? 'var(--color-accent)' : 'var(--color-divider)', bg: on ? 'var(--color-accent-900)' : 'var(--color-surface)', pick: () => set({ newAddr: false, address: a.text }) }; }),
      pickNew: () => { if (!s.newAddr) set({ newAddr: true, address: '' }); },
      newBd: s.newAddr ? 'var(--color-accent)' : 'var(--color-neutral-600)', newBg: s.newAddr ? 'var(--color-accent-900)' : 'transparent',
      labels: ['Home', 'Hostel', 'Work', 'Other'].map(l => ({ label: l, bd: l === lab ? 'var(--color-accent)' : 'var(--color-neutral-700)', bg: l === lab ? 'var(--color-accent-900)' : 'var(--color-surface)', pick: () => set({ newLabel: l }) })),
      save, saveIcon: save ? 'ph-fill ph-check-square' : 'ph ph-square', toggleSave: () => set({ saveAddr: !save })
    };
  }
  keepAddr(K) {
    try {
      const st = O().get(), me = st.customers[st.session.cust], s = this.state[K] || {}; if (!me) return;
      const text = String(s.address || '').trim(), list = me.addresses || [];
      if (!(s.newAddr || !list.length) || s.saveAddr === false || text.length < 8) return;
      if (list.some(a => a.text.trim().toLowerCase() === text.toLowerCase())) return;
      O().api.addAddress(s.newLabel || (list.length ? 'Other' : 'Home'), text);
    } catch (e) {}
  }
'''


def customer(html):
    n = 'customer'
    # 1. no pop-up when an item goes into the cart; other messages show at the top, clear of the cart
    html = rep(html, "this.saveCart({ bizId: b.id, items }); if (!ex) this.toast(p.name + ' added to cart');",
               "this.saveCart({ bizId: b.id, items });", n)
    html = rep(html, "toastBottom: wide ? '28px' : '84px',", "toastBottom: 'auto',", n)
    html = rep(html, 'position:fixed;left:50%;bottom:{{ toastBottom }};', 'position:fixed;left:50%;top:calc(14px + env(safe-area-inset-top));bottom:{{ toastBottom }};', n)

    # 2. saved-address picker for home visits and delivery
    i = html.index(CHIP_ROW_BK); j = html.index('</textarea>', i) + len('</textarea>')
    ta = html[html.index('<textarea data-qa="address"', i):j]
    html = html[:i] + picker('bkA', ta) + html[j:]
    i = html.index(CHIP_ROW_CO); j = html.index('</textarea>', i) + len('</textarea>')
    ta = html[html.index('<textarea data-qa="co-address"', i):j]
    html = html[:i] + picker('coA', ta) + html[j:]
    html = rep(html, "v.savedAddr = me ? me.addresses.map(a => ({ label: a.label, pick: () => this.setState({ bk: Object.assign({}, bk, { address: a.text }) }) })) : []; v.hasSavedAddr = v.savedAddr.length > 0;",
               "v.bkA = this.addrPick('bk', me);", n)
    html = rep(html, "v.savedAddrCo = me ? me.addresses.map(a => ({ label: a.label, pick: () => this.setState({ co: Object.assign({}, this.state.co, { address: a.text }) }) })) : []; v.hasSavedAddr = v.savedAddrCo.length > 0;",
               "v.coA = this.addrPick('co', me);", n)
    html = rep(html, "  orderPlaced(r) { this.saveCart(null);", ADDR_METHOD + "  orderPlaced(r) { this.keepAddr('co'); this.saveCart(null);", n)
    html = rep(html, "    if (!r.ok) return this.setState({ err: r.error });\n    this.go('tx', { id: r.id }); if (!r.duplicate) this.toast('Booking ' + r.id",
               "    if (!r.ok) return this.setState({ err: r.error });\n    if (bk.mode === 'home') this.keepAddr('bk');\n    this.go('tx', { id: r.id }); if (!r.duplicate) this.toast('Booking ' + r.id", n)
    # the address typed after sign-in counts as chosen from the list
    # 3. customer ID on the profile
    html = rep(html, '<span style="font-size:15px;font-weight:500">Personal information</span>',
               '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><span style="font-size:15px;font-weight:500">Personal information</span><span data-qa="cust-id" style="font-size:12px;color:var(--color-accent-200);background:var(--color-accent-900);border-radius:999px;padding:3px 10px;font-weight:500">Customer ID {{ meId }}</span></div>', n)
    html = rep(html, "      v.savePf = ", "      v.meId = me ? me.id : '';\n      v.savePf = ", n)
    return html


def apply(name, html):
    if name == 'business':
        return business(html)
    if name == 'customer':
        return customer(html)
    return html
