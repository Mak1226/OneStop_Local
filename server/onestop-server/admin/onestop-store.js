// OneStop Local — shared data layer for the Customer app, Business app, Admin dashboard, Demo hub and QA dashboard.
// Storage: this browser's localStorage. Every OneStop Local tab or iframe on THIS device reads the same copy and is told about
// changes through storage events + BroadcastChannel. This is not cloud sync: other devices never see these changes.
// All writes go through OneStopStore.api.* (one function per business action, each validated and atomic), so the same calls
// can later be pointed at Supabase without touching the UI. See README.md and supabase/schema.sql.
(function () {
  if (window.OneStopStore) return;
  var KEY = 'onestop-local-v3', VERSION = 3, MIN = 6e4, HR = 36e5, DAY = 864e5;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var INR = function (n) { return '\u20B9' + Math.round(n || 0).toLocaleString('en-IN'); };
  var initials = function (n) { return String(n || '').split(/\s+/).filter(Boolean).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase(); };
  function dayStart(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function hourLabel(h) { return (h % 12 || 12) + ':00 ' + (h >= 12 ? 'PM' : 'AM'); }
  function hShort(h) { return (h % 12 || 12) + (h >= 12 ? ' PM' : ' AM'); }
  function fmtTime(ts) { var d = new Date(ts), h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); }
  function fmtDate(ts) { var x = new Date(ts); return x.getDate() + ' ' + MON[x.getMonth()] + ' ' + x.getFullYear(); }
  function fmtDay(ts) { var diff = Math.round((dayStart(ts) - dayStart(Date.now())) / DAY); if (diff === 0) return 'Today'; if (diff === 1) return 'Tomorrow'; if (diff === -1) return 'Yesterday'; var x = new Date(ts); return WD[x.getDay()] + ', ' + x.getDate() + ' ' + MON[x.getMonth()]; }
  function fmtWhen(ts) { return ts ? fmtDay(ts) + ', ' + fmtTime(ts) : ''; }
  function ago(ts) { var s = (Date.now() - ts) / 1000; if (s < 60) return 'Just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' hr ago'; if (s < 7 * 86400) return Math.floor(s / 86400) + 'd ago'; return fmtDate(ts); }
  function fmtDur(m) { if (m < 60) return m + ' min'; if (m < 1440) { var h = m / 60; return (h % 1 ? h.toFixed(1) : h) + ' hr'; } var d = Math.round(m / 1440); return d + (d > 1 ? ' days' : ' day'); }
  function hoursLabel(b) { var h = b.hrs || [9, 18, -1]; return hShort(h[0]) + ' \u2013 ' + hShort(h[1]) + (h[2] >= 0 ? ' \u00B7 closed ' + WD[h[2]] : ' \u00B7 all days'); }
  function isOpen(b, ts) { var h = b.hrs || [9, 18, -1], d = new Date(ts || Date.now()); return d.getDay() !== h[2] && d.getHours() >= h[0] && d.getHours() < h[1]; }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  var SVC_TYPES = ['service', 'multi'], PRD_TYPES = ['retail', 'food', 'multi'];
  var TYPES = [{ id: 'service', name: 'Service Provider' }, { id: 'retail', name: 'Retail Shop' }, { id: 'food', name: 'Food Business' }, { id: 'multi', name: 'Multi-category Business' }];
  var ACTIVE_B = ['pending', 'accepted', 'in_progress'], ACTIVE_O = ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery'];
  var TONES = { amber: ['#332d22', '#e3c287'], blue: ['#2b2741', '#d2cefd'], red: ['#3a2329', '#f2aaa8'], green: ['#1e2e25', '#9ad3ac'], slate: ['#292b31', '#b2b6ca'], teal: ['#2b2741', '#d2cefd'] };
  var STATUS = { pending: ['Pending', 'amber'], accepted: ['Accepted', 'blue'], rejected: ['Rejected', 'red'], in_progress: ['In progress', 'blue'], completed: ['Completed', 'green'], cancelled: ['Cancelled', 'slate'], preparing: ['Preparing', 'blue'], ready: ['Ready for pickup', 'teal'], out_for_delivery: ['Out for delivery', 'teal'] };
  function statusInfo(t) {
    var s = STATUS[t.status] || [t.status, 'slate'], label = s[0];
    if (t.status === 'cancelled' && t.cancelledBy === 'business') label = 'Rejected by shop';
    if (t.status === 'cancelled' && t.cancelledBy === 'admin') label = 'Cancelled by OneStop';
    var c = TONES[t.status === 'cancelled' && t.cancelledBy === 'business' ? 'red' : s[1]];
    return { label: label, bg: c[0], fg: c[1] };
  }
  function tone(name) { var c = TONES[name] || TONES.slate; return { bg: c[0], fg: c[1] }; }
  function flow(t) {
    if (t.kind === 'booking') return ['pending', 'accepted', 'in_progress', 'completed'];
    return t.fulfil === 'delivery' ? ['pending', 'accepted', 'preparing', 'out_for_delivery', 'completed'] : ['pending', 'accepted', 'preparing', 'ready', 'completed'];
  }
  function steps(t) {
    var f = flow(t), cur = f.indexOf(t.status), label = { pending: t.kind === 'booking' ? 'Booking requested' : 'Order placed', accepted: 'Accepted by ' + (t.kind === 'booking' ? 'provider' : 'shop'), in_progress: 'Work in progress', preparing: 'Preparing your order', ready: 'Ready for pickup', out_for_delivery: 'Out for delivery', completed: 'Completed' };
    var out = f.map(function (k, i) { return { key: k, label: label[k], at: t.hist[k] ? fmtWhen(t.hist[k]) : '', done: cur >= 0 ? i <= cur : !!t.hist[k], current: i === cur }; });
    if (t.status === 'rejected' || t.status === 'cancelled') { out = out.filter(function (s) { return t.hist[s.key]; }); out.push({ key: t.status, label: statusInfo(t).label + (t.reason ? ': ' + t.reason : ''), at: fmtWhen(t.hist[t.status]), done: true, current: true, bad: true }); }
    return out;
  }
  var NEXT_O = { pickup: { accepted: 'preparing', preparing: 'ready', ready: 'completed' }, delivery: { accepted: 'preparing', preparing: 'out_for_delivery', out_for_delivery: 'completed' } };
  var NEXT_LABEL = { preparing: 'Start preparing', ready: 'Mark ready for pickup', out_for_delivery: 'Mark out for delivery', completed: 'Mark completed' };

  var LOCS = [['nayasarai', 'Nayasarai', 0, 0], ['iim', 'IIM Ranchi Campus', 0.9, 0.5], ['prabandhan', 'Prabandhan Nagar', 1.3, -0.7], ['tupudana', 'Tupudana', -1.9, -1.1], ['hehal', 'Hehal', -0.7, 2.0], ['kathal', 'Kathal More', 1.7, 1.5]];
  var CATS = [['electrician', 'Electricians', 'service', 'lightning'], ['plumber', 'Plumbers', 'service', 'drop'], ['mobile', 'Mobile repair', 'service', 'device-mobile'], ['laptop', 'Laptop & computer repair', 'service', 'laptop'], ['appliance', 'Appliance repair', 'service', 'washing-machine'], ['vehicle', 'Bike & vehicle servicing', 'service', 'motorcycle'], ['salon', 'Salon & beauty', 'service', 'scissors'], ['home', 'Home maintenance', 'service', 'hammer'], ['tailor', 'Tailoring & alteration', 'service', 't-shirt'], ['cleaning', 'Cleaning services', 'service', 'broom'],
    ['grocery', 'Grocery', 'product', 'basket'], ['stationery', 'Stationery', 'product', 'pencil-simple'], ['electronics', 'Electronics & accessories', 'product', 'headphones'], ['food', 'Food & tiffin', 'product', 'bowl-food'], ['retail', 'General retail', 'product', 'storefront'], ['hardware', 'Hardware', 'product', 'wrench'], ['specialty', 'Local specialty', 'product', 'gift']];
  var LOGO_TONES = ['#423a6a', '#5d5294', '#3f424d', '#423e5d', '#262a60', '#595d6c'];
  var OLD_TONES = { '#123B66': '#423a6a', '#2563EB': '#5d5294', '#0F766E': '#3f424d', '#1E40AF': '#423e5d', '#0E7490': '#262a60', '#334155': '#595d6c' };

  var SEED_BIZ = [
    { id: 'sharma', name: 'Sharma Electricals', type: 'service', cat: 'electrician', loc: 'nayasarai', addr: 'Shop 12, Nayasarai Main Road', owner: 'Ramesh Sharma', phone: '9431012345', since: 2019, hrs: [9, 20, -1], plan: 'pro', q: 0.93, cap: 2, n: 22, desc: 'Licensed electricians for homes and hostels around Nayasarai. Fans, wiring, switchboards and inverters at listed prices.',
      svcs: [['Fan installation or repair', 199, 45], ['Switchboard & socket repair', 149, 30], ['Wiring fault diagnosis', 299, 60], ['Inverter / UPS installation', 499, 90], ['MCB / fuse replacement', 249, 45], ['Light fitting installation', 129, 30]] },
    { id: 'jpf', name: 'Jharkhand Power Fix', type: 'service', cat: 'electrician', loc: 'prabandhan', addr: '22 Market Lane, Prabandhan Nagar', owner: 'Sunil Mahto', phone: '9835120044', since: 2021, hrs: [10, 19, 0], plan: 'free', q: 0.82, cap: 1, n: 14, promo: 5, desc: 'Electrical repairs and installations. Same-day visits when booked before noon.',
      svcs: [['Fan installation or repair', 179, 45], ['Switchboard & socket repair', 129, 30], ['MCB / fuse replacement', 229, 45], ['Geyser installation', 399, 60]] },
    { id: 'fixit', name: 'FixIt Plumbing Works', type: 'service', cat: 'plumber', loc: 'tupudana', addr: 'Plot 4, Tupudana Industrial Area', owner: 'Imran Ansari', phone: '8210093347', since: 2019, hrs: [8, 19, -1], plan: 'free', q: 0.86, cap: 2, n: 16, desc: 'Plumbing repairs, leak fixing and tank cleaning. Plumbers carry common parts.',
      svcs: [['Tap or mixer repair', 149, 30], ['Pipe leak repair', 199, 45], ['Blocked drain cleaning', 349, 45], ['Toilet flush repair', 249, 30], ['Water tank cleaning', 599, 120]] },
    { id: 'rmc', name: 'Ranchi Mobile Clinic', type: 'service', cat: 'mobile', loc: 'nayasarai', addr: 'Nayasarai Chowk, opposite the ATM', owner: 'Faizan Ahmed', phone: '9905531210', since: 2017, hrs: [10, 21, -1], plan: 'premium', q: 0.9, cap: 3, n: 24, desc: 'Phone repairs while you wait. Parts are shown to you before fitting.',
      svcs: [['Screen replacement (Android)', 1200, 60], ['Battery replacement', 899, 40], ['Charging port repair', 349, 30], ['Software fix & data backup', 249, 45]] },
    { id: 'bytecare', name: 'ByteCare Laptop Services', type: 'service', cat: 'laptop', loc: 'prabandhan', addr: '1st floor, Prabandhan Nagar Market', owner: 'Abhishek Lakra', phone: '7004433120', since: 2020, hrs: [10, 20, 1], plan: 'free', q: 0.88, cap: 2, n: 12, desc: 'Laptop and desktop repair for students and offices. Your data stays on your machine.',
      svcs: [['Laptop service & cleaning', 699, 90], ['OS reinstall & setup', 499, 60], ['Keyboard replacement', 1499, 60], ['SSD upgrade (fitting only)', 399, 45], ['Virus removal', 349, 45]] },
    { id: 'cool', name: 'CoolCare AC & Fridge', type: 'service', cat: 'appliance', loc: 'kathal', addr: 'Kathal More Road, near the petrol pump', owner: 'Sanjay Gupta', phone: '9431188702', since: 2018, hrs: [9, 19, -1], plan: 'free', q: 0.87, cap: 2, n: 15, desc: 'Home appliance servicing with a 30-day repair warranty.',
      svcs: [['AC servicing (split)', 449, 60], ['Fridge repair visit', 299, 45], ['Washing machine repair visit', 299, 45], ['RO purifier service', 399, 45], ['AC gas refill', 2200, 90]] },
    { id: 'lalit', name: 'Lalit Auto Garage', type: 'service', cat: 'vehicle', loc: 'nayasarai', addr: 'Nayasarai Main Road, near the flyover', owner: 'Lalit Oraon', phone: '9835240091', since: 2015, hrs: [8, 20, 2], plan: 'free', q: 0.89, cap: 2, n: 16, desc: 'Two-wheeler servicing and small car care. Tells you which parts do not need replacing.',
      svcs: [['General service (bike or scooter)', 599, 120], ['Puncture repair', 80, 20], ['Engine oil change', 349, 30], ['Brake shoe replacement', 250, 30], ['Car wash (hatchback)', 299, 45]] },
    { id: 'glow', name: 'Glow Unisex Salon', type: 'service', cat: 'salon', loc: 'prabandhan', addr: 'Prabandhan Nagar Market, Shop 7', owner: 'Priya Singh', phone: '7004255318', since: 2020, hrs: [10, 21, -1], plan: 'pro', q: 0.9, cap: 3, n: 20, desc: 'Haircuts, grooming and skin care with booked slots, so there is no waiting.',
      svcs: [['Haircut (men)', 150, 30], ['Haircut (women)', 350, 45], ['Beard trim & styling', 80, 20], ['Clean-up facial', 599, 45], ['Hair spa', 799, 60]] },
    { id: 'silai', name: 'Silai Ghar Tailors', type: 'service', cat: 'tailor', loc: 'nayasarai', addr: 'Lane 6, Nayasarai', owner: 'Mohammad Salim', phone: '9934170266', since: 2011, hrs: [10, 20, 0], plan: 'free', q: 0.9, cap: 3, n: 10, desc: 'Alterations and stitching. Drop off at the shop or book a measurement visit.',
      svcs: [['Trouser hemming', 80, 1440], ['Shirt alteration', 120, 1440], ['Kurta stitching', 550, 4320], ['Blouse stitching', 450, 4320], ['Saree fall & pico', 150, 1440]] },
    { id: 'sparkle', name: 'Sparkle Home Cleaning', type: 'service', cat: 'cleaning', loc: 'hehal', addr: 'Hehal Chowk, above the pharmacy', owner: 'Rekha Toppo', phone: '8340556120', since: 2021, hrs: [8, 18, -1], plan: 'free', q: 0.85, cap: 2, n: 11, desc: 'Trained cleaning crews with their own equipment and supplies.',
      svcs: [['Bathroom deep cleaning', 499, 90], ['Kitchen deep cleaning', 899, 150], ['Sofa shampoo (5 seats)', 799, 120], ['Full home cleaning (2BHK)', 2499, 300]] },
    { id: 'handy', name: 'HandyHome Repairs', type: 'service', cat: 'home', loc: 'kathal', addr: 'Block B, Kathal More', owner: 'Prem Kachhap', phone: '7091230045', since: 2022, hrs: [9, 19, 0], plan: 'free', q: 0.86, cap: 2, n: 10, desc: 'Small home jobs: locks, furniture, mounting and fittings.',
      svcs: [['Door lock or hinge repair', 199, 30], ['Furniture assembly', 399, 60], ['Curtain rod installation', 149, 30], ['Wall drilling & mounting', 99, 20]] },
    { id: 'annapurna', name: 'Annapurna Kirana Store', type: 'retail', cat: 'grocery', loc: 'nayasarai', addr: 'Lane 3, Nayasarai Main Road', owner: 'Gopal Agarwal', phone: '9431277810', since: 2012, hrs: [7, 22, -1], plan: 'pro', q: 0.92, n: 24, dl: [20, 299], desc: 'Neighbourhood grocery with fresh milk and eggs every morning. Home delivery within 2 km.',
      prods: [['Whole wheat atta, 5 kg', 265, 290, 18, 'Staples'], ['Basmati rice, 1 kg', 145, 160, 25, 'Staples'], ['Toor dal, 1 kg', 168, 180, 20, 'Staples'], ['Sunflower oil, 1 L', 155, 170, 12, 'Staples'], ['Toned milk, 1 L', 68, 68, 30, 'Dairy'], ['Salted butter, 100 g', 58, 60, 15, 'Dairy'], ['Eggs, tray of 6', 48, 54, 20, 'Dairy'], ['Glucose biscuits, 800 g', 85, 90, 40, 'Snacks'], ['Detergent powder, 1 kg', 140, 150, 10, 'Household']] },
    { id: 'vidya', name: 'Vidya Stationers & Xerox', type: 'retail', cat: 'stationery', loc: 'iim', addr: 'Near IIM Ranchi gate 2', owner: 'Suresh Kumar', phone: '9431566021', since: 2014, hrs: [9, 21, -1], plan: 'free', q: 0.9, n: 18, desc: 'Notebooks, office supplies, printing and binding next to campus. Pickup only.',
      prods: [['A4 notebook, 200 pages', 60, 70, 50, 'Notebooks'], ['Ball pens, pack of 10', 50, 60, 40, 'Writing'], ['Highlighters, set of 5', 120, 150, 20, 'Writing'], ['Sticky notes, 3 x 3 in', 40, 45, 30, 'Office'], ['Scientific calculator', 650, 750, 6, 'Office'], ['A4 printout (per page)', 3, 3, 999, 'Print & bind'], ['Spiral binding', 40, 40, 200, 'Print & bind']] },
    { id: 'gadget', name: 'Gadget Point', type: 'multi', cat: 'electronics', loc: 'nayasarai', addr: 'Nayasarai Chowk, Shop 4', owner: 'Rahul Tirkey', phone: '8210266540', since: 2022, hrs: [11, 21, 1], plan: 'free', q: 0.85, cap: 2, n: 16, dl: [30, 999], desc: 'Phone accessories, chargers and audio. Screen guards fitted at the counter.',
      prods: [['USB-C fast charger, 20 W', 499, 799, 12, 'Chargers'], ['USB-C cable, 1 m', 149, 299, 30, 'Chargers'], ['Power bank, 10000 mAh', 999, 1499, 8, 'Chargers'], ['Wired earphones', 299, 499, 15, 'Audio'], ['Bluetooth speaker', 1299, 1999, 4, 'Audio'], ['Phone back cover', 199, 399, 25, 'Cases & glass'], ['Tempered glass', 149, 249, 40, 'Cases & glass']],
      svcs: [['Tempered glass fitting', 49, 10], ['Phone data transfer', 99, 20]] },
    { id: 'maa', name: 'Maa Ki Rasoi Tiffin', type: 'food', cat: 'food', loc: 'prabandhan', addr: 'House 18, Prabandhan Nagar', owner: 'Sushma Devi', phone: '9006143377', since: 2018, hrs: [11, 22, -1], plan: 'free', q: 0.9, n: 22, dl: [15, 0], desc: 'Home-style vegetarian meals and monthly tiffin plans, cooked fresh every day.',
      prods: [['Veg thali (lunch)', 90, 90, 30, 'Meals'], ['Rajma chawal', 80, 80, 25, 'Meals'], ['Paneer butter masala + 4 roti', 140, 140, 20, 'Meals'], ['Aloo paratha (2) with curd', 70, 70, 25, 'Breakfast'], ['Monthly tiffin, 30 lunches', 2400, 2700, 10, 'Plans']] },
    { id: 'hardware', name: 'Ranchi Hardware & Paints', type: 'retail', cat: 'hardware', loc: 'tupudana', addr: 'Tupudana Road, near the bus stop', owner: 'Vinod Jain', phone: '9835311802', since: 2009, hrs: [9, 20, 0], plan: 'free', q: 0.87, n: 12, dl: [40, 1499], desc: 'Electrical, plumbing and paint supplies for homes and contractors.',
      prods: [['LED bulb, 9 W', 99, 140, 60, 'Electricals'], ['Extension board, 4 sockets', 349, 450, 14, 'Electricals'], ['PVC insulation tape', 25, 30, 80, 'Electricals'], ['Wall paint, 1 L (white)', 320, 350, 22, 'Paints'], ['Brass water tap', 399, 499, 9, 'Plumbing'], ['Claw hammer', 250, 300, 7, 'Tools'], ['Wall plugs & screws set', 60, 75, 35, 'Tools']] },
    { id: 'dailymart', name: 'Daily Needs Mart', type: 'retail', cat: 'retail', loc: 'hehal', addr: 'Hehal Main Road', owner: 'Kiran Ekka', phone: '7004118840', since: 2023, hrs: [8, 21, -1], plan: 'free', q: 0.86, n: 12, dl: [25, 499], unverified: true, desc: 'Everyday household items at fair prices.',
      prods: [['Steel water bottle, 1 L', 349, 449, 16, 'Home'], ['Bath towel', 299, 399, 20, 'Home'], ['Storage box set of 3', 449, 599, 10, 'Home'], ['Umbrella', 399, 499, 12, 'Essentials'], ['LED torch', 249, 299, 15, 'Essentials'], ['Mosquito repellent refill', 99, 110, 40, 'Essentials']] },
    { id: 'crafts', name: 'Jharkhand Crafts Corner', type: 'retail', cat: 'specialty', loc: 'kathal', addr: 'Kathal More Road, Shop 3', owner: 'Anita Murmu', phone: '9801244567', since: 2016, hrs: [10, 20, 1], plan: 'free', q: 0.95, n: 9, dl: [50, 1999], desc: 'Handmade Dokra metalwork, Sohrai art and Tussar silk from Jharkhand artisans.',
      prods: [['Dokra brass figurine', 899, 999, 6, 'Dokra'], ['Sohrai painted coasters, set of 4', 349, 399, 14, 'Sohrai art'], ['Tussar silk stole', 1499, 1799, 5, 'Textiles'], ['Handloom cotton gamcha', 249, 299, 18, 'Textiles'], ['Bamboo pen stand', 199, 249, 12, 'Bamboo']] },
    { id: 'quickfix', name: 'QuickFix Mobiles', type: 'service', cat: 'mobile', loc: 'kathal', addr: 'Kathal More main road', owner: 'Ajay Kumar', phone: '7979011245', since: 2022, hrs: [10, 20, -1], plan: 'free', q: 0.55, cap: 1, n: 9, status: 'suspended', suspendReason: 'Repeated overcharging complaints', desc: 'Mobile repairs.',
      svcs: [['Screen replacement (Android)', 999, 60], ['Battery replacement', 699, 40]] },
    { id: 'bright', name: 'Bright Spark Electricals', type: 'service', cat: 'electrician', loc: 'hehal', addr: 'Hehal Road, near Nayasarai', owner: 'Manoj Prasad', phone: '9835077120', since: 2026, hrs: [10, 19, 0], plan: 'free', cap: 1, n: 0, status: 'pending', desc: 'New electrician service covering Hehal and Nayasarai.',
      svcs: [['Fan installation or repair', 189, 45], ['Switchboard & socket repair', 139, 30], ['Light fitting installation', 119, 30]] },
  ];
  var PEOPLE = [['Rohit Kumar', 'iim'], ['Megha Tiwari', 'nayasarai'], ['Arjun Prasad', 'iim'], ['Sneha Mishra', 'nayasarai'], ['Karan Jha', 'iim'], ['Pooja Rani', 'tupudana'], ['Ishaan Bose', 'iim'], ['Divya Sinha', 'nayasarai'], ['Tanvi Gupta', 'iim'], ['Nikhil Anand', 'iim'], ['Rahul Verma', 'prabandhan'], ['Ananya Das', 'iim'], ['Siddharth Nag', 'nayasarai'], ['Aman Singh', 'kathal'], ['Kavya Lal', 'iim'], ['Neha Kumari', 'nayasarai'], ['Prakash Das', 'iim'], ['Vivek Singh', 'nayasarai'], ['Sana Ali', 'iim'], ['Sunita Devi', 'tupudana'], ['Deepak Sahu', 'nayasarai'], ['Anil Gupta', 'prabandhan'], ['Priyanka Oraon', 'hehal'], ['Manish Toppo', 'hehal'], ['Ritu Kachhap', 'kathal'], ['Sourav Ghosh', 'prabandhan'], ['Farhan Khan', 'nayasarai'], ['Shalini Ekka', 'hehal'], ['Gaurav Mahto', 'tupudana']];
  var RV = {
    s5: ['Arrived on time and fixed it in one visit.', 'Charged exactly the listed price. Will book again.', 'Explained the problem before starting the work.', 'Neat work and cleaned up afterwards.', 'Quick response and polite staff.'],
    s4: ['Good work. Arrived a little late but called ahead.', 'Solid job, slightly pricier than I expected.', 'Fixed the issue, took longer than the estimate.'],
    s3: ['Work was fine but I had to follow up twice.', 'Average experience, the visit was delayed.'],
    p5: ['Fresh stock and quick delivery.', 'Exactly what I ordered, well packed.', 'Fair prices compared to the market.', 'Ready for pickup within 20 minutes.'],
    p4: ['Good quality. Delivery took a bit longer.', 'Most items were in stock, one was swapped after a call.'],
    p3: ['Order was correct but arrived late.', 'Packaging could be better.'],
    x2: ['Waited well past the promised time.', 'One item was missing and took a day to sort out.'],
  };
  var PROBLEMS = ['Not working since yesterday, please check.', 'Needs fixing before the weekend.', 'Please call before arriving.', 'Second time this month, want a proper fix.', 'Making a noise and stops intermittently.'];
  var ADDR = { iim: 'Hostel {n}, IIM Ranchi Campus', nayasarai: 'House {n}, Lane 4, Nayasarai', prabandhan: 'Flat {n}, Prabandhan Nagar', tupudana: 'House {n}, Tupudana Road', hehal: 'House {n}, Hehal', kathal: 'Flat {n}, Kathal More' };
  var FLAG = /(\b(?:\d[\s-]?){9}\d\b|https?:\/\/|www\.|\bidiot\b|\bstupid\b|\bscam\b|\bcheat(er)?\b)/i;

  function locXY(st, id) { var l = (st.localities || []).filter(function (x) { return x.id === id; })[0]; return l ? [l.x || 0, l.y || 0] : [0, 0]; }
  function distance(st, bizOrId, locId) {
    var b = typeof bizOrId === 'string' ? st.businesses[bizOrId] : bizOrId; if (!b) return 0;
    var a = locXY(st, b.loc), c = locXY(st, locId || st.session.loc || 'iim');
    return Math.round((Math.hypot(a[0] - c[0] + (b.dx || 0), a[1] - c[1] + (b.dy || 0)) + 0.3) * 10) / 10;
  }
  function E(msg) { return { ok: false, error: msg }; }
  function notify(d, to, text, ref) { d.notifications.unshift({ id: 'NT-' + d.seq.nt++, to: to, text: text, ref: ref || null, at: Date.now(), read: false }); if (d.notifications.length > 250) d.notifications.length = 250; }
  function ev(d, who, text) { d.events.unshift({ id: d.seq.ev++, at: Date.now(), who: who, text: text }); if (d.events.length > 150) d.events.length = 150; }
  function getTx(d, id) { return (String(id).indexOf('BK') === 0 ? d.bookings : d.orders).filter(function (t) { return t.id === id; })[0] || null; }
  function txAll(st) { return st.bookings.concat(st.orders); }
  function settle(d, t, at) { t.commissionPct = t.commissionPct != null ? t.commissionPct : d.settings.commissionPct; t.commission = Math.round(t.amount * t.commissionPct / 100); t.earning = t.amount - t.commission; }
  function pay(d, t, method, app, at, by) {
    var p = { id: 'PAY-' + d.seq.pay++, kind: t.kind, refId: t.id, bizId: t.bizId, custId: t.custId, amount: t.amount, method: method, app: app || null, status: 'success', at: at || Date.now(), simulated: true, by: by || 'customer', demo: !!t.demo };
    d.payments.unshift(p); t.payStatus = 'paid'; t.payMethod = method; t.paymentId = p.id; return p;
  }
  function refund(d, t, why) {
    if (t.payStatus !== 'paid') return;
    d.payments.unshift({ id: 'PAY-' + d.seq.pay++, kind: 'refund', refId: t.id, bizId: t.bizId, custId: t.custId, amount: -t.amount, method: t.payMethod, status: 'refunded', at: Date.now(), simulated: true, note: why || '' });
    t.payStatus = 'refunded';
  }
  function slotsFor(st, bizId, dayTs) {
    var b = st.businesses[bizId]; if (!b) return [];
    var d0 = dayStart(dayTs), wd = new Date(d0).getDay(), out = [];
    if (b.hrs[2] === wd) return [];
    for (var h = b.hrs[0]; h < b.hrs[1]; h++) {
      var ts = d0 + h * HR; if (ts < Date.now() + 30 * MIN) continue;
      var used = st.bookings.filter(function (x) { return x.bizId === bizId && x.when === ts && ACTIVE_B.indexOf(x.status) >= 0; }).length;
      out.push({ ts: ts, time: hourLabel(h), left: Math.max(0, (b.cap || 1) - used) });
    }
    return out;
  }
  function days(n) { var out = [], d0 = dayStart(Date.now()); for (var i = 0; i < (n || 7); i++) { var ts = d0 + i * DAY + 2 * HR, x = new Date(ts); out.push({ ts: dayStart(ts), label: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : WD[x.getDay()], sub: x.getDate() + ' ' + MON[x.getMonth()] }); } return out; }
  function canServe(b) { return SVC_TYPES.indexOf(b.type) >= 0; }
  function canSell(b) { return PRD_TYPES.indexOf(b.type) >= 0; }
  function cat(st, id) { return st.categories.filter(function (c) { return c.id === id; })[0] || { id: id, name: id, kind: 'service', icon: 'storefront' }; }
  function locName(st, id) { var l = st.localities.filter(function (x) { return x.id === id; })[0]; return l ? l.name : id; }
  function featured(b) { return b.plan === 'premium' || (b.promotedUntil && b.promotedUntil > Date.now()); }

  function bizStats(st, bizId) {
    var b = st.businesses[bizId], tx = txAll(st).filter(function (t) { return t.bizId === bizId; });
    var done = tx.filter(function (t) { return t.status === 'completed'; });
    var revs = st.reviews.filter(function (r) { return r.bizId === bizId && r.status === 'published'; });
    var custs = {}; done.forEach(function (t) { custs[t.custId] = (custs[t.custId] || 0) + 1; });
    var uniq = Object.keys(custs).length, rep = Object.keys(custs).filter(function (k) { return custs[k] > 1; }).length;
    var items = (b ? b.services.concat(b.products) : []).filter(function (x) { return x.on; }).map(function (x) { return x.price; });
    var disp = st.disputes.filter(function (x) { return x.bizId === bizId; });
    var rating = revs.length ? revs.reduce(function (a, r) { return a + r.stars; }, 0) / revs.length : 0;
    return { completed: done.length, rating: Math.round(rating * 10) / 10, reviews: revs.length, customers: uniq, repeatPct: uniq ? Math.round(rep / uniq * 100) : 0,
      onTimePct: done.length ? Math.round(done.filter(function (t) { return t.onTime; }).length / done.length * 100) : 0,
      lo: items.length ? Math.min.apply(null, items) : 0, hi: items.length ? Math.max.apply(null, items) : 0,
      complaints: disp.length, openComplaints: disp.filter(function (x) { return x.status === 'open'; }).length, resolvedComplaints: disp.filter(function (x) { return x.status === 'resolved'; }).length,
      demoShare: done.length ? Math.round(done.filter(function (t) { return t.demo; }).length / done.length * 100) : 0 };
  }
  function monthKeys(n) { var out = [], d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); for (var i = n - 1; i >= 0; i--) { var x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push({ y: x.getFullYear(), m: x.getMonth(), label: MON[x.getMonth()] }); } return out; }
  function monthly(list, n) {
    var keys = monthKeys(n || 6);
    return keys.map(function (k) { var rows = list.filter(function (t) { var d = new Date(t.hist.completed); return d.getFullYear() === k.y && d.getMonth() === k.m; });
      return { label: k.label, gmv: rows.reduce(function (a, t) { return a + amt(t); }, 0), commission: rows.reduce(function (a, t) { return a + (t.commission || 0); }, 0), earning: rows.reduce(function (a, t) { return a + (t.earning || 0); }, 0), count: rows.length }; });
  }
  function nrr(list) {
    var closed = list.filter(function (t) { return ['completed', 'rejected', 'cancelled'].indexOf(t.status) >= 0 && !(t.status === 'cancelled' && t.cancelledBy === 'customer'); });
    var ok = closed.filter(function (t) { return t.status === 'completed'; }).length;
    return { resolved: ok, valid: closed.length, pct: closed.length ? Math.round(ok / closed.length * 1000) / 10 : 0 };
  }
  function platform(st) {
    var all = txAll(st), done = all.filter(function (t) { return t.status === 'completed'; }), bz = Object.values(st.businesses);
    var subs = st.payments.filter(function (p) { return p.kind === 'subscription'; }).reduce(function (a, p) { return a + p.amount; }, 0);
    var promos = st.payments.filter(function (p) { return p.kind === 'promotion'; }).reduce(function (a, p) { return a + p.amount; }, 0);
    var commission = done.reduce(function (a, t) { return a + (t.commission || 0); }, 0), gmv = done.reduce(function (a, t) { return a + amt(t); }, 0);
    var byCat = {}; done.forEach(function (t) { var b = st.businesses[t.bizId]; if (b) byCat[b.cat] = (byCat[b.cat] || 0) + 1; });
    return { customers: Object.keys(st.customers).length, businesses: bz.length, verified: bz.filter(function (b) { return b.verified; }).length, pendingVerif: bz.filter(function (b) { return b.status === 'pending' || (b.status === 'live' && !b.verified); }).length,
      pendingApps: bz.filter(function (b) { return b.status === 'pending'; }).length, suspended: bz.filter(function (b) { return b.status === 'suspended'; }).length, live: bz.filter(function (b) { return b.status === 'live'; }).length,
      activeBookings: st.bookings.filter(function (t) { return ACTIVE_B.indexOf(t.status) >= 0; }).length, activeOrders: st.orders.filter(function (t) { return ACTIVE_O.indexOf(t.status) >= 0; }).length,
      completed: done.length, gmv: gmv, commission: commission, subs: subs, promos: promos, revenue: commission + subs + promos, bizEarnings: gmv - commission,
      complaints: st.disputes.filter(function (x) { return x.status === 'open'; }).length, complaintsTotal: st.disputes.length, nrr: nrr(all), monthly: monthly(done, 6),
      byCat: Object.keys(byCat).map(function (k) { return { id: k, name: cat(st, k).name, count: byCat[k] }; }).sort(function (a, b) { return b.count - a.count; }),
      stalled: all.filter(function (t) { return stalled(st, t); }).length };
  }
  function stalled(st, t) { return t.status === 'pending' && Date.now() - t.hist.pending > st.settings.stallMins * MIN; }
  function bizAnalytics(st, bizId) {
    var all = txAll(st).filter(function (t) { return t.bizId === bizId; }), done = all.filter(function (t) { return t.status === 'completed'; });
    var gross = done.reduce(function (a, t) { return a + amt(t); }, 0), comm = done.reduce(function (a, t) { return a + (t.commission || 0); }, 0);
    var closed = all.filter(function (t) { return ['completed', 'rejected', 'cancelled'].indexOf(t.status) >= 0 && t.cancelledBy !== 'customer'; });
    var top = {}; done.forEach(function (t) { (t.kind === 'booking' ? [{ name: t.svcName, qty: 1, price: t.amount }] : t.items).forEach(function (i) { top[i.name] = top[i.name] || { name: i.name, count: 0, value: 0 }; top[i.name].count += i.qty; top[i.name].value += i.price * i.qty; }); });
    var s = bizStats(st, bizId);
    return { transactions: all.length, completed: done.length, bookings: st.bookings.filter(function (t) { return t.bizId === bizId; }).length, orders: st.orders.filter(function (t) { return t.bizId === bizId; }).length,
      pending: all.filter(function (t) { return t.status === 'pending'; }).length, active: all.filter(function (t) { return ['pending', 'completed', 'rejected', 'cancelled'].indexOf(t.status) < 0; }).length,
      gross: gross, commission: comm, earnings: gross - comm, aov: done.length ? Math.round(gross / done.length) : 0, completionRate: closed.length ? Math.round(done.length / closed.length * 100) : 0,
      retention: s.repeatPct, customers: s.customers, rating: s.rating, reviews: s.reviews, monthly: monthly(done, 6), top: Object.values(top).sort(function (a, b) { return b.count - a.count; }).slice(0, 5),
      unpaid: done.filter(function (t) { return t.payStatus === 'unpaid'; }).length };
  }
  function bizCustomers(st, bizId) {
    var m = {};
    txAll(st).filter(function (t) { return t.bizId === bizId; }).forEach(function (t) {
      var c = m[t.custId] = m[t.custId] || { id: t.custId, name: t.custName, phone: (st.customers[t.custId] || {}).phone || '', bookings: 0, orders: 0, completed: 0, spent: 0, last: 0, reviews: [] };
      if (t.kind === 'booking') c.bookings++; else c.orders++;
      if (t.status === 'completed') { c.completed++; c.spent += t.amount; } c.last = Math.max(c.last, t.hist.pending);
    });
    st.reviews.forEach(function (r) { if (r.bizId === bizId && m[r.custId]) m[r.custId].reviews.push(r); });
    return Object.values(m).map(function (c) { c.repeat = c.completed > 1; return c; }).sort(function (a, b) { return b.last - a.last; });
  }
  function itemsOf(b) { return (b.services || []).map(function (s) { return Object.assign({ kind: 'service' }, s); }).concat((b.products || []).map(function (p) { return Object.assign({ kind: 'product' }, p); })); }
  function search(st, f) {
    f = f || {}; var loc = f.loc || st.session.loc || 'iim', q = String(f.q || '').toLowerCase().trim(), toks = q.split(/\s+/).filter(Boolean);
    var out = [];
    Object.values(st.businesses).forEach(function (b) {
      if (b.status !== 'live') return;
      var c = cat(st, b.cat), items = itemsOf(b).filter(function (i) { return i.on; }), score = 0, hits = [];
      if (toks.length) {
        var hay = (b.name + ' ' + c.name + ' ' + b.desc).toLowerCase();
        toks.forEach(function (tk) { if (b.name.toLowerCase().indexOf(tk) >= 0) score += 4; else if (c.name.toLowerCase().indexOf(tk) >= 0 || c.id.indexOf(tk) >= 0) score += 3; else if (hay.indexOf(tk) >= 0) score += 1; });
        items.forEach(function (i) { var n = (i.name + ' ' + (i.group || '')).toLowerCase(); if (toks.every(function (tk) { return n.indexOf(tk) >= 0; })) { hits.push(i); } else if (toks.some(function (tk) { return tk.length > 2 && n.indexOf(tk) >= 0; })) hits.push(i); });
        score += Math.min(hits.length, 3) * 2;
        if (!score) return;
      }
      if (f.kind && c.kind !== f.kind && !(f.kind === 'service' ? b.services.length : b.products.length)) return;
      if (f.cat && b.cat !== f.cat) return;
      var km = distance(st, b, loc), s = bizStats(st, b.id), open = isOpen(b);
      if (f.maxKm && km > f.maxKm) return;
      if (f.minRating && s.rating < f.minRating) return;
      var prices = (hits.length ? hits : items).map(function (i) { return i.price; });
      if (f.priceMax && !prices.some(function (p) { return p <= f.priceMax; })) return;
      if (f.priceMin && !prices.some(function (p) { return p >= f.priceMin; })) return;
      if (f.openNow && !open) return;
      if (f.available && (!b.accepting || !items.some(function (i) { return i.kind === 'service' || i.stock > 0; }))) return;
      var rel = score + (b.loc === loc ? 2.5 : 0) + (b.plan === 'premium' ? 1 : 0) + s.rating / 5 - km / 4;
      out.push({ id: b.id, biz: b, km: km, stats: s, open: open, hits: hits.slice(0, 3), rel: rel, near: b.loc === loc, featured: featured(b), cat: c });
    });
    var sort = f.sort || 'relevance';
    out.sort(function (a, b) { return sort === 'distance' ? a.km - b.km : sort === 'rating' ? (b.stats.rating - a.stats.rating || b.stats.reviews - a.stats.reviews) : b.rel - a.rel; });
    return out;
  }

  // ---------- seed ----------
  function seed() {
    var now = Date.now(), r = rng(20261031), pick = function (a) { return a[Math.floor(r() * a.length)]; };
    var d = { v: VERSION, epoch: now, rev: 0, seq: { bk: 1001, od: 5001, pay: 9001, rv: 3001, dsp: 701, nt: 1, ev: 1, biz: 1, cust: 1, sub: 1, item: 1, cat: 1, loc: 1 },
      settings: { commissionPct: 5, promoFee: 199, promoDays: 7, stallMins: 60, freeListings: 15,
        plans: [{ id: 'free', name: 'Free', price: 0, features: ['Digital storefront and Trust Passport', 'Up to 15 listings', 'Bookings, orders and payments', 'Basic dashboard'] },
          { id: 'pro', name: 'Pro', price: 499, features: ['Everything in Free', 'Unlimited listings', 'Monthly analytics and top sellers', 'Pro badge on your storefront'] },
          { id: 'premium', name: 'Premium', price: 1499, features: ['Everything in Pro', 'Featured on the customer home page', 'Ranked higher in your locality', 'Priority support'] }] },
      localities: LOCS.map(function (l) { return { id: l[0], name: l[1], city: 'Ranchi', x: l[2], y: l[3] }; }),
      categories: CATS.map(function (c) { return { id: c[0], name: c[1], kind: c[2], icon: c[3] }; }),
      businesses: {}, customers: {}, bookings: [], orders: [], payments: [], reviews: [], disputes: [], notifications: [], subscriptions: [], offers: [], events: [], reqs: {},
      session: { cust: null, biz: null, loc: 'iim' }, progress: {} };
    // Presentation build: start with no businesses, customers or transactions. Only the platform's settings,
    // plans, categories and localities are set up; everything else is created live in the apps.
    return d;
    // customers
    var pool = PEOPLE.map(function (p, i) { var id = 'c' + (i + 1), ph = '9' + String(800000000 + Math.floor(r() * 199999999)).slice(0, 9);
      d.customers[id] = { id: id, name: p[0], phone: ph, email: p[0].split(' ')[0].toLowerCase() + '@example.com', loc: p[1], addresses: [{ label: 'Home', text: ADDR[p[1]].replace('{n}', 1 + Math.floor(r() * 40)) }], favs: [], recent: [], status: 'active', joined: now - (30 + r() * 300) * DAY, notif: { updates: true, offers: false }, demo: true }; return id; });
    d.customers['c-aditi'] = { id: 'c-aditi', name: 'Aditi Verma', phone: '9876543210', email: 'aditi.verma@example.com', loc: 'iim', addresses: [{ label: 'Hostel', text: 'Room 214, Hostel B, IIM Ranchi Campus' }, { label: 'Home', text: 'Flat 3C, Green Residency, Nayasarai' }], favs: ['sharma', 'annapurna'], recent: ['rmc', 'vidya'], status: 'active', joined: now - 120 * DAY, notif: { updates: true, offers: true }, demo: true };
    // businesses
    SEED_BIZ.forEach(function (s, i) {
      var b = { id: s.id, name: s.name, type: s.type, cat: s.cat, loc: s.loc, address: s.addr, owner: s.owner, phone: s.phone, email: s.id + '@onestop.demo', since: s.since, hrs: s.hrs, cap: s.cap || 1, desc: s.desc,
        logo: null, ini: initials(s.name), tone: LOGO_TONES[i % LOGO_TONES.length], status: s.status || 'live', verified: !s.status && !s.unverified, verifiedAt: !s.status && !s.unverified ? now - (60 + r() * 200) * DAY : null,
        checks: s.status === 'pending' ? { identity: true, address: false, photos: false } : s.unverified ? { identity: true, address: true, photos: false } : { identity: true, address: true, photos: true },
        docs: { idType: 'Udyam registration', idNumber: 'UDYAM-JH-20-' + String(1000000 + Math.floor(r() * 8999999)) }, plan: s.plan, accepting: true,
        delivery: s.dl ? { on: true, fee: s.dl[0], freeOver: s.dl[1] } : { on: false, fee: 0, freeOver: 0 }, promotedUntil: s.promo ? now + s.promo * DAY : 0,
        warnings: s.id === 'quickfix' ? 2 : 0, suspendReason: s.suspendReason || '', rejectReason: '', notif: { requests: true, reviews: true, payments: true },
        createdAt: s.status === 'pending' ? now - 20 * HR : now - (200 + r() * 400) * DAY, submittedAt: s.status === 'pending' ? now - 20 * HR : null, dx: (r() - 0.5) * 0.5, dy: (r() - 0.5) * 0.5, demo: true, services: [], products: [] };
      (s.svcs || []).forEach(function (x, j) { b.services.push({ id: s.id + '-s' + (j + 1), name: x[0], price: x[1], dur: x[2], desc: '', cat: s.cat, on: true }); });
      (s.prods || []).forEach(function (x, j) { b.products.push({ id: s.id + '-p' + (j + 1), name: x[0], price: x[1], mrp: x[2], stock: x[3], group: x[4], desc: '', img: null, on: true }); });
      d.businesses[b.id] = b;
    });
    // illustrative transaction history
    Object.values(d.businesses).forEach(function (b) {
      var s = SEED_BIZ.filter(function (x) { return x.id === b.id; })[0], seen = [];
      for (var i = 0; i < s.n; i++) {
        var back = (1.5 + r() * 172) * DAY, ts = dayStart(now - back) + (b.hrs[0] + Math.floor(r() * Math.max(1, b.hrs[1] - b.hrs[0] - 2))) * HR;
        var cid = seen.length && r() < 0.38 ? pick(seen) : pick(pool); if (seen.indexOf(cid) < 0) seen.push(cid);
        var c = d.customers[cid], isB = b.services.length && (!b.products.length || r() < 0.3), roll = r();
        var status = roll < 0.05 ? 'cancelled' : roll < 0.09 ? (isB ? 'rejected' : 'cancelled') : 'completed', by = status === 'cancelled' ? (roll < 0.05 ? 'customer' : 'business') : null;
        var t;
        if (isB) { var sv = pick(b.services); t = { id: 'BK-' + d.seq.bk++, kind: 'booking', bizId: b.id, custId: cid, custName: c.name, svcId: sv.id, svcName: sv.name, price: sv.price, amount: sv.price, when: ts, slot: fmtTime(ts), dur: sv.dur, mode: b.cat === 'salon' || b.cat === 'tailor' || b.cat === 'mobile' ? 'shop' : 'home', address: c.addresses[0].text, problem: pick(PROBLEMS) }; }
        else { var its = [], k = 1 + Math.floor(r() * 3); for (var j = 0; j < k; j++) { var p = pick(b.products); if (!its.some(function (x) { return x.pid === p.id; })) its.push({ pid: p.id, name: p.name, price: p.price, qty: 1 + Math.floor(r() * 2) }); }
          var sub = its.reduce(function (a, x) { return a + x.price * x.qty; }, 0), dl = b.delivery.on && r() < 0.6, fee = dl && !(b.delivery.freeOver && sub >= b.delivery.freeOver) ? b.delivery.fee : 0;
          t = { id: 'OD-' + d.seq.od++, kind: 'order', bizId: b.id, custId: cid, custName: c.name, items: its, subtotal: sub, fee: fee, amount: sub + fee, fulfil: dl ? 'delivery' : 'pickup', address: dl ? c.addresses[0].text : '', note: '' }; }
        var created = isB ? ts - (2 + r() * 30) * HR : ts;
        Object.assign(t, { status: status, cancelledBy: by, reason: status === 'rejected' || by === 'business' ? 'Fully booked at that time' : by === 'customer' ? 'Plans changed' : '', hist: { pending: created }, payStatus: 'unpaid', payMethod: null, paymentId: null, commissionPct: null, commission: 0, earning: 0, onTime: null, reviewId: null, disputeId: null, reqId: null, demo: true });
        if (status !== 'cancelled' || by !== 'customer') t.hist.accepted = created + (5 + r() * 35) * MIN;
        if (status === 'rejected') { t.hist.rejected = t.hist.accepted; delete t.hist.accepted; }
        if (status === 'cancelled') t.hist.cancelled = (t.hist.accepted || created) + 10 * MIN;
        if (status === 'completed') {
          if (isB) { t.hist.in_progress = ts; t.hist.completed = ts + Math.min(t.dur, 600) * MIN; }
          else { t.hist.accepted = ts + 6 * MIN; t.hist.preparing = ts + 12 * MIN; t.hist[t.fulfil === 'delivery' ? 'out_for_delivery' : 'ready'] = ts + 35 * MIN; t.hist.completed = ts + 55 * MIN; }
          t.onTime = r() < s.q; settle(d, t);
          pay(d, t, r() < 0.6 ? 'upi' : 'cash', r() < 0.5 ? 'Google Pay' : 'PhonePe', t.hist.completed, 'customer');
          if (r() < 0.68) {
            var x = r(), stars = x < s.q * 0.72 ? 5 : x < s.q ? 4 : x < s.q + (1 - s.q) * 0.6 ? 3 : 2, key = stars === 2 ? 'x2' : (isB ? 's' : 'p') + stars;
            var rv = { id: 'RV-' + d.seq.rv++, bizId: b.id, custId: cid, name: c.name, refId: t.id, stars: stars, text: pick(RV[key]), status: 'published', at: t.hist.completed + (2 + r() * 20) * HR, reply: '', report: null, flag: '', demo: true };
            d.reviews.push(rv); t.reviewId = rv.id;
          }
        }
        (isB ? d.bookings : d.orders).push(t);
      }
    });
    // Aditi's own history
    function mine(kind, bizId, extra) {
      var b = d.businesses[bizId], ts = extra.ts, t;
      if (kind === 'booking') { var sv = b.services[extra.svc || 0]; t = { id: 'BK-' + d.seq.bk++, kind: 'booking', svcId: sv.id, svcName: sv.name, price: sv.price, amount: sv.price, when: ts, slot: fmtTime(ts), dur: sv.dur, mode: 'home', address: 'Room 214, Hostel B, IIM Ranchi Campus', problem: extra.problem || 'Ceiling fan makes a grinding noise.' }; }
      else { var its = extra.items.map(function (x) { var p = b.products[x[0]]; return { pid: p.id, name: p.name, price: p.price, qty: x[1] }; }), sub = its.reduce(function (a, x) { return a + x.price * x.qty; }, 0); t = { id: 'OD-' + d.seq.od++, kind: 'order', items: its, subtotal: sub, fee: 0, amount: sub, fulfil: 'pickup', address: '', note: '' }; }
      Object.assign(t, { bizId: bizId, custId: 'c-aditi', custName: 'Aditi Verma', status: 'completed', cancelledBy: null, reason: '', hist: { pending: ts - 20 * HR, accepted: ts - 19 * HR }, payStatus: 'unpaid', payMethod: null, paymentId: null, onTime: true, reviewId: null, disputeId: null, reqId: null, demo: true });
      if (kind === 'booking') { t.hist.in_progress = ts; t.hist.completed = ts + 45 * MIN; } else { t.hist.pending = ts; t.hist.accepted = ts + 5 * MIN; t.hist.preparing = ts + 10 * MIN; t.hist.ready = ts + 25 * MIN; t.hist.completed = ts + 40 * MIN; }
      settle(d, t); pay(d, t, 'upi', 'Google Pay', t.hist.completed); (kind === 'booking' ? d.bookings : d.orders).push(t); return t;
    }
    var ab = mine('booking', 'sharma', { ts: dayStart(now - 18 * DAY) + 11 * HR });
    var arv = { id: 'RV-' + d.seq.rv++, bizId: 'sharma', custId: 'c-aditi', name: 'Aditi Verma', refId: ab.id, stars: 5, text: 'Fixed the hostel fan in 30 minutes and charged the listed price.', status: 'published', at: ab.hist.completed + 3 * HR, reply: 'Thank you, Aditi.', report: null, flag: '', demo: true };
    d.reviews.push(arv); ab.reviewId = arv.id;
    mine('order', 'vidya', { ts: dayStart(now - 3 * DAY) + 15 * HR, items: [[0, 2], [1, 1]] });
    // live, in-flight demo transactions
    function nextSlot(bizId, skip) { for (var k = 0; k < 4; k++) { var sl = slotsFor(d, bizId, now + k * DAY).filter(function (x) { return x.left > 0; }); if (sl.length > (skip || 0)) return sl[skip || 0].ts; } return dayStart(now + DAY) + 12 * HR; }
    function live(kind, bizId, cid, status, extra) {
      var b = d.businesses[bizId], c = d.customers[cid], t;
      if (kind === 'booking') { var sv = b.services[extra.svc || 0]; t = { id: 'BK-' + d.seq.bk++, kind: 'booking', svcId: sv.id, svcName: sv.name, price: sv.price, amount: sv.price, when: extra.when, slot: fmtTime(extra.when), dur: sv.dur, mode: 'home', address: c.addresses[0].text, problem: extra.problem }; }
      else { var its = extra.items.map(function (x) { var p = b.products[x[0]]; p.stock -= x[1]; return { pid: p.id, name: p.name, price: p.price, qty: x[1] }; }), sub = its.reduce(function (a, x) { return a + x.price * x.qty; }, 0), fee = extra.fulfil === 'delivery' && !(b.delivery.freeOver && sub >= b.delivery.freeOver) ? b.delivery.fee : 0;
        t = { id: 'OD-' + d.seq.od++, kind: 'order', items: its, subtotal: sub, fee: fee, amount: sub + fee, fulfil: extra.fulfil, address: extra.fulfil === 'delivery' ? c.addresses[0].text : '', note: extra.note || '' }; }
      Object.assign(t, { bizId: bizId, custId: cid, custName: c.name, status: status, cancelledBy: null, reason: '', hist: { pending: now - (extra.age || 30) * MIN }, payStatus: 'unpaid', payMethod: null, paymentId: null, commissionPct: null, commission: 0, earning: 0, onTime: null, reviewId: null, disputeId: null, reqId: null, demo: true });
      var order = flow(t), at = t.hist.pending; for (var k = 1; k <= order.indexOf(status); k++) { at += 6 * MIN; t.hist[order[k]] = Math.min(at, now - MIN); }
      if (extra.prepaid) pay(d, t, 'upi', 'PhonePe', t.hist.pending);
      (kind === 'booking' ? d.bookings : d.orders).push(t); return t;
    }
    live('booking', 'sharma', 'c16', 'pending', { svc: 1, when: nextSlot('sharma', 2), problem: 'Bedroom switchboard sparks when switched on.', age: 12 });
    live('booking', 'sharma', 'c17', 'accepted', { svc: 0, when: nextSlot('sharma', 5), problem: 'Fan regulator is not working.', age: 140 });
    live('booking', 'cool', 'c10', 'in_progress', { svc: 0, when: dayStart(now) + Math.max(9, Math.min(18, new Date(now).getHours())) * HR, problem: 'AC not cooling well.', age: 300 });
    live('booking', 'jpf', 'c4', 'pending', { svc: 2, when: nextSlot('jpf', 1), problem: 'MCB trips whenever the geyser is switched on.', age: 95 });
    live('order', 'annapurna', 'c18', 'pending', { items: [[0, 1], [4, 2], [6, 1]], fulfil: 'delivery', prepaid: true, age: 8 });
    live('order', 'maa', 'c19', 'preparing', { items: [[0, 2]], fulfil: 'delivery', age: 25 });
    live('order', 'vidya', 'c5', 'ready', { items: [[5, 40], [6, 1]], fulfil: 'pickup', prepaid: true, age: 50, note: 'Print double-sided, file sent on WhatsApp' });
    // moderation queue
    var kav = d.bookings.filter(function (t) { return t.bizId === 'glow' && t.status === 'completed' && !t.reviewId; })[0];
    if (kav) { var kr = { id: 'RV-' + d.seq.rv++, bizId: 'glow', custId: kav.custId, name: kav.custName, refId: kav.id, stars: 2, text: 'Waited 25 minutes after my booked slot. The haircut itself was fine.', status: 'reported', at: now - 5 * HR, reply: '', report: { by: 'business', reason: 'Customer arrived 30 minutes late for the slot', at: now - 3 * HR }, flag: '', demo: true }; d.reviews.push(kr); kav.reviewId = kr.id; }
    var gad = d.orders.filter(function (t) { return t.bizId === 'gadget' && t.status === 'completed' && !t.reviewId; })[0];
    if (gad) { var gr = { id: 'RV-' + d.seq.rv++, bizId: 'gadget', custId: gad.custId, name: gad.custName, refId: gad.id, stars: 3, text: 'Call me on 9876501234 for cheaper chargers than this shop.', status: 'held', at: now - 2 * HR, reply: '', report: null, flag: 'Contains a phone number or link', demo: true }; d.reviews.push(gr); gad.reviewId = gr.id; }
    // disputes
    function dispute(bizId, status, reason, text, outcome) {
      var t = txAll(d).filter(function (x) { return x.bizId === bizId && x.status === 'completed' && !x.disputeId; })[0]; if (!t) return;
      var x = { id: 'DSP-' + d.seq.dsp++, refId: t.id, bizId: bizId, custId: t.custId, custName: t.custName, reason: reason, text: text, status: status, outcome: outcome || '', note: outcome ? 'Customer and business contacted; resolved by phone.' : '', at: status === 'open' ? now - 4 * HR : t.hist.completed + DAY, resolvedAt: status === 'resolved' ? t.hist.completed + 3 * DAY : null, demo: true };
      d.disputes.push(x); t.disputeId = x.id;
    }
    dispute('jpf', 'open', 'Charged more than the listed price', 'The listed price was \u20B9229 but I was asked to pay \u20B9350. No extra parts were used.');
    dispute('quickfix', 'resolved', 'Charged more than the listed price', 'Asked for \u20B9400 extra after the repair.', 'warning');
    dispute('quickfix', 'resolved', 'Problem not fixed', 'Screen flickers again after one day.', 'refund');
    dispute('quickfix', 'open', 'Charged more than the listed price', 'Quoted \u20B9699 for the battery, charged \u20B91,100.');
    // subscriptions and promotions (illustrative platform revenue)
    [['sharma', 'pro', 75], ['rmc', 'premium', 40], ['glow', 'pro', 20], ['annapurna', 'pro', 50]].forEach(function (x) {
      var plan = d.settings.plans.filter(function (p) { return p.id === x[1]; })[0], start = now - x[2] * DAY;
      d.subscriptions.push({ id: 'SUB-' + d.seq.sub++, bizId: x[0], plan: x[1], price: plan.price, start: start, status: 'active', demo: true });
      for (var t = start; t < now; t += 30 * DAY) d.payments.unshift({ id: 'PAY-' + d.seq.pay++, kind: 'subscription', refId: x[1], bizId: x[0], custId: null, amount: plan.price, method: 'upi', app: 'BHIM', status: 'success', at: t, simulated: true, by: 'business', demo: true });
    });
    d.payments.unshift({ id: 'PAY-' + d.seq.pay++, kind: 'promotion', refId: 'promo-7d', bizId: 'jpf', custId: null, amount: 199, method: 'upi', app: 'PhonePe', status: 'success', at: now - 2 * DAY, simulated: true, by: 'business', demo: true });
    d.payments.sort(function (a, b) { return b.at - a.at; });
    d.offers = [{ id: 'of1', bizId: 'annapurna', title: 'Free delivery over \u20B9299', text: 'Groceries delivered free in Nayasarai and IIM campus on orders above \u20B9299.' },
      { id: 'of2', bizId: 'gadget', title: 'Chargers up to 40% off', text: 'Fast chargers, cables and power banks below MRP this week.' },
      { id: 'of3', bizId: 'crafts', title: 'Handmade gifts from Jharkhand', text: 'Dokra, Sohrai and Tussar silk. Free delivery over \u20B91,999.' },
      { id: 'of4', bizId: 'maa', title: 'Monthly tiffin at \u20B92,400', text: '30 home-style lunches, \u20B9300 below the daily price.' }];
    d.bookings.sort(function (a, b) { return b.hist.pending - a.hist.pending; }); d.orders.sort(function (a, b) { return b.hist.pending - a.hist.pending; });
    d.reviews.sort(function (a, b) { return b.at - a.at; });
    ev(d, 'Customer', 'Vivek Singh placed an order at Annapurna Kirana Store');
    ev(d, 'Customer', 'Neha Kumari requested Switchboard & socket repair from Sharma Electricals');
    ev(d, 'Business', 'Bright Spark Electricals submitted a registration for review');
    d.events.forEach(function (e, i) { e.at = now - (i * 9 + 4) * MIN; });
    notify(d, 'admin', 'Bright Spark Electricals is waiting for approval.', 'bright');
    notify(d, 'b:sharma', 'New booking request from Neha Kumari.', d.bookings.filter(function (t) { return t.bizId === 'sharma' && t.status === 'pending'; })[0].id);
    notify(d, 'b:annapurna', 'New order from Vivek Singh.', null);
    notify(d, 'c:c-aditi', 'Your order at Vidya Stationers & Xerox is complete. Rate your purchase.', null);
    return d;
  }

  // ---------- persistence + sync ----------
  function load() { try { var raw = localStorage.getItem(KEY); if (!raw) return null; var s = JSON.parse(raw); if (!s || s.v !== VERSION) return null; Object.values(s.businesses || {}).forEach(function (b) { if (OLD_TONES[b.tone]) b.tone = OLD_TONES[b.tone]; }); return s; } catch (e) { return null; } }
  function persist(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { if (e && e.name === 'OneStopConflict') return 'conflict'; if (e && e.name === 'OneStopSaveFailed') return false; return e && /quota/i.test(String(e.name + e.message)) ? false : true; } }
  var SKEY = KEY + '-session-device';
  function deviceSession(s) { var x = null; try { x = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { x = null; }
    return x && x.epoch === s.epoch && x.session ? x.session : { cust: null, biz: null, loc: 'iim' }; }
  var loadShared = load, persistShared = persist;
  load = function () { var s = loadShared(); if (s) s.session = deviceSession(s); return s; };
  persist = function (s) {
    try { localStorage.setItem(SKEY, JSON.stringify({ epoch: s.epoch, session: s.session })); } catch (e) {}
    return persistShared(Object.assign({}, s, { session: { cust: null, biz: null, loc: 'iim' } }));
  };
  var state = load(); if (!state) { state = seed(); persist(state); }
  var listeners = [], bc = null;
  function emit() { listeners.slice().forEach(function (fn) { try { fn(state); } catch (e) { console.error(e); } }); }
  function sync() { var n = load(); if (n && (n.rev !== state.rev || n.epoch !== state.epoch)) { state = n; emit(); } }
  try { bc = new BroadcastChannel('onestop-local-v3'); bc.onmessage = sync; } catch (e) {}
  window.addEventListener('storage', function (e) { if (e.key === KEY) sync(); });
  // Atomic read-check-write against the latest saved copy. fn returns a result; {ok:false} aborts without writing.
  function act(fn) {
    for (var attempt = 0; ; attempt++) {
      var base = load() || state, draft = JSON.parse(JSON.stringify(base)), out;
      try { out = fn(draft) || { ok: true }; } catch (e) { console.error(e); out = E('Something went wrong: ' + e.message); }
      if (out.ok === false) { if (base.rev !== state.rev || base.epoch !== state.epoch) { state = base; emit(); } return out; }
      out.ok = true; draft.rev = (base.rev || 0) + 1;
      window.__oslExpect = true; var saved = persist(draft); window.__oslExpect = false;
      // Android: the other OneStop app saved after this one read the data. Read again and redo the change.
      if (saved === 'conflict') { if (attempt < 4) continue; return E('The other OneStop app was saving at the same moment. Please try again.'); }
      if (!saved) return E(window.__oslShared ? 'Could not save this change. Please try again.' : 'This browser\u2019s storage is full. Remove some product images or reset the demo data.');
      state = draft; if (bc) bc.postMessage(state.rev); emit(); return out;
    }
  }
  function me(d) { return d.customers[d.session.cust]; }
  function normPhone(p) { var x = String(p || '').replace(/\D/g, ''); if (x.length === 12 && x.indexOf('91') === 0) x = x.slice(2); else if (x.length === 11 && x[0] === '0') x = x.slice(1); return x; }
  function phoneOk(p) { return /^[6-9]\d{9}$/.test(normPhone(p)); }
  function amt(t) { return t.payStatus === 'refunded' ? 0 : t.amount; }
  function emailOk(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim()); }
  function intOk(n, min) { n = Number(n); return isFinite(n) && Math.floor(n) === n && n >= (min || 0); }

  var api = {
    // ----- customer -----
    signIn: function (p) { return act(function (d) {
      var name = String(p.name || '').trim(), phone = normPhone(p.phone);
      if (name.length < 2) return E('Enter your name.'); if (!phoneOk(phone)) return E('Enter a valid 10-digit mobile number.');
      var c = Object.values(d.customers).filter(function (x) { return x.phone === phone; })[0];
      if (c && c.name.trim().toLowerCase() !== name.toLowerCase()) return E('This mobile number is already registered to another customer. Use your own number, or enter the name on that account.');
      if (!c) { var id; do { id = 'CUS-' + (1000 + d.seq.cust++); } while (d.customers[id]); c = d.customers[id] = { id: id, name: name, phone: phone, email: '', loc: d.session.loc || 'iim', addresses: [], favs: [], recent: [], status: 'active', joined: Date.now(), notif: { updates: true, offers: true } }; ev(d, 'Customer', name + ' signed up'); }
      if (c.status === 'suspended') return E('This account is suspended. Contact OneStop Local support.');
      d.session.cust = c.id; d.session.loc = c.loc || d.session.loc; return { id: c.id }; }); },
    demoSignIn: function () { return act(function (d) { if (d.customers['c-aditi'].status === 'suspended') return E('This account is suspended.'); d.session.cust = 'c-aditi'; d.session.loc = 'iim'; }); },
    signOut: function () { return act(function (d) { d.session.cust = null; }); },
    setLocality: function (loc) { return act(function (d) { if (!d.localities.some(function (l) { return l.id === loc; })) return E('Unknown locality.'); d.session.loc = loc; var c = me(d); if (c) c.loc = loc; }); },
    updateProfile: function (p) { return act(function (d) { var c = me(d); if (!c) return E('Sign in first.');
      if (p.name != null && String(p.name).trim().length < 2) return E('Name must be at least 2 characters.');
      if (p.email && !emailOk(p.email)) return E('Enter a valid email address.');
      if (p.phone != null && !phoneOk(p.phone)) return E('Enter a valid 10-digit mobile number.');
      if (p.phone != null && Object.values(d.customers).some(function (x) { return x.id !== c.id && x.phone === normPhone(p.phone); })) return E('Another account already uses this mobile number.');
      ['name', 'email'].forEach(function (k) { if (p[k] != null) c[k] = String(p[k]).trim(); }); if (p.phone != null) c.phone = normPhone(p.phone); if (p.notif) c.notif = Object.assign({}, c.notif, p.notif); }); },
    addAddress: function (label, text) { return act(function (d) { var c = me(d); if (!c) return E('Sign in first.'); if (String(text || '').trim().length < 8) return E('Enter the full address (at least 8 characters).'); c.addresses.push({ label: String(label || 'Other').trim() || 'Other', text: String(text).trim() }); }); },
    removeAddress: function (i) { return act(function (d) { var c = me(d); if (!c || !c.addresses[i]) return E('Address not found.'); c.addresses.splice(i, 1); }); },
    toggleFav: function (bizId) { return act(function (d) { var c = me(d); if (!c) return E('Sign in to save favourites.'); var i = c.favs.indexOf(bizId); if (i >= 0) c.favs.splice(i, 1); else c.favs.unshift(bizId); return { fav: i < 0 }; }); },
    viewed: function (bizId) { return act(function (d) { var c = me(d); d.progress.viewedBiz = bizId; if (!c) return; c.recent = [bizId].concat(c.recent.filter(function (x) { return x !== bizId; })).slice(0, 8); }); },
    createBooking: function (p) { return act(function (d) {
      if (p.reqId && d.reqs[p.reqId]) return { id: d.reqs[p.reqId], duplicate: true };
      var c = me(d); if (!c) return E('Sign in to book.'); if (c.status === 'suspended') return E('Your account is suspended. You cannot make new bookings.');
      var b = d.businesses[p.bizId]; if (!b || b.status !== 'live') return E('This business is not accepting bookings right now.'); if (!b.accepting) return E(b.name + ' has paused new bookings.');
      var sv = b.services.filter(function (x) { return x.id === p.svcId && x.on; })[0]; if (!sv) return E('This service is no longer available.');
      var slot = slotsFor(d, b.id, p.when).filter(function (x) { return x.ts === p.when; })[0]; if (!slot) return E('Pick a date and time.'); if (slot.left <= 0) return E('That slot was just taken. Pick another time.');
      if (String(p.problem || '').trim().length < 10) return E('Describe the problem in at least 10 characters.');
      var mode = p.mode === 'shop' ? 'shop' : 'home'; if (mode === 'home' && String(p.address || '').trim().length < 8) return E('Add the full address for the home visit.');
      var t = { id: 'BK-' + d.seq.bk++, kind: 'booking', bizId: b.id, custId: c.id, custName: c.name, svcId: sv.id, svcName: sv.name, price: sv.price, amount: sv.price, when: p.when, slot: fmtTime(p.when), dur: sv.dur, mode: mode, address: mode === 'home' ? String(p.address).trim() : b.address, problem: String(p.problem).trim(),
        status: 'pending', cancelledBy: null, reason: '', hist: { pending: Date.now() }, payStatus: 'unpaid', payMethod: null, paymentId: null, commissionPct: d.settings.commissionPct, commission: 0, earning: 0, onTime: null, reviewId: null, disputeId: null, reqId: p.reqId || null };
      d.bookings.unshift(t); if (p.reqId) d.reqs[p.reqId] = t.id; d.progress.booked = t.id;
      notify(d, 'b:' + b.id, 'New booking request from ' + c.name + ': ' + sv.name + ', ' + fmtWhen(p.when) + '.', t.id);
      ev(d, 'Customer', c.name + ' requested ' + sv.name + ' from ' + b.name + ' (' + t.id + ')'); return { id: t.id }; }); },
    placeOrder: function (p) { return act(function (d) {
      if (p.reqId && d.reqs[p.reqId]) return { id: d.reqs[p.reqId], duplicate: true };
      var c = me(d); if (!c) return E('Sign in to place an order.'); if (c.status === 'suspended') return E('Your account is suspended. You cannot place new orders.');
      var b = d.businesses[p.bizId]; if (!b || b.status !== 'live') return E('This shop is not taking orders right now.'); if (!b.accepting) return E(b.name + ' has paused new orders.');
      if (!p.items || !p.items.length) return E('Your cart is empty.');
      var items = [], err = null, merged = {}, order = [];
      p.items.forEach(function (it) { if (!merged[it.pid]) { merged[it.pid] = Object.assign({}, it, { qty: 0 }); order.push(it.pid); } merged[it.pid].qty += Number(it.qty); });
      order.map(function (k) { return merged[k]; }).forEach(function (it) { var pr = b.products.filter(function (x) { return x.id === it.pid; })[0]; if (!pr || !pr.on) { err = err || (it.name || 'An item') + ' is no longer available.'; return; } if (!intOk(it.qty, 1)) { err = err || 'Invalid quantity.'; return; } if (pr.stock < it.qty) { err = err || (pr.stock ? 'Only ' + pr.stock + ' left of ' + pr.name + '.' : pr.name + ' just went out of stock.'); return; } items.push({ pid: pr.id, name: pr.name, price: pr.price, qty: it.qty }); });
      if (err) return E(err);
      var fulfil = p.fulfil === 'delivery' ? 'delivery' : 'pickup'; if (fulfil === 'delivery' && !b.delivery.on) return E(b.name + ' offers pickup only.');
      if (fulfil === 'delivery' && String(p.address || '').trim().length < 8) return E('Add a delivery address.');
      var method = p.payMethod === 'upi' ? 'upi' : p.payMethod === 'cod' ? 'cod' : null; if (!method) return E('Choose a payment method.');
      items.forEach(function (it) { b.products.filter(function (x) { return x.id === it.pid; })[0].stock -= it.qty; });
      var sub = items.reduce(function (a, x) { return a + x.price * x.qty; }, 0), fee = fulfil === 'delivery' && !(b.delivery.freeOver && sub >= b.delivery.freeOver) ? b.delivery.fee : 0;
      var t = { id: 'OD-' + d.seq.od++, kind: 'order', bizId: b.id, custId: c.id, custName: c.name, items: items, subtotal: sub, fee: fee, amount: sub + fee, fulfil: fulfil, address: fulfil === 'delivery' ? String(p.address).trim() : '', note: String(p.note || '').trim(),
        status: 'pending', cancelledBy: null, reason: '', hist: { pending: Date.now() }, payStatus: 'unpaid', payMethod: method, paymentId: null, commissionPct: d.settings.commissionPct, commission: 0, earning: 0, onTime: null, reviewId: null, disputeId: null, reqId: p.reqId || null };
      if (method === 'upi') pay(d, t, 'upi', p.upiApp || 'UPI', Date.now());
      d.orders.unshift(t); if (p.reqId) d.reqs[p.reqId] = t.id; d.progress.ordered = t.id;
      notify(d, 'b:' + b.id, 'New order from ' + c.name + ': ' + items.length + ' item' + (items.length > 1 ? 's' : '') + ', ' + INR(t.amount) + '.', t.id);
      ev(d, 'Customer', c.name + ' placed order ' + t.id + ' at ' + b.name + ' (' + INR(t.amount) + ')'); return { id: t.id }; }); },
    cancelByCustomer: function (id, reason) { return act(function (d) {
      var t = getTx(d, id), c = me(d); if (!t || !c || t.custId !== c.id) return E('Not found.');
      var okS = t.kind === 'booking' ? ['pending', 'accepted'] : ['pending']; if (okS.indexOf(t.status) < 0) return E('This ' + t.kind + ' can no longer be cancelled (' + statusInfo(t).label.toLowerCase() + ').');
      t.status = 'cancelled'; t.cancelledBy = 'customer'; t.reason = reason || 'Cancelled by customer'; t.hist.cancelled = Date.now();
      if (t.kind === 'order') restock(d, t); refund(d, t, 'Cancelled by customer');
      notify(d, 'b:' + t.bizId, c.name + ' cancelled ' + t.id + '.', t.id); ev(d, 'Customer', c.name + ' cancelled ' + t.id); }); },
    payBooking: function (id, method, app, by) { return act(function (d) {
      var t = getTx(d, id); if (!t || t.kind !== 'booking') return E('Booking not found.');
      if (t.status !== 'completed') return E('Payment opens once the job is marked completed.');
      if (t.payStatus === 'paid') return E('Already paid (' + (t.payMethod === 'upi' ? 'UPI' : 'cash') + '). No second charge was made.');
      if (by !== 'business') { var c = me(d); if (!c || c.id !== t.custId) return E('Sign in as the customer who booked.'); }
      var p = pay(d, t, method === 'cash' ? 'cash' : 'upi', app, Date.now(), by || 'customer');
      notify(d, 'b:' + t.bizId, (method === 'cash' ? 'Cash recorded for ' : 'UPI payment received for ') + t.id + ': ' + INR(t.amount) + ' (simulated).', t.id);
      if (by === 'business') notify(d, 'c:' + t.custId, 'Payment of ' + INR(t.amount) + ' recorded for ' + t.id + '.', t.id);
      ev(d, by === 'business' ? 'Business' : 'Customer', 'Payment ' + p.id + ' for ' + t.id + ' (' + INR(t.amount) + ', ' + p.method + ')'); return { paymentId: p.id }; }); },
    submitReview: function (p) { return act(function (d) {
      var c = me(d), t = getTx(d, p.refId); if (!c) return E('Sign in first.'); if (!t || t.custId !== c.id) return E('Only the customer on this transaction can review it.');
      if (t.status !== 'completed') return E('You can review once the ' + t.kind + ' is completed.');
      if (t.reviewId || d.reviews.some(function (r) { return r.refId === t.id; })) return E('You have already reviewed this ' + t.kind + '.');
      var stars = Number(p.stars); if (!(stars >= 1 && stars <= 5)) return E('Choose a star rating.');
      var text = String(p.text || '').trim(); if (text.length > 500) return E('Keep the review under 500 characters.');
      var flagged = FLAG.test(text), r = { id: 'RV-' + d.seq.rv++, bizId: t.bizId, custId: c.id, name: c.name, refId: t.id, stars: stars, text: text, status: flagged ? 'held' : 'published', at: Date.now(), reply: '', report: null, flag: flagged ? 'Contains a phone number, link or abusive word' : '' };
      d.reviews.unshift(r); t.reviewId = r.id; d.progress.reviewed = r.id;
      if (flagged) notify(d, 'admin', 'Review ' + r.id + ' for ' + d.businesses[t.bizId].name + ' was held for moderation.', r.id);
      else notify(d, 'b:' + t.bizId, c.name + ' left a ' + stars + '-star review.', r.id);
      ev(d, 'Customer', c.name + ' reviewed ' + d.businesses[t.bizId].name + ' (' + stars + '\u2605)'); return { id: r.id, held: flagged }; }); },
    raiseDispute: function (p) { return act(function (d) {
      var c = me(d), t = getTx(d, p.refId); if (!c || !t || t.custId !== c.id) return E('Not found.');
      if (t.disputeId && d.disputes.some(function (x) { return x.id === t.disputeId && x.status === 'open'; })) return E('You already have an open complaint for this ' + t.kind + '.');
      if (!p.reason) return E('Choose what went wrong.'); if (String(p.text || '').trim().length < 10) return E('Describe the problem in at least 10 characters.');
      var x = { id: 'DSP-' + d.seq.dsp++, refId: t.id, bizId: t.bizId, custId: c.id, custName: c.name, reason: p.reason, text: String(p.text).trim(), status: 'open', outcome: '', note: '', at: Date.now(), resolvedAt: null };
      d.disputes.unshift(x); t.disputeId = x.id; notify(d, 'admin', c.name + ' raised a complaint about ' + t.id + '.', x.id); notify(d, 'b:' + t.bizId, 'A customer raised a complaint about ' + t.id + '. OneStop Local will contact you.', t.id);
      ev(d, 'Customer', c.name + ' raised complaint ' + x.id + ' on ' + t.id); return { id: x.id }; }); },
    markRead: function (to) { return act(function (d) { var n = 0; d.notifications.forEach(function (x) { if (x.to === to && !x.read) { x.read = true; n++; } }); if (!n) return E('nothing'); }); },
    mark: function (k, v) { return act(function (d) { if (d.progress[k] === (v == null ? true : v)) return E('same'); d.progress[k] = v == null ? true : v; }); },

    // ----- business -----
    bizSignIn: function (bizId) { return act(function (d) { if (!d.businesses[bizId]) return E('Business not found.'); d.session.biz = bizId; }); },
    bizSignOut: function () { return act(function (d) { d.session.biz = null; }); },
    register: function (f) { return act(function (d) {
      var req = [['name', 'business name'], ['owner', 'owner name'], ['type', 'business type'], ['cat', 'category'], ['address', 'address'], ['loc', 'locality'], ['phone', 'contact number'], ['email', 'email'], ['desc', 'description']];
      for (var i = 0; i < req.length; i++) if (!String(f[req[i][0]] || '').trim()) return E('Enter the ' + req[i][1] + '.');
      if (!phoneOk(f.phone)) return E('Enter a valid 10-digit contact number.'); if (!emailOk(f.email)) return E('Enter a valid email address.');
      if (Object.values(d.businesses).some(function (b) { return b.phone === normPhone(f.phone); })) return E('This contact number is already registered to another business. Use a different number.');
      if (String(f.desc).trim().length < 20) return E('Describe the business in at least 20 characters.');
      var open = Number(f.open), close = Number(f.close); if (!(open >= 0 && close <= 24 && close > open)) return E('Closing time must be after opening time.');
      if (!TYPES.some(function (t) { return t.id === f.type; })) return E('Choose a business type.');
      if (!d.categories.some(function (c) { return c.id === f.cat; })) return E('Choose a category.');
      if (Object.values(d.businesses).some(function (b) { return b.name.toLowerCase() === String(f.name).trim().toLowerCase() && b.loc === f.loc; })) return E('A business with this name is already registered in this locality.');
      var id; do { id = 'BIZ-' + (1000 + d.seq.biz++); } while (d.businesses[id]);
      d.businesses[id] = { id: id, name: String(f.name).trim(), type: f.type, cat: f.cat, loc: f.loc, address: String(f.address).trim(), owner: String(f.owner).trim(), phone: normPhone(f.phone), email: String(f.email).trim(), since: new Date().getFullYear(), hrs: [open, close, f.offDay == null ? -1 : Number(f.offDay)], cap: 1, desc: String(f.desc).trim(),
        logo: f.logo || null, ini: initials(f.name), tone: LOGO_TONES[d.seq.biz % LOGO_TONES.length], status: 'pending', verified: false, verifiedAt: null, checks: { identity: false, address: false, photos: false }, docs: { idType: f.idType || 'Udyam registration', idNumber: String(f.idNumber || '').trim() }, plan: 'free', accepting: true,
        delivery: { on: !!f.delivery && PRD_TYPES.indexOf(f.type) >= 0, fee: 20, freeOver: 0 }, promotedUntil: 0, warnings: 0, suspendReason: '', rejectReason: '', notif: { requests: true, reviews: true, payments: true }, createdAt: Date.now(), submittedAt: Date.now(), dx: 0, dy: 0, services: [], products: [] };
      d.session.biz = id; d.progress.registered = id;
      notify(d, 'admin', d.businesses[id].name + ' registered and is waiting for approval.', id); ev(d, 'Business', d.businesses[id].name + ' registered (' + cat(d, f.cat).name + ', ' + locName(d, f.loc) + ')'); return { id: id }; }); },
    resubmit: function (bizId) { return act(function (d) { var b = d.businesses[bizId]; if (!b || b.status !== 'rejected') return E('Only rejected applications can be resubmitted.'); b.status = 'pending'; b.rejectReason = ''; b.submittedAt = Date.now(); notify(d, 'admin', b.name + ' resubmitted its application.', bizId); ev(d, 'Business', b.name + ' resubmitted its application'); }); },
    updateBiz: function (bizId, p) { return act(function (d) {
      var b = d.businesses[bizId]; if (!b) return E('Business not found.');
      if (p.name != null && String(p.name).trim().length < 2) return E('Enter the business name.'); if (p.phone != null && !phoneOk(p.phone)) return E('Enter a valid 10-digit contact number.');
      if (p.phone != null && Object.values(d.businesses).some(function (x) { return x.id !== bizId && x.phone === normPhone(p.phone); })) return E('This contact number is already registered to another business.');
      if (p.email != null && !emailOk(p.email)) return E('Enter a valid email address.');
      if (p.hrs && !(p.hrs[1] > p.hrs[0])) return E('Closing time must be after opening time.'); if (p.hrs && !(p.hrs[0] >= 0 && p.hrs[1] <= 24)) return E('Opening hours must fall between 12 AM and 12 midnight.'); if (p.cap != null && !intOk(p.cap, 1)) return E('Capacity must be at least 1.');
      if (p.delivery && p.delivery.fee != null && !intOk(p.delivery.fee, 0)) return E('Delivery fee must be a whole number.');
      ['name', 'owner', 'phone', 'email', 'address', 'desc', 'hrs', 'cap', 'accepting', 'logo', 'notif', 'docs'].forEach(function (k) { if (p[k] !== undefined) b[k] = typeof p[k] === 'string' ? p[k].trim() : p[k]; });
      if (p.delivery) b.delivery = Object.assign({}, b.delivery, p.delivery); if (p.name) b.ini = initials(p.name); if (p.phone != null) b.phone = normPhone(p.phone); }); },
    saveItem: function (bizId, kind, it) { return act(function (d) {
      var b = d.businesses[bizId]; if (!b) return E('Business not found.');
      if (kind === 'service' && !canServe(b)) return E('This business type does not offer services.'); if (kind === 'product' && !canSell(b)) return E('This business type does not sell products.');
      var name = String(it.name || '').trim(); if (name.length < 3) return E('Enter a name of at least 3 characters.');
      var price = Number(it.price); if (!intOk(price, 1)) return E('Enter a price in whole rupees (at least \u20B91).');
      var list = kind === 'service' ? b.services : b.products, ex = it.id ? list.filter(function (x) { return x.id === it.id; })[0] : null;
      if (it.id && !ex) return E('Item not found.');
      if (list.some(function (x) { return x.name.toLowerCase() === name.toLowerCase() && x.id !== it.id; })) return E('You already list "' + name + '".');
      if (!ex && b.plan === 'free' && b.services.length + b.products.length >= d.settings.freeListings) return E('The Free plan allows ' + d.settings.freeListings + ' listings. Upgrade to Pro for unlimited listings.');
      var rec = ex || { id: bizId + '-' + kind[0] + 'n' + d.seq.item++ };
      if (kind === 'service') { var dur = Number(it.dur); if (!intOk(dur, 5)) return E('Estimated time must be at least 5 minutes.'); Object.assign(rec, { name: name, price: price, dur: dur, desc: String(it.desc || '').trim(), cat: it.cat || b.cat, on: it.on !== false }); }
      else { if (it.stock === '' || it.stock == null) return E('Enter the stock quantity (0 or more).'); var stock = Number(it.stock), mrp = it.mrp === '' || it.mrp == null ? price : Number(it.mrp); if (!intOk(stock, 0)) return E('Stock must be a whole number (0 or more).'); if (!intOk(mrp, 1) || mrp < price) return E('MRP must be a whole number not below the price.');
        Object.assign(rec, { name: name, price: price, mrp: mrp, stock: stock, group: String(it.group || 'General').trim() || 'General', desc: String(it.desc || '').trim(), img: it.img === undefined ? (rec.img || null) : it.img, on: it.on !== false }); }
      if (!ex) list.push(rec); ev(d, 'Business', b.name + (ex ? ' updated ' : ' added ') + kind + ' "' + name + '"'); return { id: rec.id }; }); },
    renameGroup: function (bizId, from, to) { return act(function (d) { var b = d.businesses[bizId]; if (!b) return E('Business not found.'); to = String(to || '').trim(); if (to.length < 2) return E('Enter a category name.'); var n = 0; b.products.forEach(function (p) { if (p.group === from) { p.group = to; n++; } }); if (!n) return E('No products in that category.'); ev(d, 'Business', b.name + ' renamed product category ' + from + ' to ' + to); return { count: n }; }); },
    toggleItem: function (bizId, kind, id) { return act(function (d) { var b = d.businesses[bizId], it = b && (kind === 'service' ? b.services : b.products).filter(function (x) { return x.id === id; })[0]; if (!it) return E('Item not found.'); it.on = !it.on; return { on: it.on }; }); },
    deleteItem: function (bizId, kind, id) { return act(function (d) { var b = d.businesses[bizId]; if (!b) return E('Business not found.'); var list = kind === 'service' ? b.services : b.products, i = list.findIndex(function (x) { return x.id === id; }); if (i < 0) return E('Item not found.');
      if (kind === 'service' && d.bookings.some(function (t) { return t.svcId === id && ACTIVE_B.indexOf(t.status) >= 0; })) return E('This service has open bookings. Finish or cancel them first, or turn it off instead.');
      ev(d, 'Business', b.name + ' deleted ' + kind + ' "' + list[i].name + '"'); list.splice(i, 1); }); },
    respond: function (id, accept, reason) { return act(function (d) {
      var t = getTx(d, id); if (!t) return E('Not found.'); var b = d.businesses[t.bizId];
      if (t.status !== 'pending') return E('Already ' + (t.status === 'cancelled' ? 'cancelled' + ({ admin: ' by OneStop Local', customer: ' by the customer', business: '' })[t.cancelledBy || 'business'] : statusInfo(t).label.toLowerCase()) + '. Nothing was changed.');
      if (accept && b.status !== 'live') return E('Your business is ' + b.status + '. You cannot accept new requests.');
      if (accept && t.kind === 'booking' && t.when < Date.now()) return E('The requested time has passed. Decline it so the customer can book a new time.');
      if (!accept && String(reason || '').trim().length < 3) return E('Give the customer a reason.');
      if (accept) { t.status = 'accepted'; t.hist.accepted = Date.now(); d.progress.accepted = t.id; }
      else if (t.kind === 'booking') { t.status = 'rejected'; t.hist.rejected = Date.now(); t.reason = String(reason).trim(); }
      else { t.status = 'cancelled'; t.cancelledBy = 'business'; t.hist.cancelled = Date.now(); t.reason = String(reason).trim(); restock(d, t); refund(d, t, 'Rejected by shop'); }
      notify(d, 'c:' + t.custId, b.name + (accept ? ' accepted ' : ' declined ') + 'your ' + t.kind + ' ' + t.id + (accept ? '.' : ': ' + t.reason), t.id);
      ev(d, 'Business', b.name + (accept ? ' accepted ' : ' rejected ') + t.id); }); },
    advance: function (id, from) { return act(function (d) {
      var t = getTx(d, id); if (!t) return E('Not found.'); var b = d.businesses[t.bizId];
      if (from && t.status !== from) return E('This ' + t.kind + ' is already ' + statusInfo(t).label.toLowerCase() + '. Nothing was changed.');
      var to = t.kind === 'booking' ? ({ accepted: 'in_progress', in_progress: 'completed' })[t.status] : NEXT_O[t.fulfil][t.status];
      if (!to) return E('No next step from ' + statusInfo(t).label.toLowerCase() + '.');
      t.status = to; t.hist[to] = Date.now();
      if (to === 'completed') { settle(d, t); t.onTime = t.kind === 'booking' ? Date.now() <= t.when + (t.dur + 60) * MIN : Date.now() - t.hist.pending <= 3 * HR; if (t.kind === 'order' && t.payStatus !== 'paid') pay(d, t, 'cash', null, Date.now(), 'business'); d.progress.completed = t.id; }
      var msg = { in_progress: 'started work on', preparing: 'is preparing', ready: 'has your order ready for pickup:', out_for_delivery: 'sent out for delivery', completed: 'completed' }[to];
      notify(d, 'c:' + t.custId, b.name + ' ' + msg + ' ' + t.id + (to === 'completed' ? (t.kind === 'booking' && t.payStatus !== 'paid' ? '. Pay ' + INR(t.amount) + ' and rate the service.' : '. Rate your experience.') : '.'), t.id);
      ev(d, 'Business', b.name + ' moved ' + t.id + ' to ' + statusInfo(t).label.toLowerCase()); return { status: to }; }); },
    replyReview: function (id, text) { return act(function (d) { var r = d.reviews.filter(function (x) { return x.id === id; })[0]; if (!r) return E('Review not found.'); if (String(text || '').trim().length < 2) return E('Write a reply first.'); r.reply = String(text).trim(); }); },
    reportReview: function (id, reason, by) { return act(function (d) { var r = d.reviews.filter(function (x) { return x.id === id; })[0]; if (!r) return E('Review not found.'); if (r.status !== 'published') return E('This review is already ' + r.status + '.'); if (String(reason || '').trim().length < 5) return E('Say why this review should be checked.');
      r.status = 'reported'; r.report = { by: by || 'business', reason: String(reason).trim(), at: Date.now() }; notify(d, 'admin', 'Review ' + r.id + ' for ' + d.businesses[r.bizId].name + ' was reported.', r.id); ev(d, 'Business', d.businesses[r.bizId].name + ' reported review ' + r.id); }); },
    subscribe: function (bizId, planId, app) { return act(function (d) {
      var b = d.businesses[bizId], plan = d.settings.plans.filter(function (p) { return p.id === planId; })[0]; if (!b || !plan) return E('Plan not found.'); if (b.plan === planId) return E('You are already on ' + plan.name + '.');
      d.subscriptions.forEach(function (s) { if (s.bizId === bizId && s.status === 'active') s.status = 'ended'; });
      d.subscriptions.unshift({ id: 'SUB-' + d.seq.sub++, bizId: bizId, plan: planId, price: plan.price, start: Date.now(), status: 'active' }); b.plan = planId;
      if (plan.price > 0) d.payments.unshift({ id: 'PAY-' + d.seq.pay++, kind: 'subscription', refId: planId, bizId: bizId, custId: null, amount: plan.price, method: 'upi', app: app || 'UPI', status: 'success', at: Date.now(), simulated: true, by: 'business' });
      ev(d, 'Business', b.name + ' switched to the ' + plan.name + ' plan'); }); },
    promote: function (bizId, app) { return act(function (d) {
      var b = d.businesses[bizId]; if (!b) return E('Business not found.'); if (b.status !== 'live') return E('Only live businesses can be promoted.');
      b.promotedUntil = Math.max(Date.now(), b.promotedUntil || 0) + d.settings.promoDays * DAY;
      d.payments.unshift({ id: 'PAY-' + d.seq.pay++, kind: 'promotion', refId: 'promo-' + d.settings.promoDays + 'd', bizId: bizId, custId: null, amount: d.settings.promoFee, method: 'upi', app: app || 'UPI', status: 'success', at: Date.now(), simulated: true, by: 'business' });
      ev(d, 'Business', b.name + ' bought a ' + d.settings.promoDays + '-day promoted listing'); }); },

    // ----- admin -----
    approve: function (bizId) { return act(function (d) { var b = d.businesses[bizId]; if (!b) return E('Not found.'); if (b.status !== 'pending') return E('This application is ' + b.status + '.'); b.status = 'live'; b.approvedAt = Date.now(); d.progress.approved = bizId;
      notify(d, 'b:' + bizId, 'Your business is approved and now visible to customers.', bizId); ev(d, 'Admin', 'Approved ' + b.name); }); },
    reject: function (bizId, reason) { return act(function (d) { var b = d.businesses[bizId]; if (!b || b.status !== 'pending') return E('Only pending applications can be rejected.'); if (String(reason || '').trim().length < 5) return E('Give the business a reason.');
      b.status = 'rejected'; b.rejectReason = String(reason).trim(); notify(d, 'b:' + bizId, 'Your application was not approved: ' + b.rejectReason, bizId); ev(d, 'Admin', 'Rejected ' + b.name + ': ' + b.rejectReason); }); },
    setCheck: function (bizId, key, val) { return act(function (d) { var b = d.businesses[bizId]; if (!b) return E('Not found.'); b.checks[key] = !!val; if (!val && b.verified) { b.verified = false; b.verifiedAt = null; } }); },
    verify: function (bizId) { return act(function (d) { var b = d.businesses[bizId]; if (!b) return E('Not found.'); var miss = Object.keys(b.checks).filter(function (k) { return !b.checks[k]; }); if (miss.length) return E('Complete these checks first: ' + miss.join(', ') + '.');
      b.verified = true; b.verifiedAt = Date.now(); notify(d, 'b:' + bizId, 'Your business is now verified. The badge appears on your storefront.', bizId); ev(d, 'Admin', 'Verified ' + b.name); }); },
    suspend: function (bizId, reason) { return act(function (d) { var b = d.businesses[bizId]; if (!b) return E('Not found.'); if (b.status !== 'live') return E('Only live businesses can be suspended.'); if (String(reason || '').trim().length < 5) return E('Give a reason for the suspension.');
      b.status = 'suspended'; b.suspendReason = String(reason).trim(); b.suspendedAt = Date.now(); var n = 0;
      txAll(d).forEach(function (t) { if (t.bizId === bizId && t.status === 'pending') { t.status = 'cancelled'; t.cancelledBy = 'admin'; t.reason = 'Business suspended'; t.hist.cancelled = Date.now(); if (t.kind === 'order') restock(d, t); refund(d, t, 'Business suspended'); notify(d, 'c:' + t.custId, t.id + ' was cancelled because ' + b.name + ' is suspended.' + (t.payStatus === 'refunded' ? ' Your payment was refunded (simulated).' : ''), t.id); n++; } });
      notify(d, 'b:' + bizId, 'Your business has been suspended: ' + b.suspendReason, bizId); ev(d, 'Admin', 'Suspended ' + b.name + (n ? ' and cancelled ' + n + ' pending request' + (n > 1 ? 's' : '') : '')); return { cancelled: n }; }); },
    reactivate: function (bizId) { return act(function (d) { var b = d.businesses[bizId]; if (!b || b.status !== 'suspended') return E('Only suspended businesses can be reactivated.'); b.status = 'live'; b.suspendReason = ''; notify(d, 'b:' + bizId, 'Your business has been reactivated.', bizId); ev(d, 'Admin', 'Reactivated ' + b.name); }); },
    setCustomerStatus: function (custId, suspended, reason) { return act(function (d) { var c = d.customers[custId]; if (!c) return E('Customer not found.'); if (suspended && String(reason || '').trim().length < 5) return E('Give a reason.');
      if (suspended === (c.status === 'suspended')) return E('This customer is already ' + c.status + '.');
      c.status = suspended ? 'suspended' : 'active'; c.suspendReason = suspended ? String(reason).trim() : ''; if (suspended && d.session.cust === custId) d.session.cust = null; var n = 0;
      if (suspended) txAll(d).forEach(function (t) { if (t.custId === custId && t.status === 'pending') { t.status = 'cancelled'; t.cancelledBy = 'admin'; t.reason = 'Customer account suspended'; t.hist.cancelled = Date.now(); if (t.kind === 'order') restock(d, t); refund(d, t, 'Customer suspended'); notify(d, 'b:' + t.bizId, t.id + ' was cancelled by OneStop Local because the customer account was suspended.', t.id); n++; } });
      ev(d, 'Admin', (suspended ? 'Suspended' : 'Reactivated') + ' customer ' + c.name + (n ? ' and cancelled ' + n + ' pending request' + (n > 1 ? 's' : '') : '')); return { cancelled: n }; }); },
    adminCancel: function (id, expect, reason) { return act(function (d) {
      var t = getTx(d, id); if (!t) return E('Not found.');
      if (t.status !== expect) return E(t.id + ' is now ' + statusInfo(t).label.toLowerCase() + ' (it changed after you opened it). Nothing was cancelled.');
      if (['completed', 'rejected', 'cancelled'].indexOf(t.status) >= 0) return E('Already closed.'); if (String(reason || '').trim().length < 5) return E('Give a reason.');
      t.status = 'cancelled'; t.cancelledBy = 'admin'; t.reason = String(reason).trim(); t.hist.cancelled = Date.now(); if (t.kind === 'order') restock(d, t); refund(d, t, 'Cancelled by OneStop Local');
      notify(d, 'c:' + t.custId, t.id + ' was cancelled by OneStop Local: ' + t.reason + (t.payStatus === 'refunded' ? ' Refund issued (simulated).' : ''), t.id); notify(d, 'b:' + t.bizId, t.id + ' was cancelled by OneStop Local: ' + t.reason, t.id); ev(d, 'Admin', 'Cancelled ' + t.id + ': ' + t.reason); }); },
    moderate: function (id, keep, note) { return act(function (d) { var r = d.reviews.filter(function (x) { return x.id === id; })[0]; if (!r) return E('Review not found.'); if (['reported', 'held'].indexOf(r.status) < 0) return E('This review is not waiting for moderation.');
      r.status = keep ? 'published' : 'removed'; r.modNote = note || ''; r.moderatedAt = Date.now(); d.progress.moderated = id; if (!keep) notify(d, 'c:' + r.custId, 'Your review of ' + d.businesses[r.bizId].name + ' was removed for breaking review guidelines.', r.id);
      ev(d, 'Admin', (keep ? 'Kept' : 'Removed') + ' review ' + r.id + ' (' + d.businesses[r.bizId].name + ')'); }); },
    resolveDispute: function (id, outcome, note) { return act(function (d) { var x = d.disputes.filter(function (y) { return y.id === id; })[0]; if (!x) return E('Complaint not found.'); if (x.status !== 'open') return E('Already resolved.');
      if (['refund', 'warning', 'no_action'].indexOf(outcome) < 0) return E('Choose an outcome.'); if (String(note || '').trim().length < 5) return E('Add a resolution note.');
      var t = getTx(d, x.refId); if (outcome === 'refund' && (!t || t.payStatus !== 'paid')) return E('Nothing has been paid on ' + x.refId + (t && t.payStatus === 'refunded' ? ' (already refunded)' : '') + ', so there is nothing to refund. Choose another outcome.');
      x.status = 'resolved'; x.outcome = outcome; x.note = String(note).trim(); x.resolvedAt = Date.now();
      if (outcome === 'refund' && t) { refund(d, t, 'Complaint ' + id); if (t.status === 'completed') { t.commission = 0; t.earning = 0; t.refundedAt = Date.now(); } } if (outcome === 'warning') d.businesses[x.bizId].warnings++;
      notify(d, 'c:' + x.custId, 'Your complaint ' + id + ' was resolved: ' + x.note, x.refId); notify(d, 'b:' + x.bizId, 'Complaint ' + id + ' resolved (' + outcome.replace('_', ' ') + ').', x.refId); ev(d, 'Admin', 'Resolved ' + id + ' (' + outcome.replace('_', ' ') + ')'); }); },
    setCommission: function (pct) { return act(function (d) { if (pct === '' || pct == null) return E('Enter a commission rate.'); var n = Number(pct); if (!isFinite(n) || n < 0 || n > 30) return E('Commission must be between 0% and 30%.'); n = Math.round(n * 10) / 10; if (n === d.settings.commissionPct) return E('Commission is already ' + n + '%.'); var old = d.settings.commissionPct; d.settings.commissionPct = n; ev(d, 'Admin', 'Changed commission from ' + old + '% to ' + n + '% (applies to bookings and orders placed from now)'); }); },
    setPlanPrice: function (planId, price) { return act(function (d) { var p = d.settings.plans.filter(function (x) { return x.id === planId; })[0]; if (!p) return E('Plan not found.'); if (price === '' || price == null || !intOk(Number(price), 0)) return E('Enter a whole-rupee price.'); if (planId === 'free' && Number(price) !== 0) return E('The Free plan stays at \u20B90.'); p.price = Number(price); ev(d, 'Admin', p.name + ' plan price set to ' + INR(p.price) + '/month'); }); },
    saveCategory: function (c) { return act(function (d) { var name = String(c.name || '').trim(); if (name.length < 3) return E('Enter a category name.'); if (['service', 'product'].indexOf(c.kind) < 0) return E('Choose services or products.');
      if (d.categories.some(function (x) { return x.name.toLowerCase() === name.toLowerCase() && x.id !== c.id; })) return E('That category already exists.');
      if (c.id) { var ex = d.categories.filter(function (x) { return x.id === c.id; })[0]; if (!ex) return E('Not found.'); ex.name = name; ex.kind = c.kind; if (c.icon) ex.icon = c.icon; ev(d, 'Admin', 'Renamed category to ' + name); return { id: ex.id }; }
      var id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cat' + d.seq.cat++; if (d.categories.some(function (x) { return x.id === id; })) id += '-' + d.seq.cat++;
      d.categories.push({ id: id, name: name, kind: c.kind, icon: c.icon || (c.kind === 'service' ? 'wrench' : 'storefront') }); ev(d, 'Admin', 'Added category ' + name); return { id: id }; }); },
    deleteCategory: function (id) { return act(function (d) { var n = Object.values(d.businesses).filter(function (b) { return b.cat === id; }).length; if (n) return E(n + ' business' + (n > 1 ? 'es use' : ' uses') + ' this category. Move them first.'); var i = d.categories.findIndex(function (x) { return x.id === id; }); if (i < 0) return E('Not found.'); ev(d, 'Admin', 'Deleted category ' + d.categories[i].name); d.categories.splice(i, 1); }); },
    saveLocality: function (l) { return act(function (d) { var name = String(l.name || '').trim(); if (name.length < 3) return E('Enter a locality name.'); if (d.localities.some(function (x) { return x.name.toLowerCase() === name.toLowerCase() && x.id !== l.id; })) return E('That locality already exists.');
      if (l.id) { var ex = d.localities.filter(function (x) { return x.id === l.id; })[0]; if (!ex) return E('Not found.'); ex.name = name; return { id: ex.id }; }
      var id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + d.seq.loc++; d.localities.push({ id: id, name: name, city: 'Ranchi', x: Number(l.x) || 0, y: Number(l.y) || 0 }); ev(d, 'Admin', 'Added locality ' + name); return { id: id }; }); },
    deleteLocality: function (id) { return act(function (d) { var n = Object.values(d.businesses).filter(function (b) { return b.loc === id; }).length; if (n) return E(n + ' business' + (n > 1 ? 'es are' : ' is') + ' in this locality. Move them first.'); if (d.localities.length <= 1) return E('Keep at least one locality.'); var i = d.localities.findIndex(function (x) { return x.id === id; }); if (i < 0) return E('Not found.'); ev(d, 'Admin', 'Deleted locality ' + d.localities[i].name); d.localities.splice(i, 1); var fb = d.localities.some(function (l) { return l.id === 'iim'; }) ? 'iim' : d.localities[0].id; Object.values(d.customers).forEach(function (c) { if (c.loc === id) c.loc = fb; }); if (d.session.loc === id) d.session.loc = fb; }); },
    setBizPlan: function (bizId, planId) { return act(function (d) { var b = d.businesses[bizId]; if (!b || !d.settings.plans.some(function (p) { return p.id === planId; })) return E('Not found.'); if (b.plan === planId) return E('Already on that plan.'); d.subscriptions.forEach(function (s) { if (s.bizId === bizId && s.status === 'active') s.status = 'ended'; }); d.subscriptions.unshift({ id: 'SUB-' + d.seq.sub++, bizId: bizId, plan: planId, price: 0, start: Date.now(), status: 'active', comp: true }); b.plan = planId; ev(d, 'Admin', 'Moved ' + b.name + ' to ' + planId + ' (complimentary)'); }); },
  };
  function restock(d, t) { var b = d.businesses[t.bizId]; (t.items || []).forEach(function (it) { var p = b.products.filter(function (x) { return x.id === it.pid; })[0]; if (p) p.stock += it.qty; }); }

  window.OneStopStore = {
    KEY: KEY, VERSION: VERSION, backend: 'OneStop Local.', TYPES: TYPES, STATUS: STATUS, NEXT_LABEL: NEXT_LABEL, NEXT_O: NEXT_O, ACTIVE_B: ACTIVE_B, ACTIVE_O: ACTIVE_O,
    get: function () { return state; },
    subscribe: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    reset: function () { var prev = state.epoch; state = seed(); if (state.epoch === prev) state.epoch++; persist(state); if (bc) bc.postMessage('reset'); emit(); },
    api: api, INR: INR, initials: initials, fmtTime: fmtTime, fmtDay: fmtDay, fmtWhen: fmtWhen, fmtDate: fmtDate, ago: ago, fmtDur: fmtDur, hoursLabel: hoursLabel, isOpen: isOpen, dayStart: dayStart, hourLabel: hourLabel, hShort: hShort, WD: WD, MON: MON,
    statusInfo: statusInfo, tone: tone, steps: steps, flow: flow, slotsFor: slotsFor, days: days, distance: distance, search: search, bizStats: bizStats, bizAnalytics: bizAnalytics, bizCustomers: bizCustomers, platform: platform, nrr: nrr, stalled: stalled,
    txAll: txAll, getTx: getTx, cat: cat, locName: locName, canServe: canServe, canSell: canSell, featured: featured, itemsOf: itemsOf, FLAG: FLAG,
    sizeKB: function () { try { return Math.round((localStorage.getItem(KEY) || '').length / 1024); } catch (e) { return 0; } },
  };
})();
