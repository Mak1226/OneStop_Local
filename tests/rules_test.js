// Unique mobile numbers, unique IDs and commission rate per order, on the data layer in the built apps.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
  await p.goto(`http://127.0.0.1:${process.argv[2]}/admin/index.html`);
  await p.waitForFunction(() => window.OneStopStore && window.__oslAdmin && window.__oslAdmin.state.ready);
  const out = await p.evaluate(() => {
    const S = window.OneStopStore, A = S.api, R = [];
    const ok = (c, name, d) => R.push([c ? 'PASS' : 'FAIL', name, c ? '' : JSON.stringify(d)]);
    ok(S.get().settings.commissionPct === 5, '1. Commission starts at 5%', S.get().settings.commissionPct);
    const reg = (name, phone) => A.register({ name, owner: 'Owner ' + name, type: 'service', cat: 'electrician', address: 'Main Road, Ranchi', loc: 'iim', phone, email: name.replace(/\W/g, '').toLowerCase() + '@ex.com', desc: 'Electrical work for homes and hostels.', open: 9, close: 19, idNumber: 'UDYAM-1' });
    const r1 = reg('Volt One', '9000000001'); ok(r1.ok, '2. First business registers', r1);
    const r2 = reg('Volt Two', '+91 90000 00001'); ok(!r2.ok && /already registered to another business/.test(r2.error), '3. Second business with the same number (even typed as +91) is refused', r2);
    const r3 = reg('Volt Two', '9000000002'); ok(r3.ok, '4. ...and registers with its own number', r3);
    const id1 = Object.values(S.get().businesses).find(x => x.name === 'Volt One').id, id2 = Object.values(S.get().businesses).find(x => x.name === 'Volt Two').id;
    const u = A.updateBiz(id2, { phone: '9000000001' }); ok(!u.ok, '5. A business cannot change to another business\'s number in Settings', u);
    A.bizSignOut();
    const c1 = A.signIn({ name: 'Priya Sharma', phone: '9876500011' }); ok(c1.ok, '6. Customer signs up', c1);
    A.signOut();
    const c2 = A.signIn({ name: 'Rohit Kumar', phone: '09876500011' }); ok(!c2.ok && /already registered to another customer/.test(c2.error), '7. A different person with the same mobile number is refused', c2);
    const c3 = A.signIn({ name: '  priya sharma ', phone: '9876500011' }); ok(c3.ok && S.get().session.cust === c1.id, '8. The same person signs back in to the same account', c3);
    ok(Object.keys(S.get().customers).length === 1, '9. Still one customer account', Object.keys(S.get().customers));
    A.signOut(); const c4 = A.signIn({ name: 'Rohit Kumar', phone: '9876500012' }); ok(c4.ok, '10. Rohit signs up with his own number', c4);
    const p1 = A.updateProfile({ phone: '9876500011' }); ok(!p1.ok, '11. Rohit cannot switch his profile to Priya\'s number', p1);
    // make both businesses bookable
    [id1, id2].forEach(id => { A.approve(id); A.saveItem(id, 'service', { name: 'Fan installation', price: 200, dur: 30 }); });
    const slot = (bid, i) => { const st = S.get(); for (let k = 1; k < 8; k++) { const ss = S.slotsFor(st, bid, Date.now() + k * 864e5).filter(x => x.left > 0); if (ss[i]) return ss[i].ts; } };
    const book = (bid, i) => { const st = S.get(); const sv = st.businesses[bid].services[0]; return A.createBooking({ reqId: 'r' + Math.random(), bizId: bid, svcId: sv.id, when: slot(bid, i), mode: 'home', address: 'Room 214, Hostel B', problem: 'Fan needs to be installed today.' }); };
    const finish = id => { A.respond(id, true); for (let k = 0; k < 4; k++) { const t = S.getTx(S.get(), id); if (t.status === 'completed') break; A.advance(id, t.status); } return S.getTx(S.get(), id); };
    const bA = book(id1, 0);                         // placed at 5%
    const ch = A.setCommission(8); ok(ch.ok && S.get().settings.commissionPct === 8, '12. Admin changes commission to 8%', ch);
    const bB = book(id1, 1), bC = book(id2, 0);      // placed at 8%
    const tA = finish(bA.id), tB = finish(bB.id), tC = finish(bC.id);  // all completed after the change
    ok(tA.commissionPct === 5 && tA.commission === 10, '13. Booking placed before the change keeps 5% (₹10 on ₹200) even though it completed after', [tA.commissionPct, tA.commission]);
    ok(tB.commissionPct === 8 && tB.commission === 16 && tC.commissionPct === 8, '14. Bookings placed after the change use 8% (₹16 on ₹200)', [tB.commissionPct, tB.commission, tC.commissionPct]);
    A.setCommission(5); const bD = book(id2, 1); const tD = finish(bD.id);
    ok(tD.commissionPct === 5 && tB.commissionPct === 8, '15. Changing back to 5% affects only new bookings', [tD.commissionPct]);
    const st = S.get(), ids = st.bookings.map(x => x.id).concat(st.orders.map(x => x.id), Object.keys(st.businesses), Object.keys(st.customers), st.payments.map(x => x.id), st.reviews.map(x => x.id));
    ok(new Set(ids).size === ids.length, '16. Every booking, order, business, customer and payment ID is unique', ids);
    const phones = Object.values(st.businesses).map(x => x.phone); ok(new Set(phones).size === phones.length, '17. No two businesses share a number', phones);
    const cphones = Object.values(st.customers).map(x => x.phone); ok(new Set(cphones).size === cphones.length, '18. No two customers share a number', cphones);
    return R;
  });
  out.forEach(r => console.log(r[0] + '  ' + r[1] + (r[2] ? '  — ' + r[2] : '')));
  console.log(`\n${out.filter(r => r[0] === 'PASS').length}/${out.length} rule tests passed`);
  await b.close();
})();
