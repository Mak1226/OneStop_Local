/* OneStop Local Admin page logic, loaded as a normal script so the page needs no eval(). */
window.__dcPrecompiled = function (DCLogic, StreamableLogic, React) {

const O = () => window.OneStopStore;
const NAV_KEY = 'onestop-local-admin-nav-v3';
const WHO = { Customer: ['var(--color-accent-900)', 'var(--color-accent-300)'], Business: ['var(--color-accent-900)', 'var(--color-accent-300)'], Admin: ['var(--color-neutral-900)', 'var(--color-neutral-300)'] };
const PAL = ['var(--color-accent)', 'var(--color-accent-600)'];

class Component extends DCLogic {
  state = { ready: false, w: 1400, screen: 'overview', bizTab: 'all', q: '', txKind: '', txStatus: '', revTab: 'queue', dspTab: 'open', payKind: '', drawer: null, form: {}, err: '', toast: null, confirm: null, confirmText: '', commission: '', catForm: { name: '', kind: 'service' }, locForm: { name: '' }, planDrafts: {} };
  componentDidMount() {
    this.onResize = () => this.setState({ w: window.innerWidth }); window.addEventListener('resize', this.onResize); this.onResize();
    this.onMsg = e => { const m = e.data; if (m && m.osl === 'adminNav') { this.go(m.screen); if (m.drawer) this.setState({ drawer: m.drawer }); } };
    window.addEventListener('message', this.onMsg);
    const boot = () => { if (!window.OneStopStore) { this.bootT = setTimeout(boot, 30); return; } this.unsub = O().subscribe(() => this.forceUpdate());
      let nav = null; try { nav = JSON.parse(sessionStorage.getItem(NAV_KEY) || 'null'); } catch (e) {}
      this.setState({ ready: true, screen: (nav && nav.screen) || 'overview', commission: String(O().get().settings.commissionPct) }); };
    boot(); window.__oslAdmin = this;
  }
  componentWillUnmount() { window.removeEventListener('resize', this.onResize); window.removeEventListener('message', this.onMsg); if (this.unsub) this.unsub(); clearTimeout(this.bootT); clearTimeout(this.toastT); }
  componentDidUpdate() {
    document.querySelectorAll('select[data-v]').forEach(el => { const want = el.getAttribute('data-v'); if (el.value !== want && [...el.options].some(o => o.value === want)) el.value = want; });
    if (this.lastNav !== this.state.screen) { this.lastNav = this.state.screen; try { sessionStorage.setItem(NAV_KEY, JSON.stringify({ screen: this.state.screen })); } catch (e) {} }
    if (this.state.ready && this.state.drawer && this.state.drawer.type === 'tx') { const st = O().get(), id = this.state.drawer.id, t = O().getTx(st, id); if (t && t.status === 'completed' && !st.progress['adminSaw_' + id]) O().api.mark('adminSaw_' + id, true); }
  }
  toast(msg, bad) { clearTimeout(this.toastT); this.setState({ toast: { msg, bad: !!bad } }); this.toastT = setTimeout(() => this.setState({ toast: null }), 3400); }
  res(r, ok) { if (!r.ok) { this.setState({ err: r.error }); this.toast(r.error, true); return false; } this.setState({ err: '' }); if (ok) this.toast(ok); return true; }
  go = (screen, backHist) => { const h = this.state.hist || []; this.setState({ hist: backHist || (screen === this.state.screen ? h : h.concat([this.state.screen]).slice(-25)), screen, q: '', drawer: null, err: '', form: {}, commission: String(O().get().settings.commissionPct) }); try { window.scrollTo(0, 0); } catch (e) {} };
  back = () => { if (this.state.drawer) return this.setState({ drawer: null, form: {}, err: '' }); const h = (this.state.hist || []).slice(), prev = h.pop() || 'overview'; this.go(prev, h); };
  open = (type, id) => this.setState({ drawer: { type, id }, form: {}, err: '' });
  ask(title, body, yes, fn, opts) { this.setState({ confirm: Object.assign({ title, body, yes, fn }, opts || {}), confirmText: '' }); }

  renderVals() {
    const s = this.state; if (!s.ready || !O()) return { ready: false, notReady: true };
    const S = O(), st = S.get(), A = S.api, INR = S.INR, P = S.platform(st), wide = s.w >= 980, scr = s.screen;
    const heldN = st.reviews.filter(r => r.status === 'reported' || r.status === 'held').length;
    const navDefs = [['overview', 'Overview', 'squares-four', 0], ['businesses', 'Businesses', 'storefront', P.pendingApps], ['customers', 'Customers', 'users', 0], ['transactions', 'Bookings & orders', 'receipt', P.stalled], ['reviews', 'Reviews & trust', 'star', heldN], ['disputes', 'Complaints', 'warning-circle', P.complaints], ['revenue', 'Revenue', 'currency-inr', 0], ['catalog', 'Categories & localities', 'map-trifold', 0], ['plans', 'Subscriptions', 'crown-simple', 0], ['log', 'Activity log', 'clock-counter-clockwise', 0]];
    const v = { ready: true, notReady: false, wide, narrow: !wide, err: s.err, hasErr: !!s.err, q: s.q, setQ: e => this.setState({ q: e.target.value }),
      nav: navDefs.map(([id, label, icon, badge]) => ({ id, label, icon: 'ph' + (scr === id ? '-fill' : '') + ' ph-' + icon, badge, hasBadge: badge > 0, bg: scr === id ? 'var(--color-accent-900)' : 'transparent', chipBg: scr === id ? 'var(--color-accent-900)' : 'var(--color-accent-900)', go: () => this.go(id) })),
      pageTitle: (navDefs.find(n => n[0] === scr) || [0, ''])[1], headBg: wide ? 'var(--color-surface)' : 'var(--color-surface)', headFg: wide ? 'var(--color-text)' : 'var(--color-text)', subFg: wide ? 'var(--color-neutral-400)' : 'var(--color-neutral-400)',
      rateNote: 'Commission ' + st.settings.commissionPct + '%', backendNote: 'Payments are simulated.',
      hasToast: !!s.toast, toastMsg: s.toast ? s.toast.msg : '', toastBg: s.toast && s.toast.bad ? '#7d3a3d' : 'var(--color-surface)',
      hasConfirm: !!s.confirm, confirm: s.confirm || {}, confirmBg: s.confirm && s.confirm.danger ? '#7d3a3d' : 'var(--color-accent-900)', confirmText: s.confirmText, setConfirmText: e => this.setState({ confirmText: e.target.value }),
      confirmNo: () => this.setState({ confirm: null }), confirmYes: () => { const c = s.confirm; this.setState({ confirm: null }); if (c && c.fn) c.fn(this.state.confirmText); }, stop: e => e.stopPropagation() };
    ['overview', 'businesses', 'customers', 'transactions', 'reviews', 'disputes', 'revenue', 'catalog', 'plans', 'log'].forEach(k => { v['is' + k[0].toUpperCase() + k.slice(1)] = scr === k; });
    const evRow = e => { const c = WHO[e.who] || WHO.Admin; return { who: e.who, text: e.text, at: S.ago(e.at), bg: c[0], fg: c[1] }; };
    const bizStatus = b => b.status === 'live' ? S.tone('green') : b.status === 'pending' ? S.tone('amber') : S.tone('red');
    const label = b => ({ live: 'Live', pending: 'Pending approval', rejected: 'Rejected', suspended: 'Suspended' })[b.status];

    if (scr === 'overview') {
      v.kpis = [['customers', 'Registered customers', P.customers, 'users', 'With an account', 'customers'], ['businesses', 'Total businesses', P.businesses, 'storefront', P.live + ' live', 'businesses'], ['verified', 'Verified businesses', P.verified, 'seal-check', 'Documents checked', 'businesses'],
        ['pendingVerif', 'Pending verification', P.pendingVerif, 'hourglass', P.pendingApps + ' new application' + (P.pendingApps === 1 ? '' : 's'), 'businesses'], ['activeBookings', 'Active bookings', P.activeBookings, 'calendar-check', 'Pending, accepted, in progress', 'transactions'], ['activeOrders', 'Active orders', P.activeOrders, 'package', 'Not yet completed', 'transactions'],
        ['completed', 'Completed transactions', P.completed, 'check-circle', 'Bookings and orders', 'transactions'], ['gmv', 'Total GMV', INR(P.gmv), 'chart-line-up', 'Value of completed transactions', 'revenue'], ['revenue', 'Platform revenue', INR(P.revenue), 'currency-inr', 'Commission + subscriptions + promotions', 'revenue'],
        ['complaints', 'Open complaints', P.complaints, 'warning-circle', P.complaintsTotal + ' raised in total', 'disputes'], ['suspended', 'Suspended businesses', P.suspended, 'prohibit', 'Hidden from customers', 'businesses'], ['nrr', 'Resolution rate', P.nrr.pct + '%', 'target', 'Neighborhood Resolution Rate', 'overview']]
        .map(([id, l, val, icon, sub, to]) => ({ id, label: l, value: val, icon: 'ph ph-' + icon, ic: ['complaints', 'suspended'].indexOf(id) >= 0 ? '#f2aaa8' : id === 'pendingVerif' ? 'var(--color-accent-400)' : 'var(--color-accent)', sub, go: () => this.go(to) }));
      const mx = Math.max(1, ...P.monthly.map(m => m.gmv));
      v.months = P.monthly.map(m => ({ label: m.label, v: m.gmv ? '\u20B9' + (m.gmv / 1000).toFixed(1) + 'k' : '', h: Math.max(1, Math.round(m.gmv / mx * 100)) + '%', ch: m.gmv ? Math.max(2, Math.round(m.commission / m.gmv * 100)) + '%' : '0%' }));
      v.nrrPct = P.nrr.pct + '%'; v.nrrResolved = P.nrr.resolved; v.nrrValid = P.nrr.valid; v.nrrRing = 'conic-gradient(var(--color-accent) ' + P.nrr.pct + '%, var(--color-divider) 0)';
      const cm = Math.max(1, ...P.byCat.map(c => c.count)); v.byCat = P.byCat.slice(0, 10).map((c, i) => ({ name: c.name, count: c.count, pct: Math.round(c.count / cm * 100) + '%', color: PAL[i % 2] }));
      v.attention = [[P.pendingApps, 'Business applications to review', 'storefront', 'businesses', 'amber', () => this.setState({ bizTab: 'pending' })], [heldN, 'Reviews reported or held', 'star', 'reviews', 'amber', () => this.setState({ revTab: 'queue' })], [P.complaints, 'Open customer complaints', 'warning-circle', 'disputes', 'red', null], [P.stalled, 'Stalled requests (no reply in ' + st.settings.stallMins + ' min)', 'clock-countdown', 'transactions', 'red', () => this.setState({ txStatus: 'stalled' })]]
        .map(([n, l, icon, to, tn, pre]) => { const t = n ? S.tone(tn) : S.tone('slate'); return { n, label: l, icon: 'ph ph-' + icon, bg: t.bg, fg: t.fg, go: () => { this.go(to); if (pre) setTimeout(pre, 0); } }; });
      v.events = st.events.slice(0, 7).map(evRow);
    }

    if (scr === 'businesses') {
      const all = Object.values(st.businesses), q = s.q.toLowerCase().trim();
      const tabs = [['all', 'All', () => true], ['pending', 'Pending', b => b.status === 'pending'], ['live', 'Live', b => b.status === 'live'], ['unverified', 'Unverified', b => b.status === 'live' && !b.verified], ['suspended', 'Suspended', b => b.status === 'suspended'], ['rejected', 'Rejected', b => b.status === 'rejected']];
      v.bizTabs = tabs.map(([id, l, f]) => ({ id, label: l + ' (' + all.filter(f).length + ')', bg: s.bizTab === id ? 'var(--color-accent-900)' : 'transparent', fg: s.bizTab === id ? 'var(--color-text)' : 'var(--color-neutral-300)', go: () => this.setState({ bizTab: id }) }));
      const f = (tabs.find(t => t[0] === s.bizTab) || tabs[0])[2];
      const rows = all.filter(f).filter(b => !q || (b.name + ' ' + b.owner + ' ' + S.cat(st, b.cat).name + ' ' + S.locName(st, b.loc)).toLowerCase().indexOf(q) >= 0).sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || a.name.localeCompare(b.name));
      v.bizRows = rows.map(b => { const K = S.bizStats(st, b.id), t = bizStatus(b), gmv = S.txAll(st).filter(x => x.bizId === b.id && x.status === 'completed').reduce((a, x) => a + x.amount, 0);
        return { id: b.id, name: b.name, owner: b.owner, ini: b.logo ? '' : b.ini, tone: b.tone, logoUrl: b.logo ? 'url(' + b.logo + ')' : 'none', catLoc: S.cat(st, b.cat).name + ' · ' + S.locName(st, b.loc), status: label(b), sbg: t.bg, sfg: t.fg, ver: b.verified ? 'Verified' : 'Pending checks', vfg: b.verified ? '#9ad3ac' : '#e3c287', plan: (st.settings.plans.find(p => p.id === b.plan) || {}).name, rating: K.reviews ? K.rating.toFixed(1) + ' \u2605' : '\u2013', gmv: INR(gmv), open: () => this.open('biz', b.id) }; });
      v.bizEmpty = !rows.length;
    }

    if (scr === 'customers') {
      const q = s.q.toLowerCase().trim(), all = S.txAll(st);
      v.custRows = Object.values(st.customers).filter(c => !q || (c.name + ' ' + c.phone).toLowerCase().indexOf(q) >= 0).sort((a, b) => b.joined - a.joined).map(c => {
        const mine = all.filter(t => t.custId === c.id), rem = st.reviews.filter(r => r.custId === c.id && r.status === 'removed').length, dsp = st.disputes.filter(x => x.custId === c.id).length;
        const flags = [rem ? rem + ' review' + (rem > 1 ? 's' : '') + ' removed' : '', dsp ? dsp + ' complaint' + (dsp > 1 ? 's' : '') : ''].filter(Boolean).join(', ') || 'None', t = c.status === 'active' ? S.tone('green') : S.tone('red');
        return { id: c.id, name: c.name, joined: S.fmtDate(c.joined), phone: c.phone, loc: S.locName(st, c.loc), bookings: mine.filter(t => t.kind === 'booking').length, orders: mine.filter(t => t.kind === 'order').length, spent: INR(mine.filter(t => t.status === 'completed').reduce((a, t) => a + t.amount, 0)), flags, flagFg: rem ? '#f2aaa8' : 'var(--color-neutral-400)', status: c.status === 'active' ? 'Active' : 'Suspended', sbg: t.bg, sfg: t.fg, open: () => this.open('cust', c.id) }; });
    }

    if (scr === 'transactions') {
      const q = s.q.toLowerCase().trim();
      v.txKinds = [['', 'All'], ['booking', 'Bookings'], ['order', 'Orders']].map(([id, l]) => ({ id: id || 'all', label: l, bg: s.txKind === id ? 'var(--color-accent-900)' : 'transparent', fg: s.txKind === id ? 'var(--color-text)' : 'var(--color-neutral-300)', go: () => this.setState({ txKind: id }) }));
      v.txStatus = s.txStatus; v.setTxStatus = e => this.setState({ txStatus: e.target.value });
      const last = t => Math.max.apply(null, Object.values(t.hist));
      const rows = S.txAll(st).filter(t => !s.txKind || t.kind === s.txKind).filter(t => !s.txStatus || (s.txStatus === 'stalled' ? S.stalled(st, t) : t.status === s.txStatus))
        .filter(t => !q || (t.id + ' ' + t.custName + ' ' + (st.businesses[t.bizId] || {}).name).toLowerCase().indexOf(q) >= 0).sort((a, b) => last(b) - last(a));
      v.txCount = rows.length + ' transaction' + (rows.length === 1 ? '' : 's') + (rows.length > 150 ? ' · showing the latest 150' : '');
      v.txRows = rows.slice(0, 150).map(t => { const p = S.statusInfo(t); return { id: t.id, what: t.kind === 'booking' ? t.svcName : t.items.map(i => i.qty + '\u00D7 ' + i.name).join(', '), cust: t.custName, biz: (st.businesses[t.bizId] || {}).name, status: p.label, bg: p.bg, fg: p.fg, stalled: S.stalled(st, t), amount: INR(t.amount), at: S.ago(last(t)), open: () => this.open('tx', t.id) }; });
      v.txEmpty = !rows.length;
    }

    if (scr === 'reviews') {
      const queue = st.reviews.filter(r => r.status === 'reported' || r.status === 'held');
      v.revTabs = [['queue', 'Moderation queue (' + queue.length + ')'], ['all', 'All reviews'], ['trust', 'Trust indicators']].map(([id, l]) => ({ id, label: l, bg: s.revTab === id ? 'var(--color-accent-900)' : 'transparent', fg: s.revTab === id ? 'var(--color-text)' : 'var(--color-neutral-300)', go: () => this.setState({ revTab: id }) }));
      v.revQueueOrAll = s.revTab !== 'trust'; v.revTrust = s.revTab === 'trust';
      const lab = { published: ['Published', 'green'], held: ['Held automatically', 'amber'], reported: ['Reported', 'amber'], removed: ['Removed', 'red'] };
      const list = s.revTab === 'queue' ? queue : st.reviews.slice(0, 80);
      v.revRows = list.map(r => { const t = S.tone(lab[r.status][1]), b = st.businesses[r.bizId] || {}; return { id: r.id, name: r.name, biz: b.name, stars: '\u2605'.repeat(r.stars) + '\u2606'.repeat(5 - r.stars), text: r.text || 'No written comment.', status: lab[r.status][0], bg: t.bg, fg: t.fg, bd: r.status === 'reported' || r.status === 'held' ? '#7a6634' : 'var(--color-divider)',
        meta: r.id + ' · verified ' + (String(r.refId).indexOf('BK') === 0 ? 'booking ' : 'purchase ') + r.refId + ' · ' + S.fmtDate(r.at), hasFlag: !!(r.flag || r.report), flag: r.report ? 'Reported by the ' + r.report.by + ': ' + r.report.reason : r.flag,
        canModerate: r.status === 'reported' || r.status === 'held', keep: () => this.res(A.moderate(r.id, true), r.id + ' kept published'), remove: () => this.ask('Remove this review?', 'It will be hidden from the storefront and excluded from the Trust Passport. The customer is notified.', 'Remove review', () => this.res(A.moderate(r.id, false), r.id + ' removed'), { danger: true }) }; });
      v.revEmpty = !list.length;
      v.trustRows = Object.values(st.businesses).filter(b => b.status === 'live' || b.status === 'suspended').map(b => ({ b, K: S.bizStats(st, b.id) })).sort((a, b) => a.K.rating - b.K.rating).map(({ b, K }) => {
        const bad = (K.reviews && K.rating < 4) || (K.completed && K.onTimePct < 75) || K.openComplaints > 0;
        return { name: b.name + (b.status === 'suspended' ? ' (suspended)' : ''), rating: K.reviews ? K.rating.toFixed(1) : '\u2013', completed: K.completed, ontime: K.onTimePct + '%', repeat: K.repeatPct + '%', complaints: K.complaints + (K.openComplaints ? ' (' + K.openComplaints + ' open)' : ''), flag: bad ? 'Review' : 'OK', flagFg: bad ? '#f2aaa8' : '#9ad3ac', bg: bad ? '#332d22' : 'var(--color-surface)', open: () => this.open('biz', b.id) }; });
    }

    if (scr === 'disputes') {
      v.dspTabs = [['open', 'Open'], ['resolved', 'Resolved']].map(([id, l]) => ({ id, label: l + ' (' + st.disputes.filter(x => x.status === id).length + ')', bg: s.dspTab === id ? 'var(--color-accent-900)' : 'transparent', fg: s.dspTab === id ? 'var(--color-text)' : 'var(--color-neutral-300)', go: () => this.setState({ dspTab: id }) }));
      const list = st.disputes.filter(x => x.status === s.dspTab);
      v.dspRows = list.map(x => { const t = x.status === 'open' ? S.tone('amber') : S.tone('green'); return { id: x.id, reason: x.reason, status: x.status === 'open' ? 'Open' : 'Resolved', bg: t.bg, fg: t.fg, meta: x.custName + ' against ' + (st.businesses[x.bizId] || {}).name + ' · ' + x.refId + ' · raised ' + S.ago(x.at), text: x.text, open: x.status === 'open', resolved: x.status === 'resolved', refId: x.refId,
        resolution: 'Outcome: ' + (x.outcome || '').replace('_', ' ') + '. ' + x.note, resolve: () => this.setState({ drawer: { type: 'tx', id: x.refId }, form: { mode: 'resolve', dsp: x.id, outcome: '', reason: '' }, err: '' }), viewTx: () => this.open('tx', x.refId) }; });
      v.dspEmpty = !list.length;
    }

    if (scr === 'revenue') {
      v.revKpis = [['gmv', 'GMV', INR(P.gmv), 'Total value of completed customer transactions', 'var(--color-accent-200)'], ['earnings', 'Business earnings', INR(P.bizEarnings), 'GMV minus commission, kept by businesses', 'var(--color-accent-300)'], ['commission', 'Platform commission', INR(P.commission), 'Earned on completed transactions', 'var(--color-accent-300)'],
        ['subs', 'Subscriptions', INR(P.subs), 'Pro and Premium plan payments', 'var(--color-accent-300)'], ['promos', 'Promoted listings', INR(P.promos), 'Featured placement purchases', 'var(--color-accent-300)'], ['total', 'Total platform revenue', INR(P.revenue), 'Commission + subscriptions + promotions. Not the same as GMV.', 'var(--color-accent-200)']]
        .map(([id, l, val, sub, fg]) => ({ id, label: l, value: val, sub, fg }));
      v.commission = s.commission; v.setCommission = e => this.setState({ commission: e.target.value, err: '' });
      v.saveCommission = () => { const r = A.setCommission(this.state.commission); if (this.res(r, 'Commission set to ' + O().get().settings.commissionPct + '%')) this.setState({ commission: String(O().get().settings.commissionPct) }); };
      const pct = st.settings.commissionPct, ex = 500; v.exAmount = INR(ex); v.exComm = INR(Math.round(ex * pct / 100)); v.exEarn = INR(ex - Math.round(ex * pct / 100));
      const tot = P.revenue || 1; v.mix = [['Commission', P.commission, 'var(--color-accent)'], ['Subscriptions', P.subs, 'var(--color-accent)'], ['Promoted listings', P.promos, 'var(--color-accent-200)']].map(([l, n, c]) => ({ label: l, value: INR(n), pct: (n / tot * 100) + '%', color: c }));
      v.payKind = s.payKind; v.setPayKind = e => this.setState({ payKind: e.target.value });
      v.payRows = st.payments.filter(p => !s.payKind || p.kind === s.payKind).slice(0, 60).map(p => ({ id: p.id, ref: p.refId, biz: (st.businesses[p.bizId] || {}).name || '\u2013', kind: p.kind[0].toUpperCase() + p.kind.slice(1), method: p.method === 'upi' ? 'UPI' + (p.app ? ' · ' + p.app : '') : 'Cash', amount: INR(p.amount), fg: p.amount < 0 ? '#f2aaa8' : 'var(--color-text)', at: S.fmtDate(p.at) }));
    }

    if (scr === 'catalog') {
      v.catForm = s.catForm; v.setCatName = e => this.setState({ catForm: Object.assign({}, this.state.catForm, { name: e.target.value }) }); v.setCatKind = e => this.setState({ catForm: Object.assign({}, this.state.catForm, { kind: e.target.value }) });
      v.addCat = () => { if (this.res(A.saveCategory(this.state.catForm), 'Category added')) this.setState({ catForm: { name: '', kind: this.state.catForm.kind } }); };
      v.cats = st.categories.map(c => { const n = Object.values(st.businesses).filter(b => b.cat === c.id).length; return { id: c.id, name: c.name, icon: 'ph ph-' + c.icon, ic: c.kind === 'service' ? 'var(--color-accent)' : 'var(--color-accent-300)', sub: (c.kind === 'service' ? 'Service type' : 'Product category') + ' · ' + n + ' business' + (n === 1 ? '' : 'es'),
        rename: () => this.ask('Rename ' + c.name, 'New name', 'Rename', t => this.res(A.saveCategory({ id: c.id, name: t, kind: c.kind }), 'Category renamed'), { input: true }), del: () => this.ask('Delete ' + c.name + '?', 'Businesses must be moved out of a category before it can be deleted.', 'Delete', () => this.res(A.deleteCategory(c.id), 'Category deleted'), { danger: true }) }; });
      v.locForm = s.locForm; v.setLocName = e => this.setState({ locForm: { name: e.target.value } });
      v.addLoc = () => { if (this.res(A.saveLocality(this.state.locForm), 'Locality added')) this.setState({ locForm: { name: '' } }); };
      v.locRows = st.localities.map(l => { const n = Object.values(st.businesses).filter(b => b.loc === l.id).length, c = Object.values(st.customers).filter(x => x.loc === l.id).length; return { id: l.id, name: l.name, sub: n + ' businesses · ' + c + ' customers · ' + l.city,
        rename: () => this.ask('Rename ' + l.name, 'New name', 'Rename', t => this.res(A.saveLocality({ id: l.id, name: t }), 'Locality renamed'), { input: true }), del: () => this.ask('Delete ' + l.name + '?', 'Localities with businesses cannot be deleted.', 'Delete', () => this.res(A.deleteLocality(l.id), 'Locality deleted'), { danger: true }) }; });
    }

    if (scr === 'plans') {
      v.planCards = st.settings.plans.map(p => { const n = Object.values(st.businesses).filter(b => b.plan === p.id).length; return { id: p.id, name: p.name, subs: n + ' business' + (n === 1 ? '' : 'es'), features: p.features, isFree: p.id === 'free', paid: p.id !== 'free', draft: s.planDrafts[p.id] != null ? s.planDrafts[p.id] : String(p.price),
        setDraft: e => { const val = e.target.value; this.setState(x => ({ planDrafts: Object.assign({}, x.planDrafts, { [p.id]: val }) })); }, save: () => this.res(A.setPlanPrice(p.id, this.state.planDrafts[p.id] != null ? this.state.planDrafts[p.id] : p.price), p.name + ' price saved') }; });
      v.subRows = st.subscriptions.slice(0, 40).map(x => ({ biz: (st.businesses[x.bizId] || {}).name, plan: (st.settings.plans.find(p => p.id === x.plan) || {}).name, price: x.comp ? 'Complimentary' : x.price ? INR(x.price) + '/mo' : 'Free', since: S.fmtDate(x.start), status: x.status === 'active' ? 'Active' : 'Ended', fg: x.status === 'active' ? '#9ad3ac' : 'var(--color-neutral-400)' }));
    }

    if (scr === 'log') v.logRows = st.events.map(e => Object.assign(evRow(e), { at: S.fmtWhen(e.at) }));

    // drawer
    const d = s.drawer; v.hasDrawer = !!d; v.canBack = scr !== 'overview' || !!d; v.showLogo = !wide && !v.canBack; v.goBack = this.back; v.closeDrawer = () => this.setState({ drawer: null, form: {}, err: '' });
    v.form = s.form; v.setFormReason = e => this.setState({ form: Object.assign({}, this.state.form, { reason: e.target.value }), err: '' }); v.setOutcome = e => this.setState({ form: Object.assign({}, this.state.form, { outcome: e.target.value }), err: '' });
    v.cancelForm = () => this.setState({ form: {}, err: '' });
    const dr = { kicker: '', title: '', tags: [], actions: [], rows: [], checks: [], steps: [], list: [] };
    const btn = (k, l, go, kind) => ({ k, label: l, go, bg: kind === 'primary' ? 'var(--color-accent-900)' : 'var(--color-surface)', fg: kind === 'primary' ? 'var(--color-text)' : kind === 'danger' ? '#f2aaa8' : kind === 'ok' ? '#9ad3ac' : 'var(--color-accent-200)', bd: kind === 'primary' ? 'var(--color-accent)' : kind === 'danger' ? '#7a3a42' : kind === 'ok' ? '#9ad3ac' : 'var(--color-neutral-700)' });
    const txItem = t => { const p = S.statusInfo(t); return { id: t.id, what: t.kind === 'booking' ? t.svcName : t.items.length + ' item order', status: p.label, bg: p.bg, fg: p.fg, amount: INR(t.amount), open: () => this.open('tx', t.id) }; };
    if (d && d.type === 'biz') {
      const b = st.businesses[d.id];
      if (b) {
        const K = S.bizStats(st, b.id), a = S.bizAnalytics(st, b.id), t = bizStatus(b);
        dr.kicker = S.cat(st, b.cat).name + ' · ' + S.locName(st, b.loc); dr.title = b.name;
        dr.tags = [{ k: 'status', label: label(b), bg: t.bg, fg: t.fg }, { k: 'verified', label: b.verified ? 'Verified' : 'Not verified', bg: b.verified ? 'var(--color-accent-900)' : '#332d22', fg: b.verified ? 'var(--color-accent-300)' : '#e3c287' }, { k: 'plan', label: (st.settings.plans.find(p => p.id === b.plan) || {}).name + ' plan', bg: 'var(--color-accent-900)', fg: 'var(--color-accent-300)' }];
        if (b.status === 'pending') { dr.actions.push(btn('approve', 'Approve listing', () => this.res(A.approve(b.id), b.name + ' approved and live'), 'primary'), btn('reject', 'Reject application', () => this.setState({ form: { mode: 'reject', reason: '' } }), 'danger')); }
        if (!b.verified && b.status !== 'rejected') dr.actions.push(btn('verify', 'Mark verified', () => this.res(A.verify(b.id), b.name + ' verified'), 'ok'));
        if (b.status === 'live') dr.actions.push(btn('suspend', 'Suspend', () => this.setState({ form: { mode: 'suspend', reason: '' } }), 'danger'));
        if (b.status === 'suspended') dr.actions.push(btn('reactivate', 'Reactivate', () => this.ask('Reactivate ' + b.name + '?', 'The storefront becomes visible again and customers can book and order.', 'Reactivate', () => this.res(A.reactivate(b.id), b.name + ' reactivated')), 'primary'));
        st.settings.plans.filter(p => p.id !== b.plan).forEach(p => dr.actions.push(btn('plan-' + p.id, 'Move to ' + p.name, () => this.ask('Move ' + b.name + ' to ' + p.name + '?', 'A complimentary admin change. No payment is recorded.', 'Move', () => this.res(A.setBizPlan(b.id, p.id), 'Plan changed')))));
        dr.hasChecks = true; dr.docs = (b.docs.idType || 'Document') + ': ' + (b.docs.idNumber || 'not provided');
        dr.checks = [['identity', 'Owner identity'], ['address', 'Shop address'], ['photos', 'Shop photos']].map(([k, l]) => ({ k, label: l, on: !!b.checks[k], icon: b.checks[k] ? 'ph-fill ph-check-square' : 'ph ph-square', fg: b.checks[k] ? '#9ad3ac' : 'var(--color-neutral-500)', toggle: () => A.setCheck(b.id, k, !b.checks[k]) }));
        if (s.form.mode === 'reject') Object.assign(dr, { hasForm: true, formTitle: 'Reason for rejection', formPh: 'Shared with the applicant', formCta: 'Reject application', formBg: '#7d3a3d', submit: () => { if (this.res(A.reject(b.id, this.state.form.reason), b.name + ' rejected')) this.setState({ form: {} }); } });
        if (s.form.mode === 'suspend') Object.assign(dr, { hasForm: true, formTitle: 'Reason for suspension', formPh: 'Shared with the business', formCta: 'Suspend business', formBg: '#7d3a3d', submit: () => { const r = A.suspend(b.id, this.state.form.reason); if (this.res(r, b.name + ' suspended' + (r.cancelled ? '; ' + r.cancelled + ' pending request(s) cancelled' : ''))) this.setState({ form: {} }); } });
        dr.rows = [['Owner', b.owner], ['Phone', '+91 ' + b.phone], ['Email', b.email], ['Address', b.address], ['Type', (S.TYPES.find(x => x.id === b.type) || {}).name], ['Hours', S.hoursLabel(b)], ['Registered', S.fmtDate(b.createdAt)], ['Completed', K.completed + ' (' + a.completionRate + '% completion)'], ['Rating', K.reviews ? K.rating.toFixed(1) + ' from ' + K.reviews : 'No reviews'], ['On time', K.onTimePct + '%'], ['Repeat customers', K.repeatPct + '%'], ['GMV', INR(a.gross)], ['Commission earned', INR(a.commission)], ['Complaints', K.complaints + ' (' + K.openComplaints + ' open)'], ['Warnings', String(b.warnings || 0)]]
          .concat(b.rejectReason ? [['Rejection reason', b.rejectReason]] : []).concat(b.suspendReason ? [['Suspension reason', b.suspendReason]] : []).map(([k, x]) => ({ k, v: x }));
        const tx = S.txAll(st).filter(x => x.bizId === b.id).sort((x, y) => y.hist.pending - x.hist.pending);
        dr.hasList = true; dr.listTitle = 'Transaction history (' + tx.length + ')'; dr.list = tx.slice(0, 25).map(txItem); dr.listEmpty = !tx.length;
      }
    }
    if (d && d.type === 'cust') {
      const c = st.customers[d.id];
      if (c) {
        dr.kicker = 'Customer'; dr.title = c.name; dr.tags = [{ k: 'status', label: c.status === 'active' ? 'Active' : 'Suspended', bg: c.status === 'active' ? '#1e2e25' : '#3a2329', fg: c.status === 'active' ? '#9ad3ac' : '#f2aaa8' }];
        if (c.status === 'active') dr.actions.push(btn('suspend-cust', 'Suspend account', () => this.setState({ form: { mode: 'suspendCust', reason: '' } }), 'danger')); else dr.actions.push(btn('reactivate-cust', 'Reactivate account', () => this.res(A.setCustomerStatus(c.id, false), c.name + ' reactivated'), 'primary'));
        if (s.form.mode === 'suspendCust') Object.assign(dr, { hasForm: true, formTitle: 'Reason for suspension', formPh: 'Internal note', formCta: 'Suspend account', formBg: '#7d3a3d', submit: () => { if (this.res(A.setCustomerStatus(c.id, true, this.state.form.reason), c.name + ' suspended')) this.setState({ form: {} }); } });
        const tx = S.txAll(st).filter(x => x.custId === c.id).sort((x, y) => y.hist.pending - x.hist.pending);
        dr.rows = [['Phone', '+91 ' + c.phone], ['Email', c.email || '\u2013'], ['Locality', S.locName(st, c.loc)], ['Joined', S.fmtDate(c.joined)], ['Bookings', String(tx.filter(t => t.kind === 'booking').length)], ['Orders', String(tx.filter(t => t.kind === 'order').length)], ['Reviews', String(st.reviews.filter(r => r.custId === c.id).length)], ['Complaints raised', String(st.disputes.filter(x => x.custId === c.id).length)]].concat(c.suspendReason ? [['Suspension reason', c.suspendReason]] : []).map(([k, x]) => ({ k, v: x }));
        dr.hasList = true; dr.listTitle = 'Activity (' + tx.length + ')'; dr.list = tx.slice(0, 25).map(txItem); dr.listEmpty = !tx.length;
      }
    }
    if (d && d.type === 'tx') {
      const t = S.getTx(st, d.id);
      if (t) {
        const p = S.statusInfo(t), b = st.businesses[t.bizId] || {}, c = st.customers[t.custId] || {}, dsp = t.disputeId && st.disputes.find(x => x.id === t.disputeId);
        dr.kicker = (t.kind === 'booking' ? 'Booking' : 'Order') + ' · ' + b.name; dr.title = t.id;
        dr.tags = [{ k: 'status', label: p.label, bg: p.bg, fg: p.fg }].concat(S.stalled(st, t) ? [{ k: 'stalled', label: 'Stalled ' + Math.round((Date.now() - t.hist.pending) / 6e4) + ' min', bg: '#3a2329', fg: '#f2aaa8' }] : []).concat(dsp ? [{ k: 'dispute', label: 'Complaint ' + dsp.status, bg: '#332d22', fg: '#e3c287' }] : []);
        if (['completed', 'rejected', 'cancelled'].indexOf(t.status) < 0) { const seen = t.status; dr.actions.push(btn('cancel-tx', 'Cancel ' + t.kind, () => this.setState({ form: { mode: 'cancel', reason: S.stalled(st, t) ? 'No response from the business' : '', expect: seen } }), 'danger')); }
        if (dsp && dsp.status === 'open') dr.actions.push(btn('resolve', 'Resolve complaint ' + dsp.id, () => this.setState({ form: { mode: 'resolve', dsp: dsp.id, outcome: '', reason: '' } }), 'primary'));
        dr.actions.push(btn('view-biz', 'Open business', () => this.open('biz', t.bizId)), btn('view-cust', 'Open customer', () => this.open('cust', t.custId)));
        if (s.form.mode === 'cancel') Object.assign(dr, { hasForm: true, formTitle: 'Cancel as OneStop Local (status when opened: ' + S.STATUS[s.form.expect][0] + ')', formPh: 'Reason shared with customer and business', formCta: 'Cancel ' + t.kind, formBg: '#7d3a3d', submit: () => { if (this.res(A.adminCancel(t.id, this.state.form.expect, this.state.form.reason), t.id + ' cancelled')) this.setState({ form: {} }); } });
        if (s.form.mode === 'resolve') Object.assign(dr, { hasForm: true, hasOutcome: true, formTitle: 'Resolve ' + s.form.dsp + (dsp ? ': ' + dsp.reason : ''), formPh: 'Resolution note shared with both sides', formCta: 'Resolve complaint', formBg: 'var(--color-accent-900)', submit: () => { if (this.res(A.resolveDispute(this.state.form.dsp, this.state.form.outcome, this.state.form.reason), this.state.form.dsp + ' resolved')) this.setState({ form: {} }); } });
        const rows = [['Customer', t.custName + ' · +91 ' + (c.phone || '')], ['Business', b.name + ' · +91 ' + b.phone]].concat(t.kind === 'booking' ? [['Service', t.svcName], ['Scheduled', S.fmtWhen(t.when)], ['Where', t.mode === 'home' ? t.address : 'At the shop'], ['Problem', t.problem]] : [['Items', t.items.map(i => i.qty + ' \u00D7 ' + i.name + ' @ ' + INR(i.price)).join(', ')], ['Fulfilment', t.fulfil === 'delivery' ? 'Delivery to ' + t.address : 'Pickup']])
          .concat([['Amount', INR(t.amount)], ['Payment', t.payStatus + (t.payMethod ? ' · ' + t.payMethod : '') + (t.paymentId ? ' · ' + t.paymentId : '')]]).concat(t.status === 'completed' ? [['Commission', INR(t.commission) + ' at ' + t.commissionPct + '%'], ['Business earning', INR(t.earning)], ['On time', t.onTime ? 'Yes' : 'No']] : []).concat(t.reason ? [['Reason', t.reason]] : []).concat(dsp ? [['Complaint', dsp.reason + ' · ' + dsp.text]] : []).concat(t.demo ? [['Data', 'Illustrative demo record']] : []);
        dr.rows = rows.map(([k, x]) => ({ k, v: x }));
        dr.hasSteps = true; dr.steps = S.steps(t).map(x => ({ label: x.label, at: x.at, icon: x.bad ? 'ph-fill ph-x-circle' : x.done ? 'ph-fill ph-check-circle' : 'ph ph-circle', fg: x.bad ? '#f2aaa8' : x.done ? '#9ad3ac' : 'var(--color-neutral-500)' }));
      }
    }
    dr.hasActions = dr.actions.length > 0; dr.hasChecks = !!dr.hasChecks; dr.hasForm = !!dr.hasForm; dr.hasOutcome = !!dr.hasOutcome; dr.hasSteps = !!dr.hasSteps; dr.hasList = !!dr.hasList;
    v.dr = dr; v.submitForm = () => dr.submit && dr.submit();
    return v;
  }
}

;return (typeof Component !== "undefined" && Component) || undefined;
};
