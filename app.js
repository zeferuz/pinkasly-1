'use strict';

/* =========================================================
   TAX CONFIG (2026) - sources: Israel Tax Authority / Kol-Zchut /
   National Insurance Institute / gov.il. Update yearly.
   ========================================================= */
const TAX = {
    year: 2026,
    corpRate: 0.23,
    brackets: [[84120, .10], [120720, .14], [228000, .20], [301200, .31], [560280, .35], [721560, .47], [Infinity, .50]], // annual ceilings; top rate includes surtax
    creditPointYear: 2904,
    ni: { lowCeil: 7703, maxIncome: 51910, minIncome: 3442, niLow: .0447, niHigh: .1283, hLow: .0323, hHigh: .0517 },
    niDeductShare: .52
};
/* allocation-number threshold (before VAT) for tax invoices */
function allocThreshold(dateStr) {
    if (dateStr >= '2026-06-01') return 5000;
    if (dateStr >= '2026-01-01') return 10000;
    return 20000;
}

const PAY_METHODS = ['מזומן', 'העברה בנקאית', 'כרטיס אשראי', 'צ׳ק', 'ביט / פיי בוקס', 'אחר'];
const CATEGORIES = ['כללי', 'רכב ודלק', 'תקשורת', 'משרד וציוד', 'שיווק ופרסום', 'שכירות ואחזקה', 'ביטוח', 'שירותים מקצועיים', 'קניית סחורה', 'נכסים קבועים', 'נסיעות ואירוח', 'אחר'];
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

const DOC_KINDS = {
    invoice:         { title: 'חשבונית מס', tx: 'הכנסה', vat: true },
    invoice_receipt: { title: 'חשבונית מס קבלה', tx: 'הכנסה', vat: true, paid: true },
    receipt:         { title: 'קבלה', payment: true },
    credit:          { title: 'חשבונית מס זיכוי', tx: 'זיכוי', vat: true },
    deal:            { title: 'חשבונית עסקה', tx: 'הכנסה' },
    quote:           { title: 'הצעת מחיר', noTx: true, vat: true }
};

/* =========================================================
   STATE & STORAGE
   ========================================================= */
const PROFILES_KEY = 'accounting_profiles';
function readProfiles() {
    try {
        const p = JSON.parse(localStorage.getItem(PROFILES_KEY));
        if (p && Array.isArray(p.list) && p.list.length && p.list.some(x => x.id === p.active)) return p;
    } catch (e) { /* ignore */ }
    return { active: 'main', list: [{ id: 'main', name: 'העסק שלי', demo: false }] };
}
let PROFILES = readProfiles();
const profKey = id => id === 'main' ? 'accounting_app_data' : 'accounting_app_data__' + id;
const STORAGE_KEY = profKey(PROFILES.active);
const activeProfile = () => PROFILES.list.find(x => x.id === PROFILES.active) || PROFILES.list[0];
function writeProfiles() { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(PROFILES)); } catch (e) { /* ignore */ } }
const DEFAULT_VAT = 0.18;

const AJ_DEFAULT_ACCOUNTS = [
    { code: '1000', name: 'קופה', type: 'asset', builtin: true, active: true },
    { code: '1100', name: 'בנק', type: 'asset', builtin: true, active: true },
    { code: '1200', name: 'לקוחות', type: 'asset', builtin: true, active: true },
    { code: '1300', name: 'מע״מ תשומות', type: 'asset', builtin: true, active: true },
    { code: '1400', name: 'מקדמות מס', type: 'asset', builtin: true, active: true },
    { code: '1500', name: 'רכוש קבוע', type: 'asset', builtin: true, active: true },
    { code: '1600', name: 'הוצאות מראש', type: 'asset', builtin: true, active: true },
    { code: '2100', name: 'ספקים', type: 'liability', builtin: true, active: true },
    { code: '2200', name: 'מע״מ עסקאות', type: 'liability', builtin: true, active: true },
    { code: '2300', name: 'מסים לשלם', type: 'liability', builtin: true, active: true },
    { code: '2400', name: 'הלוואות לזמן קצר', type: 'liability', builtin: true, active: true },
    { code: '2500', name: 'הלוואות לזמן ארוך', type: 'liability', builtin: true, active: true },
    { code: '3000', name: 'הון בעלים', type: 'equity', builtin: true, active: true },
    { code: '3100', name: 'עודפים / יתרת רווח', type: 'equity', builtin: true, active: true },
    { code: '3200', name: 'משיכות בעלים', type: 'equity', builtin: true, active: true },
    { code: '4000', name: 'הכנסות משירותים ומכירות', type: 'income', builtin: true, active: true },
    { code: '4010', name: 'הכנסות אחרות', type: 'income', builtin: true, active: true },
    { code: '5000', name: 'עלות מכר', type: 'expense', builtin: true, active: true },
    { code: '6010', name: 'הוצאות: כללי', type: 'expense', builtin: true, active: true },
    { code: '6020', name: 'הוצאות: רכב ודלק', type: 'expense', builtin: true, active: true },
    { code: '6030', name: 'הוצאות: תקשורת', type: 'expense', builtin: true, active: true },
    { code: '6040', name: 'הוצאות: משרד וציוד', type: 'expense', builtin: true, active: true },
    { code: '6050', name: 'הוצאות: שיווק ופרסום', type: 'expense', builtin: true, active: true },
    { code: '6060', name: 'הוצאות: שכירות ואחזקה', type: 'expense', builtin: true, active: true },
    { code: '6070', name: 'הוצאות: ביטוח', type: 'expense', builtin: true, active: true },
    { code: '6080', name: 'הוצאות: שירותים מקצועיים', type: 'expense', builtin: true, active: true },
    { code: '6090', name: 'הוצאות: קניית סחורה', type: 'expense', builtin: true, active: true },
    { code: '6100', name: 'הוצאות: נכסים קבועים', type: 'expense', builtin: true, active: true },
    { code: '6110', name: 'הוצאות: נסיעות ואירוח', type: 'expense', builtin: true, active: true },
    { code: '6120', name: 'הוצאות: אחר', type: 'expense', builtin: true, active: true },
    { code: '6200', name: 'שכר עבודה', type: 'expense', builtin: true, active: true },
    { code: '6300', name: 'הוצאות מימון', type: 'expense', builtin: true, active: true }
];
const AJ_TYPE_LABEL = { asset: 'נכס', liability: 'התחייבות', equity: 'הון', income: 'הכנסה', expense: 'הוצאה' };

/* =========================================================
   DATA MIGRATIONS
   כשמשנים את מבנה הנתונים:
   1) מעלים את DATA_SCHEMA_VERSION ב-1
   2) מוסיפים ל-MIGRATIONS פונקציה במפתח של המספר החדש
   3) מוסיפים את השדה החדש גם ל-migrate() — היא בונה את האובייקטים מחדש ומשמיטה שדות לא מוכרים
   ========================================================= */
const DATA_SCHEMA_VERSION = 3;
const MIGRATIONS = {
    // 4: raw => { (raw.documents || []).forEach(d => { if (d.newField === undefined) d.newField = ''; }); },
};
function upgradeData(raw) {
    if (!raw || typeof raw !== 'object') return raw;
    const from = Number(raw.version) || DATA_SCHEMA_VERSION;
    if (from > DATA_SCHEMA_VERSION) throw new Error('הנתונים נשמרו בגרסה חדשה יותר של התוכנה');
    for (let v = from + 1; v <= DATA_SCHEMA_VERSION; v++) {
        if (MIGRATIONS[v]) MIGRATIONS[v](raw);
        raw.version = v;
    }
    return raw;
}
let dataLocked = false; // true = הנתונים השמורים לא נקראו, ולכן אסור לדרוס אותם

function defaultState() {
    return {
        version: DATA_SCHEMA_VERSION,
        transactions: [], contacts: [], products: [], documents: [], authorityPayments: [],
        settings: {
            businessName: '', businessId: '', businessType: 'authorized', vatRate: DEFAULT_VAT,
            amutaVatMode: 'malchar', smallVatStatus: 'exempt', vatFrequency: 'bimonthly', exemptCeiling: 122833, creditPoints: 2.25,
            paymentTerms: 30, docStart: 1, address: '', phone: '', email: '', bankDetails: '',
            docColor: '#1e3a8a', docStamp: true, openingCash: 0, advanceRate: 0, logo: '', docStarts: {}
        },
        lastBackup: null,
        exportCfg: { acct: {} },
        periodData: {}, f1301: {}, taxConn: { noAlloc: true, noId: true }, tasks: [],
        journal: [], accountingEntries: [], accountingAccounts: AJ_DEFAULT_ACCOUNTS.map(a => ({ ...a })), nextJournalNo: 1
    };
}

let appState = defaultState();
let sortState = { key: 'date', dir: 'desc' };
let chartInstance = null;
let pendingQuoteId = '';

const $ = id => document.getElementById(id);
const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fmtMoney = n => new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' }).format(round2(n));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clamp01 = (v, d = 1) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d; };

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function addDays(dateStr, n) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function daysBetween(a, b) {
    const f = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
    return Math.round((f(b) - f(a)) / 86400000);
}
function parts(dateStr) { return { y: Number(dateStr.slice(0, 4)), m: Number(dateStr.slice(5, 7)) }; }
function formatDate(date) {
    if (!date || date.length < 10) return esc(date || '');
    return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}
function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg, isError) {
    const t = document.createElement('div');
    t.className = 'toast' + (isError ? ' error' : '');
    t.textContent = msg;
    $('toast-box').appendChild(t);
    setTimeout(() => t.remove(), 3400);
}
function openModal(html, narrow) {
    $('modal-body').innerHTML = html;
    $('modal-card').classList.toggle('narrow', !!narrow);
    $('modal').style.display = 'block';
}
function closeModal() {
    if ($('modal').dataset.locked) return;
    $('modal').style.display = 'none';
    $('modal-body').innerHTML = '';
    $('modal-card').classList.remove('aj-wide');
    document.body.classList.remove('print-doc');
}

function saveState() {
    if (dataLocked) { toast('השמירה חסומה: הנתונים השמורים לא נקראו', true); return false; }
    try { jrCapture(); } catch (e) { /* journal must never block saving */ }
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch (err) {
        toast('שגיאה בשמירת הנתונים (ייתכן שהאחסון מלא או חסום)', true);
        return false;
    }
    try { scheduleAutoBackup(); } catch (e) { /* never block saving */ }
    return true;
}

/* =========================================================
   UNIFORM FORMAT EXPORT (מבנה אחיד) - spec v1.31
   Files: INI.TXT + BKMVDATA.TXT, ISO-8859-8, CRLF, fixed width
   Records: A000 (INI), A100, C100, D110, D120, Z900
   ========================================================= */
const UF = { consts: '&OF1.31&' };
function ufEnc(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        out[i] = c < 0x80 ? c : (c >= 0x05D0 && c <= 0x05EA) ? c - 0x05D0 + 0xE0 : c === 0x200E ? 0xFD : c === 0x200F ? 0xFE : c === 0xA0 ? 0xA0 : 0x3F;
    }
    return out;
}
function ufClean(v) { return String(v == null ? '' : v).replace(/[\r\n\t\u0000-\u001f]/g, ' ').replace(/[ְ-ׇ]/g, '').replace(/[‘’׳]/g, "'").replace(/[“”״]/g, '"').replace(/₪/g, '').replace(/[–—]/g, '-'); }
function ufX(v, len) { const t = ufClean(v); return t.length >= len ? t.slice(0, len) : t + ' '.repeat(len - t.length); }
function ufN(v, len) {
    const d = String(Math.round(Math.abs(Number(v) || 0))).replace(/\D/g, '');
    if (d.length > len) throw new Error('ערך מספרי ארוך מדי: ' + v);
    return '0'.repeat(len - d.length) + d;
}
function ufDigits(v, len) { const d = String(v == null ? '' : v).replace(/\D/g, ''); return d.length > len ? d.slice(-len) : '0'.repeat(len - d.length) + d; }
// signed amount: sign + digits, implied decimals; total width = len
function ufS(v, len, dec) {
    const n = Number(v) || 0, neg = n < 0;
    const digits = String(Math.round(Math.abs(n) * Math.pow(10, dec)));
    const w = len - 1;
    if (digits.length > w) throw new Error('סכום גדול מדי: ' + v);
    return (neg ? '-' : '+') + '0'.repeat(w - digits.length) + digits;
}
function ufDate(d) { return String(d || '').replace(/\D/g, '').slice(0, 8).padEnd(8, '0'); }
function ufDocTime(d) {
    const ts = parseInt(String(d.id || '').slice(0, 8), 36);
    if (ts > 1.5e12 && ts < 4.1e12) { const t = new Date(ts); const ds = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; if (ds === d.date) return String(t.getHours()).padStart(2, '0') + String(t.getMinutes()).padStart(2, '0'); }
    return '0000';
}
const UF_TYPES = { invoice: 305, invoice_receipt: 320, receipt: 400, credit: 330, deal: 300 };
const UF_PAY = { 'מזומן': 1, 'צ׳ק': 2, 'כרטיס אשראי': 3, 'העברה בנקאית': 4 };

function ufAccountingPack(year) {
    // Build the source accounting movements from system transactions without storing a duplicate,
    // then append posted manual entries. Drafts are never exported.
    const systemRows = exJournal(year);
    const groups = new Map();
    systemRows.forEach((r, i) => {
        if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) throw new Error('נמצאה תנועת מערכת עם תאריך לא תקין');
        const amount = round2(num(r.amount, 0));
        if (amount <= 0) return;
        if (!String(r.dr || '').trim() || !String(r.cr || '').trim()) throw new Error('נמצאה תנועת מערכת ללא חשבון חובה או זכות');
        if (String(r.dr) === String(r.cr)) throw new Error(`תנועת מערכת ${r.ref || ''} משתמשת באותו חשבון בחובה ובזכות. תקן את מיפוי החשבונות לפני הייצוא.`);
        const baseText = String(r.text || 'תנועת מערכת').replace(/\s+מע״מ$/, '').trim();
        const key = [r.date, String(r.ref || ''), baseText].join('|');
        if (!groups.has(key)) groups.set(key, { date:r.date, ref:String(r.ref || ''), description:baseText, source:'system', lines:[], _order:i });
        const g = groups.get(key);
        const debitCode = String(r.dr), creditCode = String(r.cr);
        let dr = g.lines.find(l => l.accountCode === debitCode);
        if (!dr) { dr={accountCode:debitCode, accountName:String(r.drName || ajAccountName(debitCode)), memo:baseText, debit:0, credit:0}; g.lines.push(dr); }
        dr.debit = round2(dr.debit + amount);
        let cr = g.lines.find(l => l.accountCode === creditCode);
        if (!cr) { cr={accountCode:creditCode, accountName:String(r.crName || ajAccountName(creditCode)), memo:baseText, debit:0, credit:0}; g.lines.push(cr); }
        cr.credit = round2(cr.credit + amount);
    });
    const systemEntries = Array.from(groups.values()).map((e,i)=>({...e, no:`מ-${String(i+1).padStart(4,'0')}`}));
    systemEntries.forEach(e=>{
        let d=0,c=0;
        (e.lines||[]).forEach(l=>{
            if(num(l.debit,0)>0 && num(l.credit,0)>0) throw new Error(`תנועת מערכת ${e.ref||''} כוללת אותו חשבון בחובה ובזכות`);
            d=round2(d+num(l.debit,0));c=round2(c+num(l.credit,0));
        });
        if(d<=0 || Math.abs(d-c)>=0.01) throw new Error(`תנועת מערכת ${e.ref||''} אינה מאוזנת (חובה ${d.toFixed(2)}, זכות ${c.toFixed(2)})`);
    });
    const manualEntries = (appState.accountingEntries || []).filter(e => e && e.status === 'posted' && String(e.date || '').slice(0,4) === String(year))
        .map(e => ({...e, source:'manual', lines:(e.lines || []).filter(l => num(l.debit) > 0 || num(l.credit) > 0).map(l => ({...l, accountCode:String(l.accountCode || ''), debit:round2(num(l.debit,0)), credit:round2(num(l.credit,0))}))}));

    const sig = e => {
        const acc = new Map();
        (e.lines || []).forEach(l => {
            const k=String(l.accountCode || '');
            if(!acc.has(k)) acc.set(k,{d:0,c:0});
            const v=acc.get(k);v.d=round2(v.d+num(l.debit,0));v.c=round2(v.c+num(l.credit,0));
        });
        return String(e.date||'')+'|'+String(e.ref||'')+'|'+Array.from(acc.entries()).sort((a,b)=>a[0].localeCompare(b[0])).map(([k,v])=>`${k}:${v.d.toFixed(2)}:${v.c.toFixed(2)}`).join('|');
    };
    const systemSigs = new Set(systemEntries.map(sig));
    const duplicate = manualEntries.find(e => e.ref && systemSigs.has(sig(e)));
    if (duplicate) throw new Error(`נמצאה פקודה ידנית #${duplicate.no} הזהה לתנועת מערכת (תאריך ואסמכתה ${duplicate.ref}). יש לבדוק חשש לכפל רישום לפני הייצוא.`);
    manualEntries.forEach(e => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(e.date||'')) || Number(e.date.slice(0,4)) !== Number(year)) throw new Error(`תאריך פקודה לא תקין בפקודה #${e.no}`);
        if ((e.lines || []).length < 2) throw new Error(`פקודה #${e.no} כוללת פחות משתי שורות ואינה יכולה לצאת בקובץ`);
        let d=0,c=0;
        e.lines.forEach(l => {
            if (!l.accountCode) throw new Error(`בפקודה #${e.no} קיימת שורה ללא חשבון`);
            if (String(l.accountCode).length > 15) throw new Error(`קוד החשבון ${l.accountCode} בפקודה #${e.no} ארוך מ-15 תווים`);
            if (num(l.debit,0) < 0 || num(l.credit,0) < 0 || (num(l.debit,0)>0 && num(l.credit,0)>0)) throw new Error(`בפקודה #${e.no} יש שורת חובה/זכות לא תקינה`);
            d=round2(d+num(l.debit,0));c=round2(c+num(l.credit,0));
        });
        if (d <= 0 || Math.abs(d-c) >= 0.01) throw new Error(`פקודה #${e.no} אינה מאוזנת (חובה ${d.toFixed(2)}, זכות ${c.toFixed(2)}). תקן אותה לפני ייצוא.`);
    });

    const entries = [...systemEntries, ...manualEntries]
        .sort((a,b)=>String(a.date).localeCompare(String(b.date)) || String(a.ref||'').localeCompare(String(b.ref||''),'he') || String(a.no||'').localeCompare(String(b.no||''),'he'));
    const accounts = new Map();
    (AJ_DEFAULT_ACCOUNTS || []).forEach(a=>accounts.set(String(a.code),{code:String(a.code),name:String(a.name),type:a.type||'asset'}));
    (appState.accountingAccounts || []).forEach(a=>accounts.set(String(a.code),{code:String(a.code),name:String(a.name),type:a.type||'asset'}));
    entries.forEach(e=>(e.lines||[]).forEach(l=>{
        const code=String(l.accountCode||'');
        if(!code) return;
        if(!accounts.has(code)) accounts.set(code,{code,name:String(l.accountName||ajAccountName(code)||`חשבון ${code}`),type:'asset'});
        else if ((!accounts.get(code).name || accounts.get(code).name===`חשבון ${code}`) && (l.accountName || l.memo)) accounts.get(code).name=String(l.accountName||l.memo||`חשבון ${code}`);
    }));
    // Add a useful label for accounts only present in the legacy transaction export map.
    systemRows.forEach(r=>{
        [[String(r.dr),String(r.drName||'')],[String(r.cr),String(r.crName||'')]].forEach(([code,name])=>{
            if(!accounts.has(code)) accounts.set(code,{code,name:name||`חשבון ${code}`,type:'asset'});
            else if(name && (!accounts.get(code).name || accounts.get(code).name===`חשבון ${code}`)) accounts.get(code).name=name;
        });
    });
    return { entries, accounts:Array.from(accounts.values()).sort((a,b)=>a.code.localeCompare(b.code,'en')), systemCount:systemEntries.length, manualCount:manualEntries.length };
}

function ufBuild(year, regNo) {
    const st = appState.settings;
    const demoPostedCount = (appState.accountingEntries || []).filter(e => e && e.status === 'posted').length;
    if (activeProfile().demo && !(st.demoExportEnabled === true && demoPostedCount >= 2000)) {
        throw new Error('ייצוא מבנה אחיד מעסק הדגמה מותר רק לאחר יצירת 2,000 פקודות בדיקה.');
    }
    if (!Number.isInteger(Number(year)) || Number(year) < 2000 || Number(year) > 2100) throw new Error('שנת המס אינה תקינה');
    const bid = String(st.businessId || '').replace(/\D/g, '');
    if (bid.length !== 9) throw new Error('מספר העסק בהגדרות חייב להכיל 9 ספרות');
    if (!String(st.businessName || '').trim()) throw new Error('יש להגדיר שם עסק בהגדרות לפני הייצוא');
    const docs = appState.documents.filter(d => UF_TYPES[d.kind] && parts(d.date).y === Number(year))
        .sort((a, b) => a.date.localeCompare(b.date) || UF_TYPES[a.kind] - UF_TYPES[b.kind] || String(a.number).localeCompare(String(b.number),'en'));
    const seenDocs = new Set();
    docs.forEach(d=>{
        if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date||''))) throw new Error(`למסמך ${d.number||''} יש תאריך לא תקין`);
        if(!String(d.number||'').trim()) throw new Error('נמצא מסמך ללא מספר מסמך');
        if(String(d.number).length>20) throw new Error(`מספר המסמך ${d.number} ארוך מ-20 תווים`);
        const key=String(UF_TYPES[d.kind])+'|'+String(d.number);
        if(seenDocs.has(key)) throw new Error(`מספר מסמך כפול באותו סוג: ${d.number}`);
        seenDocs.add(key);
        if(!Number.isFinite(Number(d.total)) || Number(d.total)<0) throw new Error(`הסכום במסמך ${d.number} אינו תקין`);
        const taxId=String((d.contactInfo||{}).taxId||'').replace(/\D/g,'');
        if(taxId.length>9) throw new Error(`מספר הזיהוי במסמך ${d.number} ארוך מ-9 ספרות`);
    });
    const accounting = ufAccountingPack(Number(year));
    const now = new Date();
    const pad2 = n => String(n).padStart(2, '0');
    const nowD = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`, nowT = pad2(now.getHours()) + pad2(now.getMinutes());
    const mainId = String(Math.floor(Math.random() * 9e14) + 1e14);
    const lines = [], counts = { B100:0, B110:0, C100: 0, D110: 0, D120: 0 };
    let seq = 0;
    const rec = (code, parts_) => { seq++; const line = parts_(ufN(seq, 9)); lines.push(line); return line; };
    const len = (line, n, code) => { if (line.length !== n) throw new Error(`אורך רשומה ${code} שגוי: ${line.length} במקום ${n}`); };

    // Header record of the BKMVDATA file.
    len(rec('A100', sq => 'A100' + sq + bid + mainId + UF.consts + ufX('', 50)), 95, 'A100');

    // B110 account master records. Every account used in a B100 movement must be declared here.
    const totalsByAccount = new Map();
    accounting.entries.forEach(e=>(e.lines||[]).forEach(l=>{
        const code=String(l.accountCode||''); if(!code) return;
        if(!totalsByAccount.has(code)) totalsByAccount.set(code,{debit:0,credit:0});
        const t=totalsByAccount.get(code);t.debit=round2(t.debit+num(l.debit,0));t.credit=round2(t.credit+num(l.credit,0));
    }));
    const accountCodes = new Set(accounting.accounts.map(a=>a.code));
    totalsByAccount.forEach((_,code)=>accountCodes.add(code));
    const accountByCode = new Map(accounting.accounts.map(a=>[a.code,a]));
    Array.from(accountCodes).sort((a,b)=>a.localeCompare(b,'en')).forEach(code=>{
        const a=accountByCode.get(code)||{code,name:`חשבון ${code}`};
        if(String(code).length>15) throw new Error(`קוד החשבון ${code} ארוך מ-15 תווים`);
        const t=totalsByAccount.get(code)||{debit:0,credit:0};
        const line = rec('B110', sq => 'B110' + sq + bid + ufX(code,15) + ufX(a.name,50) + ufX('',15) + ufX('',30) +
            ufX('',50) + ufX('',10) + ufX('',30) + ufX('',8) + ufX('',30) + ufX('',2) + ufX('',15) +
            ufS(0,15,2) + ufS(t.debit,15,2) + ufS(t.credit,15,2) + ufN(0,4) + ufDigits('',9) + ufX('',7) +
            ufS(0,15,2) + ufX('',3) + ufX('',16));
        len(line,376,'B110');counts.B110++;
    });

    // B100 accounting movements: one record per account line, using a shared movement number.
    let movementNo=0;
    accounting.entries.forEach(e=>{
        const entryLines=(e.lines||[]).filter(l=>num(l.debit,0)>0 || num(l.credit,0)>0);
        const validLines=entryLines.filter(l=>l.accountCode && !(num(l.debit,0)>0 && num(l.credit,0)>0));
        if(validLines.length<2) throw new Error(`בפקודה ${e.no||''} אין לפחות שתי שורות חשבון תקינות`);
        movementNo++;
        const movementId=ufN(movementNo,10);
        validLines.forEach((l,index)=>{
            const amount=num(l.debit,0)>0?num(l.debit,0):num(l.credit,0);
            if(amount<=0) throw new Error(`סכום לא חיובי בפקודה ${e.no||movementNo}`);
            const contra=validLines.length===2 ? validLines[1-index].accountCode : '';
            const line = rec('B100', sq => 'B100' + sq + bid + movementId + ufN(index+1,5) + ufN(0,8) + ufX('יומן',15) +
                ufX(e.ref||'',20) + ufN(0,3) + ufX('',20) + ufN(0,3) + ufX(e.description||'',50) + ufDate(e.date) + ufDate(e.date) +
                ufX(l.accountCode,15) + ufX(contra,15) + (num(l.debit,0)>0?'1':'2') + ufX('',3) + ufS(amount,15,2) + ufS(0,15,2) +
                ufS(0,12,2) + ufX('',10) + ufX('',10) + ufX('',7) + ufDate(e.date) + ufX('USER',9) + ufX('',25));
            len(line,317,'B100');counts.B100++;
        });
    });

    let link = 0;
    docs.forEach(d => {
        link++;
        const type = UF_TYPES[d.kind], ci = d.contactInfo || {};
        const net = d.kind === 'receipt' && !d.items.length ? d.total : d.net;
        const vat = d.vat || 0;
        const lk = ufN(link, 7);
        const c = rec('C100', sq => 'C100' + sq + bid + ufN(type, 3) + ufX(d.number, 20) + ufDate(d.date) + ufDocTime(d) +
            ufX(d.contact, 50) + ufX(ci.address, 50) + ufX('', 10) + ufX('', 30) + ufX('', 8) + ufX('ישראל', 30) + ufX('IL', 2) + ufX(ci.phone, 15) +
            ufDigits(ci.taxId, 9) + ufDate(d.date) + ufS(0, 15, 2) + ufX('', 3) +
            ufS(net, 15, 2) + ufS(0, 15, 2) + ufS(net, 15, 2) + ufS(vat, 15, 2) + ufS(d.total, 15, 2) + ufS(0, 12, 2) +
            ufX(ci.taxId || d.contact, 15) + ufX('', 10) + '0' + ufDate(d.date) + ufX('', 7) + ufX('USER', 9) + lk + ufX('', 13));
        len(c, 444, 'C100'); counts.C100++;
        if (d.kind !== 'receipt') {
            (d.items || []).forEach((it, idx) => {
                const prod = it.productId && appState.products.find(x => x.id === it.productId);
                const l = rec('D110', sq => 'D110' + sq + bid + ufN(type, 3) + ufX(d.number, 20) + ufN(idx + 1, 4) + ufN(0, 3) + ufX('', 20) + '0' +
                    ufX(prod ? prod.sku : '', 20) + ufX(it.desc, 30) + ufX('', 50) + ufX('', 30) + ufX('יחידה', 20) +
                    ufS(it.qty, 17, 4) + ufS(it.price, 15, 2) + ufS(0, 15, 2) + ufS(round2(it.qty * it.price), 15, 2) +
                    ufN(Math.round((d.vatRate || 0) * 10000), 4) + ufX('', 7) + ufDate(d.date) + lk + ufX('', 7) + ufX('', 21));
                len(l, 339, 'D110'); counts.D110++;
            });
        }
        if (d.kind === 'receipt' || d.kind === 'invoice_receipt') {
            const l = rec('D120', sq => 'D120' + sq + bid + ufN(type, 3) + ufX(d.number, 20) + ufN(1, 4) + String(UF_PAY[d.method] || 9) +
                ufN(0, 10) + ufN(0, 10) + ufN(0, 15) + ufN(0, 10) + ufDate(d.date) + ufS(d.total, 15, 2) + '0' + ufX('', 20) + '0' +
                ufX('', 7) + ufDate(d.date) + lk + ufX('', 60));
            len(l, 222, 'D120'); counts.D120++;
        }
    });
    if (!docs.length && !accounting.entries.length) throw new Error(`אין מסמכים או פקודות יומן רשומות לשנת ${year}`);
    seq++; const z = 'Z900' + ufN(seq, 9) + bid + mainId + UF.consts + ufN(seq, 15) + ufX('', 50);
    len(z, 110, 'Z900'); lines.push(z);

    const ini = [
        'A000' + ufX('', 5) + ufN(seq, 15) + bid + mainId + UF.consts + ufN(regNo || 0, 8) + ufX('Pinkasly', 20) + ufX('1.1', 20) +
        bid + ufX(st.businessName, 20) + '1' + ufX('OPENFRMT', 50) + '0' + '0' + ufN(0, 9) + ufN(0, 9) + ufX('', 10) +
        ufX(st.businessName, 50) + ufX(st.address, 50) + ufX('', 10) + ufX('', 30) + ufX('', 8) + ufN(year, 4) + ufN(0, 8) + ufN(0, 8) +
        nowD + nowT + '0' + '1' + ufX('ZIP', 20) + 'ILS' + '0' + ufX('', 46)
    ];
    if (ini[0].length !== 466) throw new Error('אורך רשומת A000 שגוי: ' + ini[0].length);
    ['B100','B110','C100','D110','D120'].forEach(k => { if (counts[k] > 0) ini.push(k + ufN(counts[k], 15)); });
    const toBytes = arr => ufEnc(arr.join('\r\n') + '\r\n');
    return {
        ini: toBytes(ini), bkmv: toBytes(lines), counts, docs: docs.length,
        journalEntries: accounting.entries.length, journalLines: counts.B100, accounts: counts.B110, records: seq,
        folder: `OPENFRMT/${bid.slice(0, 8)}.${String(year).slice(2)}/${pad2(now.getMonth() + 1)}${pad2(now.getDate())}${nowT}`
    };
}
const UF_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function ufCrc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = UF_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function ufZip(files) { // stored (no compression)
    const enc = new TextEncoder(), chunks = [], central = [];
    let offset = 0;
    const d = new Date();
    const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(f => {
        const name = enc.encode(f.name), crc = ufCrc32(f.data), size = f.data.length;
        const lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
        lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true);
        lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
        chunks.push(new Uint8Array(lh.buffer), name, f.data);
        const ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
        ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
        ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
        central.push(new Uint8Array(ch.buffer), name);
        offset += 30 + name.length + size;
    });
    const cSize = central.reduce((a, c) => a + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cSize, true); end.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
function ufDownload(data, filename, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function ufRefreshUI() {
    const sel = $('uf-year');
    const years = [...new Set(appState.documents.map(d => parts(d.date).y).concat(appState.transactions.map(t => parts(txDate(t)).y), (appState.accountingEntries||[]).map(e => parts(e.date).y), parts(todayStr()).y))].filter(y => y >= 2000 && y <= 2100).sort((a, b) => b - a);
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keep = sel.value && years.includes(Number(sel.value)) ? sel.value : String(demoY && years.includes(demoY) ? demoY : years[0]);
    sel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = keep;
    const y = Number(keep), n = appState.documents.filter(d => UF_TYPES[d.kind] && parts(d.date).y === y).length;
    let journalCount = 0; try { journalCount = ufAccountingPack(y).entries.length; } catch (e) { /* validation shown on export */ }
    const bid = String(appState.settings.businessId || '').replace(/\D/g, '');
    $('uf-summary').textContent = `${n} מסמכים ו-${journalCount} פקודות יומן רשומות לשנת ${y}.` + (bid.length !== 9 ? ' יש להגדיר מספר עסק בן 9 ספרות בהגדרות העסק.' : '');
}
function ufExport(kind) {
    try {
        if (activeProfile().demo && !confirm('זהו ייצוא של נתוני הדגמה פיקטיביים בלבד. אין להגישו כדיווח אמיתי. להמשיך?')) return;
        const year = Number($('uf-year').value);
        const reg = String($('uf-reg').value || '').replace(/\D/g, '');
        const r = ufBuild(year, reg ? Number(reg) : 0);
        if (!r.docs && !r.journalEntries) { toast('אין מסמכים או פקודות רשומות בשנה שנבחרה', true); return; }
        if (kind === 'ini') ufDownload(r.ini, 'INI.TXT', 'text/plain');
        else if (kind === 'bkmv') ufDownload(r.bkmv, 'BKMVDATA.TXT', 'text/plain');
        else ufDownload(ufZip([{ name: r.folder + '/INI.TXT', data: r.ini }, { name: r.folder + '/BKMVDATA.TXT', data: r.bkmv }]), `OPENFRMT_${year}.zip`, 'application/zip');
        jrAdd('יצוא', 'מערכת', `יצוא מבנה אחיד ${year}`, `${r.docs} מסמכים, ${r.journalEntries} פקודות, ${r.journalLines} שורות B100, ${r.accounts} חשבונות B110, ${r.records} רשומות`);
        saveState();
        toast(`הופקו קבצים: ${r.docs} מסמכים, ${r.journalEntries} פקודות יומן, ${r.records} רשומות. טרם נבדק בסימולטור.`);
    } catch (err) { toast(err.message || 'שגיאה ביצוא', true); }
}

/* =========================================================
   DATA EXPORTS: accountant package, documents, Excel, journal files
   ========================================================= */
const EX_ACCT_DEFAULT = { bank: '1100', customers: '1200', vatIn: '1300', taxAdv: '1400', suppliers: '2100', vatOut: '2200', sales: '4000', expenses: '6000' };
const EX_ACCT_LABEL = { bank: 'קופה / בנק', customers: 'לקוחות', vatIn: 'מע״מ תשומות', taxAdv: 'מקדמות מס', suppliers: 'ספקים', vatOut: 'מע״מ עסקאות', sales: 'מכירות והכנסות', expenses: 'הוצאות (בסיס, לפי קטגוריה)' };
function exAcct() { return Object.assign({}, EX_ACCT_DEFAULT, (appState.exportCfg && appState.exportCfg.acct) || {}); }
function exYear() { return Number($('ex-year').value) || parts(todayStr()).y; }

/* ---- minimal XLSX writer (stored zip) ---- */
function xlCol(n) { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function xlEsc(v) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function xlSerial(d) { const [y, m, dd] = String(d).split('-').map(Number); return Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(1899, 11, 30)) / 86400000); }
// cell kinds: string | number | {d:'YYYY-MM-DD'} | {m: number}(money) | {h:'header text'}
function xlSheetXml(rows, widths) {
    const out = [];
    rows.forEach((row, ri) => {
        const cells = row.map((c, ci) => {
            const ref = xlCol(ci) + (ri + 1);
            if (c && typeof c === 'object') {
                if ('d' in c) return c.d ? `<c r="${ref}" s="3"><v>${xlSerial(c.d)}</v></c>` : '';
                if ('m' in c) return `<c r="${ref}" s="2"><v>${round2(c.m)}</v></c>`;
                if ('h' in c) return `<c r="${ref}" s="1" t="inlineStr"><is><t>${xlEsc(c.h)}</t></is></c>`;
                if ('b' in c) return `<c r="${ref}" s="4" t="inlineStr"><is><t>${xlEsc(c.b)}</t></is></c>`;
            }
            if (typeof c === 'number' && isFinite(c)) return `<c r="${ref}"><v>${c}</v></c>`;
            if (c === '' || c == null) return '';
            return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xlEsc(c)}</t></is></c>`;
        }).join('');
        out.push(`<row r="${ri + 1}">${cells}</row>`);
    });
    const cols = widths ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${out.join('')}</sheetData></worksheet>`;
}
function xlsxBuild(sheets) {
    const enc = new TextEncoder(), f = (name, text) => ({ name, data: enc.encode(text) });
    const names = sheets.map((s, i) => xlEsc(String(s.name).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Sheet' + (i + 1)));
    const files = [
        f('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
        f('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
        f('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((_, i) => `<sheet name="${names[i]}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
        f('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
        f('xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EDF6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`)
    ];
    sheets.forEach((sh, i) => files.push(f(`xl/worksheets/sheet${i + 1}.xml`, xlSheetXml(sh.rows, sh.widths))));
    return ufZip(files);
}
const exH = arr => arr.map(h => ({ h }));

function exWorkbookSheets(year) {
    const st = appState.settings, inY = d => parts(d).y === year;
    const tx = appState.transactions.filter(t => inY(txDate(t))).sort((a, b) => txDate(a).localeCompare(txDate(b)));
    const docs = appState.documents.filter(d => inY(d.date)).sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
    const sum = summarize(tx), pl = plFor(year, `${year}-12-31`);
    const sheets = [];
    sheets.push({ name: 'סיכום', widths: [34, 20], rows: [
        exH(['פריט', 'ערך']),
        ['שם העסק', st.businessName], ['מספר עוסק / ח.פ.', st.businessId], ['סוג', businessTypeLabel(st)], ['שנה', year],
        ['הכנסות (ללא מע״מ)', { m: sum.incomeNet }], ['מע״מ עסקאות', { m: sum.incomeVat }], ['הוצאות (עלות)', { m: sum.expenseCost }], ['מע״מ תשומות מוכר', { m: sum.expenseVat }],
        ['רווח תפעולי', { m: pl.operating }], ['הפרשה למס (משוער)', { m: pl.prov }], ['רווח אחרי מס (משוער)', { m: pl.net }],
        ['תאריך הפקה', todayStr()]] });
    sheets.push({ name: 'תנועות', widths: [12, 12, 26, 24, 10, 16, 14, 12, 14, 14, 14, 12, 14, 30], rows: [
        exH(['תאריך', 'תאריך ערך', 'מסמך', 'צד', 'סוג', 'קטגוריה', 'ללא מע״מ', 'מע״מ', 'סה״כ', 'שולם', 'יתרה', 'פירעון', 'מס׳ הקצאה', 'הערות']),
        ...tx.map(t => { const sg = signOf(t); return [{ d: t.date }, t.valueDate ? { d: t.valueDate } : '', t.doc, t.contact, t.type, t.category, { m: sg * netOf(t) }, { m: sg * vatOf(t) }, { m: sg * t.total }, { m: paidAmount(t) }, { m: balanceOf(t) }, { d: t.dueDate }, t.allocation, t.notes]; })] });
    sheets.push({ name: 'מסמכים', widths: [18, 10, 12, 26, 14, 14, 12, 14, 14, 16], rows: [
        exH(['סוג', 'מספר', 'תאריך', 'לקוח', 'ח.פ./ת.ז.', 'ללא מע״מ', 'מע״מ', 'סה״כ', 'מס׳ הקצאה', 'אמצעי תשלום']),
        ...docs.map(d => [docKindTitle(d.kind), d.number, { d: d.date }, d.contact, (d.contactInfo || {}).taxId || '', { m: d.net }, { m: d.vat }, { m: d.total }, d.allocation, d.method])] });
    const lines = [];
    docs.forEach(d => d.items.forEach((i, n) => lines.push([docKindTitle(d.kind), d.number, n + 1, i.desc, i.qty, { m: i.price }, { m: round2(i.qty * i.price) }])));
    sheets.push({ name: 'שורות מסמכים', widths: [18, 10, 8, 34, 10, 14, 14], rows: [exH(['סוג', 'מספר', 'שורה', 'תיאור', 'כמות', 'מחיר', 'סכום']), ...lines] });
    const per = periodDefs().map(d => { const r = periodStats(year, d); return [d.name, { m: r.taxable }, { m: r.exempt }, { m: r.out }, { m: r.fixed }, { m: r.other }, { m: r.due }]; });
    sheets.push({ name: 'דוח מע״מ', widths: [18, 16, 16, 14, 16, 16, 18], rows: [exH(['תקופה', 'עסקאות חייבות', 'עסקאות פטורות', 'מע״מ עסקאות', 'תשומות נכסים קבועים', 'תשומות אחרות', 'לתשלום / (להחזר)']), ...per] });
    const plRows = [['מכירות והכנסות', pl.sales], ['זיכויים', -pl.credits], ['סה״כ הכנסות', pl.revenue], ['עלות המכר', -pl.cogs], ['רווח גולמי', pl.gross], ...Object.keys(pl.cats).sort().map(c => ['הוצאות: ' + c, -pl.cats[c]]), ['רווח תפעולי', pl.operating], ['הפרשה למס (משוער)', -pl.prov], ['רווח נקי (משוער)', pl.net]].map(r => [r[0], { m: r[1] }]);
    sheets.push({ name: 'רווח והפסד', widths: [34, 18], rows: [exH(['סעיף', 'סכום']), ...plRows] });
    sheets.push({ name: 'לקוחות וספקים', widths: [28, 16, 30, 16], rows: [exH(['שם', 'ח.פ./ת.ז.', 'כתובת', 'טלפון']), ...appState.contacts.map(c => [c.name, c.taxId, c.address, c.phone])] });
    sheets.push({ name: 'מוצרים', widths: [14, 28, 10, 12, 12, 10], rows: [exH(['מק״ט', 'שם', 'סוג', 'מחיר', 'עלות', 'מלאי']), ...appState.products.map(p => [p.sku, p.name, p.kind === 'service' ? 'שירות' : 'מוצר', { m: p.price }, { m: p.cost }, p.stock])] });
    sheets.push({ name: 'תשלומים לרשויות', widths: [12, 24, 14, 30], rows: [exH(['תאריך', 'סוג', 'סכום', 'הערה']), ...appState.authorityPayments.filter(p => inY(p.date)).map(p => [{ d: p.date }, p.kind, { m: p.amount }, p.note])] });
    return sheets;
}

/* ---- double-entry journal rows (for accountant software) ---- */
function exJournal(year) {
    const A = exAcct(), rows = [];
    const expKey = c => String(Number(A.expenses) + (Math.max(0, CATEGORIES.indexOf(c || 'כללי')) + 1) * 10);
    const names = { [A.bank]: 'קופה / בנק', [A.customers]: 'לקוחות', [A.vatIn]: 'מע״מ תשומות', [A.taxAdv]: 'מקדמות מס', [A.suppliers]: 'ספקים', [A.vatOut]: 'מע״מ עסקאות', [A.sales]: 'מכירות והכנסות' };
    CATEGORIES.forEach(c => { names[expKey(c)] = 'הוצאות: ' + c; });
    const nm = k => names[k] || '';
    let seq = 0;
    const refOf = t => { const m = String(t.doc || '').match(/(\d+)\s*$/); seq++; return m ? m[1].slice(-9) : String(seq).padStart(1, '0'); };
    const add = (date, ref, dr, cr, amount, text) => { amount = round2(amount); if (amount > 0) rows.push({ date, ref, dr, drName: nm(dr), cr, crName: nm(cr), amount, text }); };
    appState.transactions.forEach(t => {
        const net = netOf(t), vat = vatOf(t), ref = refOf(t), label = `${t.doc || t.type} ${t.contact || ''}`.trim();
        if (parts(txDate(t)).y === year) {
            if (t.type === 'הכנסה') { add(txDate(t), ref, A.customers, A.sales, net, label); add(txDate(t), ref, A.customers, A.vatOut, vat, label + ' מע״מ'); }
            else if (t.type === 'זיכוי') { add(txDate(t), ref, A.sales, A.customers, net, label); add(txDate(t), ref, A.vatOut, A.customers, vat, label + ' מע״מ'); }
            else { const rec = vat * t.vatRec; add(txDate(t), ref, expKey(t.category), A.suppliers, net + vat - rec, label); add(txDate(t), ref, A.vatIn, A.suppliers, rec, label + ' מע״מ'); }
        }
        (t.payments || []).filter(p => parts(p.date).y === year).forEach(p => {
            const l = `תשלום ${label}`;
            if (t.type === 'הכנסה') add(p.date, ref, A.bank, A.customers, p.amount, l);
            else if (t.type === 'זיכוי') add(p.date, ref, A.customers, A.bank, p.amount, 'החזר ' + label);
            else add(p.date, ref, A.suppliers, A.bank, p.amount, l);
        });
    });
    appState.authorityPayments.filter(p => parts(p.date).y === year).forEach(p => {
        seq++;
        if (p.kind.startsWith('מע')) add(p.date, String(seq), A.vatOut, A.bank, p.amount, 'תשלום מע״מ לרשות');
        else add(p.date, String(seq), A.taxAdv, A.bank, p.amount, p.kind);
    });
    return rows.sort((a, b) => a.date.localeCompare(b.date));
}
const exDmy = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const EX_JHEAD = ['תאריך', 'אסמכתא', 'חשבון חובה', 'שם חשבון חובה', 'חשבון זכות', 'שם חשבון זכות', 'סכום', 'פרטים'];
function exJournalFile(kind, year) {
    const rows = exJournal(year);
    if (!rows.length) return null;
    if (kind === 'xlsx') return xlsxBuild([{ name: 'תנועות יומן', widths: [12, 12, 14, 24, 14, 24, 14, 40], rows: [exH(EX_JHEAD), ...rows.map(r => [{ d: r.date }, Number(r.ref) || r.ref, Number(r.dr) || r.dr, r.drName, Number(r.cr) || r.cr, r.crName, { m: r.amount }, r.text])] }]);
    const cell = (v, sep) => { const t = String(v == null ? '' : v); return sep === ',' && /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t.replace(/[\t\r\n]/g, ' '); };
    const body = [EX_JHEAD, ...rows.map(r => [exDmy(r.date), r.ref, r.dr, r.drName, r.cr, r.crName, r.amount.toFixed(2), r.text])];
    if (kind === 'tsv') return new Blob([ufEnc(body.map(l => l.map(v => cell(ufClean(v), '\t')).join('\t')).join('\r\n') + '\r\n')], { type: 'text/plain' });
    return new Blob(['﻿' + body.map(l => l.map(v => cell(v, ',')).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}

/* ---- documents bundle ---- */
function exDocsHtml(year) {
    const docs = appState.documents.filter(d => parts(d.date).y === year).sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
    if (!docs.length) return null;
    const css = (document.querySelector('style') || {}).textContent || '';
    const pages = docs.map(d => { const h = docHtml(d); const i = h.indexOf('<div class="btn-row no-print">'); return `<div class="exp-page">${i > 0 ? h.slice(0, i) : h}</div>`; }).join('\n');
    const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>מסמכים ${year}</title><link href="https://fonts.googleapis.com/css2?family=Rubik:wght@300;400;500;700&display=swap" rel="stylesheet"><style>${css}
body{display:block;background:#fff;color:#111;padding:0}.exp-page{max-width:820px;margin:0 auto;padding:1rem;page-break-after:always}@media print{.exp-page{padding:0}}</style></head><body>${pages}</body></html>`;
    return new Blob([html], { type: 'text/html;charset=utf-8' });
}
function exDocsCsv(year) {
    const docs = appState.documents.filter(d => parts(d.date).y === year);
    if (!docs.length) return null;
    const head = ['סוג', 'מספר', 'תאריך', 'לקוח', 'ח.פ./ת.ז.', 'ללא מע״מ', 'מע״מ', 'סה״כ', 'מס׳ הקצאה', 'אמצעי תשלום'];
    const rows = docs.sort((a, b) => a.date.localeCompare(b.date)).map(d => [docKindTitle(d.kind), d.number, d.date, d.contact, (d.contactInfo || {}).taxId || '', d.net, d.vat, d.total, d.allocation, d.method]);
    const cell = v => typeof v === 'number' ? String(v) : csvCell(v);
    return new Blob(['﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
}

function exRun(what) {
    try {
        const y = exYear(), tag = `${y}`;
        const need = (v, msg) => { if (!v) { toast(msg || 'אין נתונים בשנה שנבחרה', true); return false; } return true; };
        const bus = (String(appState.settings.businessName || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'business').slice(0, 20);
        if (what === 'excel') { ufDownload(xlsxBuild(exWorkbookSheets(y)), `accounting_${tag}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }
        else if (what === 'docs-html') { const b = exDocsHtml(y); if (!need(b)) return; ufDownload(b, `documents_${tag}.html`); }
        else if (what === 'docs-csv') { const b = exDocsCsv(y); if (!need(b)) return; ufDownload(b, `documents_${tag}.csv`); }
        else if (what === 'uniform') { $('uf-year').value = String(y); ufExport('zip'); return; }
        else if (what === 'hash') { const b = exJournalFile('xlsx', y); if (!need(b)) return; ufDownload(b, `hashavshevet_journal_${tag}.xlsx`); }
        else if (what === 'revachit') { const b = exJournalFile('csv', y); if (!need(b)) return; ufDownload(b, `revachit_journal_${tag}.csv`); }
        else if (what === 'ardani') { const b = exJournalFile('csv', y); if (!need(b)) return; ufDownload(b, `ardani_journal_${tag}.csv`); }
        else if (what === 'priority') { const b = exJournalFile('tsv', y); if (!need(b)) return; ufDownload(b, `priority_journal_${tag}.txt`); }
        else if (what === 'accountant') {
            const enc = new TextEncoder(), files = [];
            files.push({ name: `accounting_${tag}.xlsx`, data: null, blob: xlsxBuild(exWorkbookSheets(y)) });
            const j = exJournalFile('xlsx', y); if (j) files.push({ name: `journal_${tag}.xlsx`, data: null, blob: j });
            const d = exDocsHtml(y); if (d) files.push({ name: `documents_${tag}.html`, data: null, blob: d });
            files.push({ name: `backup_${tag}.json`, data: enc.encode(JSON.stringify(appState, null, 2)) });
            try { const u = ufBuild(y, 0); files.push({ name: u.folder + '/INI.TXT', data: u.ini }, { name: u.folder + '/BKMVDATA.TXT', data: u.bkmv }); } catch (e) { /* uniform export optional */ }
            files.push({ name: 'README.txt', data: enc.encode(`חבילה לרואה חשבון - ${appState.settings.businessName} - שנת ${y}\r\naccounting_${tag}.xlsx - תנועות, מסמכים, דוח מע"מ, רווח והפסד\r\njournal_${tag}.xlsx - תנועות יומן לקליטה בתוכנת הנהלת חשבונות (מפתחות חשבון לפי הגדרות היצוא)\r\ndocuments_${tag}.html - כל המסמכים (פתיחה והדפסה כ-PDF)\r\nOPENFRMT - קבצי מבנה אחיד (אם הוגדר מספר עוסק)\r\nbackup_${tag}.json - גיבוי מלא\r\n`) });
            Promise.all(files.map(async f => ({ name: f.name, data: f.data || new Uint8Array(await f.blob.arrayBuffer()) }))).then(fs => {
                ufDownload(ufZip(fs), `accountant_${bus}_${tag}.zip`, 'application/zip');
                jrAdd('יצוא', 'מערכת', `חבילה לרואה חשבון ${y}`, `${fs.length} קבצים`); saveState(); toast('החבילה לרואה החשבון הופקה');
            }).catch(() => toast('שגיאה בהפקת החבילה', true));
            return;
        }
        jrAdd('יצוא', 'מערכת', `יצוא נתונים: ${what} ${y}`, ''); saveState();
        toast('הקובץ הופק');
    } catch (err) { toast(err.message || 'שגיאה ביצוא', true); }
}
function exRefreshUI() {
    const sel = $('ex-year');
    const years = [...new Set(appState.transactions.map(t => parts(txDate(t)).y).concat(appState.documents.map(d => parts(d.date).y)).concat(parts(todayStr()).y))].sort((a, b) => b - a);
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keep = sel.value && years.includes(Number(sel.value)) ? sel.value : String(demoY && years.includes(demoY) ? demoY : years[0]);
    sel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = keep;
    const A = exAcct();
    Object.keys(EX_ACCT_DEFAULT).forEach(k => { const el = $('ex-acct-' + k); if (el && document.activeElement !== el) el.value = A[k]; });
}
function exSaveAcct() {
    const a = {};
    Object.keys(EX_ACCT_DEFAULT).forEach(k => { const v = String($('ex-acct-' + k).value || '').replace(/[^\w-]/g, '').slice(0, 12); a[k] = v || EX_ACCT_DEFAULT[k]; });
    if (!/^\d+$/.test(a.expenses)) a.expenses = EX_ACCT_DEFAULT.expenses;
    appState.exportCfg = { acct: a };
    saveState(); exRefreshUI();
}

/* =========================================================
   REPORTS CENTER (printable reports)
   ========================================================= */
function rptRange() {
    const y = Number($('rpt-year').value) || parts(todayStr()).y, r = $('rpt-range').value;
    const q = { q1: ['01-01', '03-31', 'רבעון 1'], q2: ['04-01', '06-30', 'רבעון 2'], q3: ['07-01', '09-30', 'רבעון 3'], q4: ['10-01', '12-31', 'רבעון 4'] }[r];
    return q ? { y, from: `${y}-${q[0]}`, to: `${y}-${q[1]}`, label: `${q[2]} ${y}` } : { y, from: `${y}-01-01`, to: `${y}-12-31`, label: `שנת ${y}` };
}
function rptHead(title, sub, label) {
    const st = appState.settings;
    const kindName = businessTypeLabel(st);
    return `<div class="frm-top"><div><h1>${title}</h1><div class="frm-sub">${sub}</div></div>
        <div style="text-align:left"><strong>${esc(st.businessName || 'שם העסק')}</strong><div class="frm-sub">${kindName} ${esc(st.businessId)}</div>${st.address ? `<div class="frm-sub">${esc(st.address)}</div>` : ''}</div></div>
        <div class="frm-meta"><div><span class="k">תקופה</span><span class="v">${esc(label)}</span></div><div><span class="k">מספר עוסק / ח.פ.</span><span class="v">${esc(st.businessId) || '—'}</span></div><div><span class="k">תאריך הפקה</span><span class="v">${formatDate(todayStr())}</span></div></div>`;
}
function rptWrap(inner) {
    const st = appState.settings, accent = /^#[0-9a-f]{6}$/i.test(st.docColor || '') ? st.docColor : '#1e3a8a';
    return `<div class="frm" style="--doc-accent:${accent}">${activeProfile().demo ? '<div style="color:#b91c1c;font-weight:700;margin-bottom:.6rem">דוח הדגמה – נתונים פיקטיביים</div>' : ''}${inner}<div class="frm-foot">הופק באמצעות פינקסלי · חישוב עזר, אינו תחליף לדוח של רואה חשבון</div></div>${frmBtns}`;
}
const rptTd = (v, cls) => `<td${cls ? ` class="${cls}"` : ''}>${v}</td>`;

function rptItemsData(from, to) {
    const map = {};
    appState.documents.filter(d => ['invoice', 'invoice_receipt', 'credit', 'deal'].includes(d.kind) && d.date >= from && d.date <= to).forEach(d => {
        const sg = d.kind === 'credit' ? -1 : 1;
        d.items.forEach(i => {
            const prod = i.productId && appState.products.find(p => p.id === i.productId);
            const key = prod ? 'p:' + prod.id : 'd:' + String(i.desc).trim();
            const o = map[key] || (map[key] = { name: prod ? prod.name : String(i.desc).trim(), sku: prod ? prod.sku : '', qty: 0, rev: 0, cost: 0 });
            o.qty += sg * i.qty;
            o.rev += sg * round2(i.qty * i.price);
            if (prod && prod.kind === 'product') o.cost += sg * i.qty * prod.cost;
        });
    });
    return Object.values(map).map(o => ({ ...o, qty: round2(o.qty), rev: round2(o.rev), cost: round2(o.cost), profit: round2(o.rev - o.cost) })).sort((a, b) => b.rev - a.rev);
}
function rptItemsSales() {
    const r = rptRange(), rows = rptItemsData(r.from, r.to), tot = rows.reduce((a, o) => ({ qty: a.qty + o.qty, rev: a.rev + o.rev, cost: a.cost + o.cost }), { qty: 0, rev: 0, cost: 0 });
    return rptWrap(`${rptHead('דוח מכירות פריטים', 'כמויות, הכנסות ורווחיות לפי פריט', r.label)}
        <table><thead><tr><th>#</th><th>מק״ט</th><th>פריט</th><th>כמות</th><th>הכנסה (ללא מע״מ)</th><th>עלות</th><th>רווח</th><th>% מההכנסות</th></tr></thead><tbody>
        ${rows.length ? rows.map((o, i) => `<tr>${rptTd(i + 1, 'ln')}${rptTd(esc(o.sku))}${rptTd(esc(o.name))}${rptTd(o.qty, 'n')}${rptTd(fmtMoney(o.rev), 'n')}${rptTd(o.cost ? fmtMoney(o.cost) : '—', 'n')}${rptTd(o.cost ? fmtMoney(o.profit) : '—', 'n')}${rptTd(tot.rev ? Math.round(o.rev / tot.rev * 1000) / 10 + '%' : '—', 'n')}</tr>`).join('') : '<tr><td colspan="8" style="text-align:center;color:#777">אין מכירות בתקופה</td></tr>'}
        <tr class="sum"><td></td><td></td><td>סה״כ</td>${rptTd(round2(tot.qty), 'n')}${rptTd(fmtMoney(tot.rev), 'n')}${rptTd(fmtMoney(tot.cost), 'n')}${rptTd(fmtMoney(tot.rev - tot.cost), 'n')}<td></td></tr></tbody></table>
        <div class="frm-pay">העלות מחושבת לפי עלות המוצר שהוגדרה במלאי. פריטים חופשיים (ללא מוצר) מוצגים ללא עלות.</div>`);
}
function rptItemsDash() {
    const r = rptRange(), rows = rptItemsData(r.from, r.to), max = Math.max(1, ...rows.map(o => o.rev));
    const totRev = rows.reduce((a, o) => a + o.rev, 0), totCost = rows.reduce((a, o) => a + o.cost, 0);
    const top = rows[0];
    const low = appState.products.filter(p => p.kind === 'product' && p.minStock > 0 && p.stock <= p.minStock);
    const kpi = (l, v) => `<div style="flex:1;min-width:140px;background:#f3f5f9;border-radius:10px;padding:.6rem .8rem"><div class="frm-sub">${l}</div><div style="font-family:'Frank Ruhl Libre',serif;font-size:1.4rem;font-weight:700">${v}</div></div>`;
    return rptWrap(`${rptHead('דאשבורד פריטים', 'הפריטים המובילים, רווחיות ומלאי', r.label)}
        <div style="display:flex;gap:.7rem;flex-wrap:wrap;margin-bottom:1rem">${kpi('פריטים שנמכרו', rows.length)}${kpi('הכנסות', fmtMoney(totRev))}${kpi('רווח גולמי (פריטים עם עלות)', fmtMoney(rows.filter(o => o.cost).reduce((a, o) => a + o.profit, 0)))}${kpi('הפריט המוביל', top ? esc(top.name) : '—')}</div>
        <h3>הכנסות לפי פריט (8 המובילים)</h3>
        ${rows.slice(0, 8).map(o => `<div style="display:grid;grid-template-columns:170px 1fr 110px;gap:.6rem;align-items:center;margin:.3rem 0"><span>${esc(o.name)}</span><div style="background:#e8edf6;border-radius:4px;height:14px"><div style="width:${Math.max(2, o.rev / max * 100)}%;height:14px;border-radius:4px;background:var(--doc-accent)"></div></div><span class="n" style="text-align:left;font-variant-numeric:tabular-nums">${fmtMoney(o.rev)}</span></div>`).join('') || '<div class="frm-sub">אין מכירות בתקופה</div>'}
        <h3>מלאי נמוך</h3>
        <table class="sm"><thead><tr><th>מק״ט</th><th>מוצר</th><th>במלאי</th><th>מינימום</th></tr></thead><tbody>${low.length ? low.map(p => `<tr>${rptTd(esc(p.sku))}${rptTd(esc(p.name))}${rptTd(p.stock, 'n')}${rptTd(p.minStock, 'n')}</tr>`).join('') : '<tr><td colspan="4" style="text-align:center;color:#777">אין מוצרים במלאי נמוך</td></tr>'}</tbody></table>`);
}
function rptDebtors() {
    const today = todayStr(), buckets = ['לא באיחור', '1–30', '31–60', '61–90', 'מעל 90'];
    const bi = d => d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4;
    const by = {}, list = [];
    appState.transactions.filter(t => t.type === 'הכנסה' && isOpen(t)).forEach(t => {
        const due = t.dueDate || t.date, late = daysBetween(due, today), k = bi(late), bal = balanceOf(t);
        const o = by[t.contact || '—'] || (by[t.contact || '—'] = { name: t.contact || '—', b: [0, 0, 0, 0, 0] });
        o.b[k] += bal; list.push({ t, due, late, bal });
    });
    const rows = Object.values(by).map(o => ({ ...o, total: round2(o.b.reduce((a, x) => a + x, 0)) })).sort((a, b) => b.total - a.total);
    const col = [0, 1, 2, 3, 4].map(i => round2(rows.reduce((a, o) => a + o.b[i], 0))), grand = round2(col.reduce((a, x) => a + x, 0));
    return rptWrap(`${rptHead('דוח חייבים', 'יתרות לקבל מלקוחות לפי גיל החוב', 'נכון ל-' + formatDate(today))}
        <table><thead><tr><th>לקוח</th>${buckets.map(b => `<th>${b}</th>`).join('')}<th>סה״כ</th></tr></thead><tbody>
        ${rows.length ? rows.map(o => `<tr>${rptTd(esc(o.name))}${o.b.map(x => rptTd(x ? fmtMoney(x) : '—', 'n')).join('')}${rptTd(fmtMoney(o.total), 'n')}</tr>`).join('') : '<tr><td colspan="7" style="text-align:center;color:#777">אין חובות פתוחים</td></tr>'}
        <tr class="sum"><td>סה״כ</td>${col.map(x => rptTd(fmtMoney(x), 'n')).join('')}${rptTd(fmtMoney(grand), 'n')}</tr></tbody></table>
        <h3>פירוט חשבוניות פתוחות</h3>
        <table class="sm"><thead><tr><th>לקוח</th><th>מסמך</th><th>תאריך</th><th>פירעון</th><th>ימי איחור</th><th>יתרה</th></tr></thead><tbody>${list.sort((a, b) => b.late - a.late).map(x => `<tr>${rptTd(esc(x.t.contact))}${rptTd(esc(x.t.doc))}${rptTd(formatDate(x.t.date))}${rptTd(formatDate(x.due))}${rptTd(x.late > 0 ? x.late : '—', 'n')}${rptTd(fmtMoney(x.bal), 'n')}</tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#777">—</td></tr>'}</tbody></table>`);
}
function rptIncome() {
    const r = rptRange();
    const list = appState.transactions.filter(t => t.type !== 'הוצאה' && txDate(t) >= r.from && txDate(t) <= r.to);
    const months = {}, cust = {};
    list.forEach(t => {
        const sg = signOf(t), m = txDate(t).slice(0, 7);
        const a = months[m] || (months[m] = { n: 0, net: 0, vat: 0, total: 0 });
        a.n += t.type === 'הכנסה' ? 1 : 0; a.net += sg * netOf(t); a.vat += sg * vatOf(t); a.total += sg * t.total;
        const c = cust[t.contact || '—'] || (cust[t.contact || '—'] = { n: 0, net: 0, total: 0 });
        c.n += t.type === 'הכנסה' ? 1 : 0; c.net += sg * netOf(t); c.total += sg * t.total;
    });
    const mr = Object.keys(months).sort(), tot = mr.reduce((a, k) => ({ n: a.n + months[k].n, net: a.net + months[k].net, vat: a.vat + months[k].vat, total: a.total + months[k].total }), { n: 0, net: 0, vat: 0, total: 0 });
    const cr = Object.entries(cust).sort((a, b) => b[1].net - a[1].net);
    return rptWrap(`${rptHead('דוח הכנסות', 'הכנסות לפי חודש ולפי לקוח (בניכוי זיכויים)', r.label)}
        <table><thead><tr><th>חודש</th><th>מסמכים</th><th>ללא מע״מ</th><th>מע״מ</th><th>סה״כ</th></tr></thead><tbody>
        ${mr.length ? mr.map(k => `<tr>${rptTd(`${k.slice(5)}/${k.slice(0, 4)}`)}${rptTd(months[k].n, 'n')}${rptTd(fmtMoney(months[k].net), 'n')}${rptTd(fmtMoney(months[k].vat), 'n')}${rptTd(fmtMoney(months[k].total), 'n')}</tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:#777">אין הכנסות בתקופה</td></tr>'}
        <tr class="sum"><td>סה״כ</td>${rptTd(tot.n, 'n')}${rptTd(fmtMoney(tot.net), 'n')}${rptTd(fmtMoney(tot.vat), 'n')}${rptTd(fmtMoney(tot.total), 'n')}</tr></tbody></table>
        <h3>לפי לקוח</h3>
        <table class="sm"><thead><tr><th>#</th><th>לקוח</th><th>מסמכים</th><th>ללא מע״מ</th><th>סה״כ</th><th>% מההכנסות</th></tr></thead><tbody>${cr.map(([n, c], i) => `<tr>${rptTd(i + 1, 'ln')}${rptTd(esc(n))}${rptTd(c.n, 'n')}${rptTd(fmtMoney(c.net), 'n')}${rptTd(fmtMoney(c.total), 'n')}${rptTd(tot.net ? Math.round(c.net / tot.net * 1000) / 10 + '%' : '—', 'n')}</tr>`).join('')}</tbody></table>`);
}
function rptExpenses() {
    const r = rptRange();
    const list = appState.transactions.filter(t => t.type === 'הוצאה' && txDate(t) >= r.from && txDate(t) <= r.to);
    const cat = {}, sup = {};
    list.forEach(t => {
        const k = t.category || 'ללא קטגוריה', c = cat[k] || (cat[k] = { n: 0, net: 0, vat: 0, total: 0 });
        c.n++; c.net += netOf(t); c.vat += vatOf(t); c.total += t.total;
        const q = t.contact || '—', u = sup[q] || (sup[q] = { n: 0, net: 0, total: 0 });
        u.n++; u.net += netOf(t); u.total += t.total;
    });
    const cr = Object.entries(cat).sort((a, b) => b[1].net - a[1].net), sr = Object.entries(sup).sort((a, b) => b[1].net - a[1].net);
    const tot = cr.reduce((a, [, c]) => ({ n: a.n + c.n, net: a.net + c.net, vat: a.vat + c.vat, total: a.total + c.total }), { n: 0, net: 0, vat: 0, total: 0 });
    return rptWrap(`${rptHead('דוח הוצאות', 'הוצאות לפי קטגוריה ולפי ספק', r.label)}
        <table><thead><tr><th>קטגוריה</th><th>תנועות</th><th>ללא מע״מ</th><th>מע״מ</th><th>סה״כ</th><th>% מההוצאות</th></tr></thead><tbody>
        ${cr.length ? cr.map(([k, c]) => `<tr>${rptTd(esc(k))}${rptTd(c.n, 'n')}${rptTd(fmtMoney(c.net), 'n')}${rptTd(fmtMoney(c.vat), 'n')}${rptTd(fmtMoney(c.total), 'n')}${rptTd(tot.net ? Math.round(c.net / tot.net * 1000) / 10 + '%' : '—', 'n')}</tr>`).join('') : '<tr><td colspan="6" style="text-align:center;color:#777">אין הוצאות בתקופה</td></tr>'}
        <tr class="sum"><td>סה״כ</td>${rptTd(tot.n, 'n')}${rptTd(fmtMoney(tot.net), 'n')}${rptTd(fmtMoney(tot.vat), 'n')}${rptTd(fmtMoney(tot.total), 'n')}<td></td></tr></tbody></table>
        <h3>לפי ספק</h3>
        <table class="sm"><thead><tr><th>#</th><th>ספק</th><th>תנועות</th><th>ללא מע״מ</th><th>סה״כ</th></tr></thead><tbody>${sr.map(([n, c], i) => `<tr>${rptTd(i + 1, 'ln')}${rptTd(esc(n))}${rptTd(c.n, 'n')}${rptTd(fmtMoney(c.net), 'n')}${rptTd(fmtMoney(c.total), 'n')}</tr>`).join('')}</tbody></table>`);
}
function rptLedger() {
    const r = rptRange();
    const list = appState.transactions.filter(t => txDate(t) >= r.from && txDate(t) <= r.to).sort((a, b) => txDate(a) < txDate(b) ? -1 : txDate(a) > txDate(b) ? 1 : 0);
    let run = 0, inc = 0, exp = 0;
    const rows = list.map(t => {
        const sg = signOf(t), isExp = t.type === 'הוצאה', amt = round2(t.total);
        const signed = isExp ? -amt : sg * amt;
        run = round2(run + signed); if (signed >= 0) inc += signed; else exp -= signed;
        return `<tr>${rptTd(formatDate(txDate(t)))}${rptTd(esc(t.type))}${rptTd(esc(t.doc || ''))}${rptTd(esc(t.contact || '—'))}${rptTd(esc(t.category || ''))}${rptTd(signed >= 0 ? fmtMoney(signed) : '', 'n')}${rptTd(signed < 0 ? fmtMoney(-signed) : '', 'n')}${rptTd(fmtMoney(run), 'n')}</tr>`;
    });
    return rptWrap(`${rptHead('יומן תנועות כרונולוגי', 'כל התנועות לפי תאריך עם יתרה מצטברת (לפי תאריך החשבונית, לא לפי תשלום בפועל)', r.label)}
        <table class="sm"><thead><tr><th>תאריך</th><th>סוג</th><th>מסמך</th><th>לקוח / ספק</th><th>קטגוריה</th><th>זכות (הכנסה)</th><th>חובה (הוצאה)</th><th>יתרה</th></tr></thead><tbody>
        ${rows.join('') || '<tr><td colspan="8" style="text-align:center;color:#777">אין תנועות בתקופה</td></tr>'}
        <tr class="sum"><td colspan="5">סה״כ</td>${rptTd(fmtMoney(inc), 'n')}${rptTd(fmtMoney(exp), 'n')}${rptTd(fmtMoney(run), 'n')}</tr></tbody></table>`);
}
/* Form 1301 field map. Structure follows the official 1301 form for tax year 2025 (the latest published; the 2026 form is published by the
   Tax Authority in early 2027) with cross-checks against earlier years. Item numbers are omitted on purpose (they shift between years).
   Row: [description, registered-code, spouse-code, flags]. Flags: auto = computed from books, cnt = integer, txt = text, u = column order / mapping unverified. */
const F13_PAIRS = 'u';
const F1301 = [
    { id: 'c', title: 'ג. הכנסות מיגיעה אישית החייבות בשיעורי מס רגילים', est: 'inc', rows: [
        ['הכנסה מעסק או ממשלח יד (מחושב מנספח ההכנסה שלהלן, כולל פיצויי "חרבות ברזל" אם יש)', '150', '170', 'auto'],
        ['קצבאות ביטוח לאומי כעצמאי החייבות במס (מילואים, לידה, פגיעה בעבודה וכד׳)', '250', '270'],
        ['קצבאות ביטוח לאומי כשכיר שלא נכללו בטופס 106 (אבטלה וכד׳)', '196', '194', 'u'],
        ['משכורת / שכר עבודה (לא כולל עבודת משמרות בתעשייה)', '158', '172', 'u'],
        ['עבודת משמרות בתעשייה (השכר המלא)', '068', '069'],
        ['מענקי פרישה וקצבאות – החלק החייב', '258', '272'],
        ['מענקי פרישה שאושרה פריסתם (סעיף 8(ג)) – הסכום לשנה זו', '358', '372'],
        ['שכירות נכס ששימש בעסק מעל 10 שנים (נספח ב׳)', '120', '220'],
        ['הכנסות אחרות מיגיעה אישית (30% / 47% / 25% / 10% – לפי טבלת הטופס)', '080', '077', 'u']] },
    { id: 'd', title: 'ד. הכנסות חייבות בשיעורי מס רגילים (שאינן מיגיעה אישית)', est: 'inc', rows: [
        ['הכנסה מנכס מגורים (לא חברת בית)', '059', '201'],
        ['הכנסה מחברת בית שחולקה (סעיף 64)', '159', '202'],
        ['הכנסה מחברה משפחתית (שאינה מיגיעה אישית)', '367', '204'],
        ['הכנסות אחרות שאינן מיגיעה אישית', '167', '205']] },
    { id: 'e', title: 'ה. הכנסות בשיעורי מס מיוחדים (נכללות בחישוב המשוער לפי השיעור המצוין)', est: 'spec', rows: [
        ['פטנט או הכנסה לאחר פטירה – מס מוגבל ל-40%', '061', '214'],
        ['ריבית ני״ע, ריבית/רווחי קופות גמל ודיבידנד ממפעל מאושר – 15%', '060', '211'],
        ['דיבידנד ממפעל מועדף / מאושר / בניין מאושר – 20%', '173', '275'],
        ['ריבית ני״ע וקופות גמל – מס מוגבל ל-20%', '067', '228'],
        ['ריבית ני״ע וקופות גמל – מס מוגבל ל-25%', '157', '257'],
        ['דיבידנד ורווחי מניות בנות פדיון – 25%', '141', '241'],
        ['דיבידנד לבעל מניות מהותי והכנסות אחרות – 30%', '055', '212'],
        ['ריבית ני״ע ומניות בנות פדיון (החלק החייב) – 35%', '050', '051', 'u'],
        ['משיכות שלא כדין מקופות גמל – 35%', '213', '313', 'u'],
        ['ריבית מפיקדונות ותכניות חיסכון – 15%', '078', '217'],
        ['ריבית מפיקדונות ותכניות חיסכון – מס מוגבל ל-20%', '126', '226'],
        ['ריבית מפיקדונות ותכניות חיסכון – מס מוגבל ל-25%', '142', '242'],
        ['דיבידנד מזוהה לבעל שליטה בחברה זרה – 23%', '174', '276'],
        ['שכר דירה למגורים / חוק האנרגיות המתחדשות – 10%', '222', '284'],
        ['שכר דירה בחו״ל (סעיף 122א) – 15%', '225', '285'],
        ['הימורים, הגרלות ופרסים – 35%', '227', '286'],
        ['שכר דירה – חוק האנרגיות המתחדשות – 31%', '335', '337'],
        ['הכנסה לפי חוק הקצאת חיסכון פנסיוני – 20%', '288', '338']] },
    { id: 'f', title: 'ו. רווחי מוסד כספי', est: '', rows: [['רווח מוסד כספי (לאחר התאמת שדות 150/170)', '032', '163']] },
    { id: 'g', title: 'ז. נתונים נוספים על העסק', est: '', rows: [
        ['הכנסה פטורה לפי סעיף 9(5) המקוזזת מהכנסה מעסק בלבד', '184', '185'],
        ['הפסדים המקוזזים מהכנסה מעסק בלבד', '186', '187'],
        ['מחזור העסק (ללא מע״מ) – מחושב מהספרים', '238', '239', 'autoT']] },
    { id: 'h', title: 'ח–ט. רווח הון, משבח מקרקעין והכנסות מחו״ל', est: '', rows: [
        ['מספר טפסי רווח הון ומשבח המצורפים', '054', null, 'cnt'],
        ['סך תמורות רווח הון ומשבח (למעט ני״ע רשומים)', '056', null],
        ['סך תמורות רווחי ני״ע רשומים (נספחים ג, ג1, ג2)', '256', null],
        ['סך הכנסות מחו״ל (נספח ד)', '290', null]] },
    { id: 'i', title: 'י. הכנסות ורווחים פטורים ובלתי חייבים', est: '', rows: [
        ['הכנסה פטורה לפי סעיף 9(5) (נכה 100%)', '109', null],
        ['הכנסה פטורה משכר דירה למגורים', '209', '332', 'u'],
        ['דיבידנד בפועל שמקורו בדיבידנד מזוהה (תקנה 3(ה))', '083', '309']] },
    { id: 'j', title: 'יא. פרטים נוספים ויתרות להעברה לשנת 2027 (נתוני אמת – מהדוח הקודם והעסק)', est: '', rows: [
        ['הפסדים עסקיים מועברים (לא כולל חו״ל)', '079', null],
        ['הפסדי שכירות מועברים (לא כולל חו״ל)', '166', null],
        ['הפסדי חו״ל מועברים (נספח ד)', '179', null],
        ['הפסדי הון שלא נוצלו (לא כולל חו״ל)', '299', null],
        ['הפסדי הון מני״ע שנוצרו עד 31.12.05', '160', null],
        ['הפסד הון מקוזז מהשקעה בחברת מו״פ', '155', '199'],
        ['חלוקות מנאמנות (פטורות / חייבות)', '271', null],
        ['משיכה מחברה כדיבידנד – סעיף 3(ט1)', '350', null]] },
    { id: 'k', title: 'יב. ניכויים אישיים (יש להזין את הסכום המותר לניכוי – נכלל בחישוב המשוער)', est: 'ded', rows: [
        ['ביטוח מפני אובדן כושר עבודה – על הכנסה מעסק', '112', '113'],
        ['ביטוח אובדן כושר עבודה לשכיר (לפי טופס 134)', '206', '207'],
        ['קרן השתלמות לעצמאי', '136', '137'],
        ['קרן השתלמות על משכורת שהמעביד הפקיד עליה', '218', '219'],
        ['קרן פנסיה כחבר עצמאי', '135', '180'],
        ['ביטוח לאומי ששולם על הכנסה שאינה מעבודה', '030', '089'],
        ['מימון מחקר מדעי לפי סעיף 20א', '005', '006'],
        ['השקעה בחיפושי נפט (טופס 858י)', '116', '117'],
        ['השקעה בסרטים', '118', '119'],
        ['הכנסה מבוטחת: משכורת המזכה בפנסיה', '245', '244'],
        ['הפקדות מעביד לקרן פנסיה', '248', '249'],
        ['הפחתה זמנית של דמי הבראה', '011', '012']] },
    { id: 'l', title: 'יג. נקודות זיכוי – נתונים לתעתוק (מספרים, חודשים ותאריכים לפי הוראות הטופס)', est: '', rows: [
        ['תושב ישראל', '020', null, 'cnt'],
        ['בן/בת זוג – חישוב נפרד / נקודת זיכוי (גיל פרישה, עיוור או נכה)', '021', null],
        ['בן/בת זוג שעוזר להפקת הכנסה מעסק', '025', null],
        ['ילדים (לפי גיל וטבלת הטופס) – רשום', '260', '262', 'u'],
        ['ילדים (גיל שנה קודמת) – רשום', '190', '291', 'u'],
        ['ילדים – ילד יחיד / הורה יחיד', '022', null, 'u'],
        ['הורה יחיד – ילדים בחזקתו המקבלים קצבת ילדים', '026', null],
        ['השתתפות בגידול ילד (הורה שאינו משמורן)', '028', '029', 'u'],
        ['מזונות לבן/בת זוג לשעבר (למי שנישא בשנית)', '153', null],
        ['ילדים בעלי מוגבלות – מספר', '023', '131', 'u'],
        ['עולה חדש – תאריך עלייה', '296', null, 'txt'],
        ['תושב חוזר – תאריך חזרה', '295', null, 'txt'],
        ['חייל משוחרר – חודשי שירות', '124', '024', 'cnt u'],
        ['חייל משוחרר – תאריכי שחרור', '324', '224', 'txt u'],
        ['סיום לימודים אקדמיים / מקצועיים / התמחות (טופס 119) – קוד', '182', '181', 'cnt u']] },
    { id: 'm', title: 'יד. זיכויים אישיים בעד תשלומים (נכללים בחישוב המשוער לפי השיעורים שבתחתית הדף)', est: 'cred', rows: [
        ['ביטוח חיים', '036', '081'],
        ['ביטוח קצבת שאירים', '140', '240'],
        ['קרן פנסיה – כחבר שכיר', '045', '086'],
        ['קרן פנסיה – כחבר עצמאי', '268', '269'],
        ['החזקת קרוב במוסד', '132', '232'],
        ['תרומות למוסדות ציבור בישראל (סעיף 46)', '037', '237'],
        ['תרומות למוסדות בארה״ב (עד 25% מהכנסה מארה״ב)', '046', '048'],
        ['תרומות מ-3 השנים הקודמות מעל התקרה', '364', '292'],
        ['הוצאות להנצחת חלל', '143', '144'],
        ['השקעות בחברות מו״פ (טופס 991)', '155', '199'],
        ['תושבי אילת – הכנסה מיגיעה אישית שהופקה באילת', '139', '183'],
        ['זיכוי ממס חברות לפי סעיף 62א(ג2)(5)', '100', null]] },
    { id: 'n', title: 'טו. מחזור למקדמות, ניכויים במקור ומס שבח', est: 'wh', rows: [
        ['סך המחזור (ללא מע״מ) מכל העסקים ומקורות ההכנסה בשיעורים רגילים – מחושב מהספרים', '294', null, 'autoT'],
        ['מס הכנסה שנוכה משכר ומקצבאות (טפסי 106)', '042', null],
        ['ניכוי במקור מריבית (פריטי 21–23, צרפו אישורים)', '043', null],
        ['סך סכומים שנוכו במקור מהכנסות אחרות (לא כולל מקדמות ומס זר)', '040', null],
        ['סה״כ ניכויים במקור (לפי הטופס – בדקו מול סכום 042+043+040)', '115', null, 'u'],
        ['מס שבח שנקבע בשומת שבח (קרן בלבד)', '041', null]] }
];
/* tax rates applied to special-rate income (registered column) – update yearly */
const F13_SPECIAL = { '061': .40, '060': .15, '173': .20, '067': .20, '157': .25, '141': .25, '055': .30, '050': .35, '213': .35, '078': .15, '126': .20, '142': .25, '174': .23, '222': .10, '225': .15, '227': .35, '335': .31, '288': .20 };
/* personal-credit rates (section 45A / 46) – estimates only; official ceilings are not applied */
const F13_CREDIT = { '036': .25, '140': .25, '045': .35, '268': .35, '037': .35, '046': .35, '364': .35, '132': .35 };
const F13_DON_MIN = 207;
const F13_KEYS = /^(\d{3}|dep|lossUsed|addBack|addInc|ptsTotal)$/;
function f13Appendix(y, asOf, c) {
    const pl = plFor(y, asOf), n = k => num(c[k], 0);
    const base = pl.taxableProfit + n('addBack') + n('addInc') - n('dep');
    const lossUsed = Math.min(n('lossUsed'), Math.max(0, base));
    const profit = base - lossUsed;
    return { pl, base, lossUsed, profit, taxable: Math.max(0, profit) };
}
function f13Auto(y, asOf, c) {
    const ap = f13Appendix(y, asOf, c || {});
    return { ap, auto: { '150': ap.taxable, '238': ap.pl.revenue, '294': ap.pl.revenue } };
}
function f13Collect(y) {
    const asOf = y >= parts(todayStr()).y ? todayStr() : `${y}-12-31`, d = appState.f1301[y] || {}, c = d.c || {}, t = d.t || {}, { auto } = f13Auto(y, asOf, c);
    const rows = [];
    F1301.forEach(sec => sec.rows.forEach(r => [[r[1], 'a'], [r[2], 'b']].forEach(([code, col]) => {
        if (!code) return;
        rows.push({ sec: sec.title, text: r[0], code, col, val: String(r[3] || '').includes('txt') ? (t[code] || '') : (auto[code] !== undefined ? auto[code] : num(c[code], 0)) });
    })));
    ['277', '278'].forEach(k => rows.push({ sec: 'א. פרטים כלליים', text: k === '277' ? 'מספר חשבון בנק להחזר' : 'קוד בנק וסניף', code: k, col: 'a', val: t[k] || '' }));
    return rows;
}
function rpt1301() {
    const st = appState.settings, r = rptRange(), y = r.y, curY = parts(todayStr()).y;
    if (st.businessType === 'company') return rptWrap(`${rptHead('טופס 1301', 'דוח שנתי ליחיד', `שנת ${y}`)}<div class="frm-pay">טופס 1301 מיועד ליחיד. חברה בע״מ מגישה דוח שנתי בטופס 1214 – אינו נתמך כאן.</div>`);
    if (st.businessType === 'amuta') return rptWrap(`${rptHead('דיווחי עמותה', 'דוח כספי / דיווח מס', `שנת ${y}`)}<div class="frm-pay">לא מופק כאן דוח שנתי מלא לעמותה. יש לבחון את חובות הדיווח של העמותה, דוחות כספיים, ניהול ספרים וניכויים לפי מעמדה והיקף פעילותה.</div>`);
    if (st.businessType === 'small') return rptWrap(`${rptHead('בעל עסק זעיר', 'דף עזר למסלול הדיווח המקוצר', `שנת ${y}`)}<div class="frm-pay">מסך זה אינו מגיש דיווח מקוצר ואינו מאמת זכאות. יש לבצע תיאום מס ודיווח במסלול הרלוונטי באתר רשות המסים. מחזור בפינקסלי אינו אישור לזכאות; ניכוי 30% אינו מוחל כאן כהכרה מאושרת.</div>`);
    const asOf = y >= curY ? todayStr() : `${y}-12-31`, d = appState.f1301[y] || {}, c = d.c || {}, t = d.t || {};
    const { ap, auto } = f13Auto(y, asOf, c), pl = ap.pl;
    const partial = y >= curY && parts(asOf).m < 12;
    const val = code => auto[code] !== undefined ? auto[code] : num(c[code], 0);
    const W = v => Math.round(v).toLocaleString('he-IL');
    const sumCodes = (secId, col) => F1301.find(x => x.id === secId).rows.reduce((a, row) => { const code = row[col === 'a' ? 1 : 2]; return a + (code ? val(code) : 0); }, 0);
    const warn = '<span title="סדר העמודות / מיפוי השדה לא אומת מול הטופס הרשמי – בדקו לפני הזנה" style="color:#b45309;margin-inline-start:4px">⚠</span>';
    const cell = (code, flag) => {
        flag = flag || '';
        if (!code) return '<td class="n" style="background:#f3f4f6"></td>';
        const f = flag.includes('auto') ? 'auto' : '';
        const body = auto[code] !== undefined ? `<span class="f13v" title="מחושב מהספרים">${W(auto[code])}</span>`
            : flag.includes('txt') ? `<input class="f13-in" type="text" maxlength="30" data-f13t="${code}" value="${esc(t[code] || '')}">`
            : `<input class="f13-in" type="number" min="0" step="${flag.includes('cnt') ? 1 : 'any'}" data-f13="${code}" value="${c[code] ? c[code] : ''}" placeholder="0">`;
        return `<td class="n"><span class="f13no">${code}</span>${body}</td>`;
    };
    const section = sec => { const two = sec.rows.some(x => x[2]); return `<h3>${sec.title}</h3><table class="sm"><thead><tr><th>סעיף</th><th>${two ? 'בן/בת הזוג הרשום/ה' : 'סכום / נתון'}</th>${two ? '<th>בן/בת הזוג</th>' : ''}</tr></thead><tbody>${sec.rows.map(x => `<tr><td>${x[0]}${String(x[3] || '').includes('u') ? warn : ''}</td>${cell(x[1], x[3])}${two ? cell(x[2], x[3]) : ''}</tr>`).join('')}</tbody></table>`; };
    // ---- estimate (registered spouse only) ----
    const incomeReg = sumCodes('c', 'a') + sumCodes('d', 'a');
    const niC = niCalc(Math.max(0, val('150'))), niDed = niC.ni * TAX.niDeductShare;
    const dedEntered = sumCodes('k', 'a');
    const taxable = Math.max(0, incomeReg - niDed - dedEntered);
    const gross = bracketTax(taxable);
    const points = c.ptsTotal > 0 ? c.ptsTotal : st.creditPoints, ptsCredit = points * TAX.creditPointYear;
    let personal = 0; const credLines = [];
    F1301.find(x => x.id === 'm').rows.forEach(row => {
        const code = row[1], rate = F13_CREDIT[code]; if (!rate) return;
        let v = val(code); if (['037', '046', '364'].includes(code) && v < F13_DON_MIN) v = 0;
        if (v) { personal += v * rate; credLines.push(`${row[0].split(' (')[0]} ${W(v)} × ${Math.round(rate * 100)}%`); }
    });
    const afterPts = Math.max(0, gross - ptsCredit), regTax = Math.max(0, afterPts - personal);
    let special = 0; Object.keys(F13_SPECIAL).forEach(code => { special += val(code) * F13_SPECIAL[code]; });
    const tax = regTax + special;
    const paid = appState.authorityPayments.filter(p => parts(p.date).y === y);
    const sumKind = k => round2(paid.filter(p => p.kind.startsWith(k)).reduce((a, p) => a + p.amount, 0));
    const adv = sumKind('מס הכנסה'), niPaid = sumKind('ביטוח לאומי'), wh = val('042') + val('043') + val('040');
    const bal = round2(tax - adv - wh);
    const row = (tx, v, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${tx}</td><td class="n">${v}</td></tr>`;
    const inRow = (label, key, hint) => `<tr><td>${label}${hint ? `<div class="frm-sub">${hint}</div>` : ''}</td><td class="n"><input class="f13-in" type="number" min="0" step="any" data-f13="${key}" value="${c[key] ? c[key] : ''}" placeholder="0"></td></tr>`;
    const lossNow = ap.base < 0 ? -ap.base : 0;
    const kindName = businessTypeLabel(st);
    const yearNote = y >= 2026 ? `טופס 1301 לשנת המס ${y} יפורסם ע״י רשות המסים רק בתחילת ${y + 1}. הדף בנוי לפי טופס 2025 (העדכני ביותר שפורסם) ועם פרמטרי המס של ${y}; יש לבדוק מול הטופס כשיפורסם.` : `הדף בנוי לפי מבנה טופס 1301 של שנת 2025; לשנת ${y} יש לוודא קודים מול הטופס הרשמי.`;
    const catRows = Object.keys(pl.cats).sort().map(k => row(esc(k), W(-pl.cats[k]))).join('');
    const bs = balanceAt(`${y}-12-31` > todayStr() ? todayStr() : `${y}-12-31`);
    return rptWrap(`${rptHead('דוח שנתי ליחיד – דף עזר לטופס 1301', `הכנה להזנת הנתונים בדוח השנתי · שנת מס ${y}`, `שנת מס ${y}`)}
        <style>.f13no{display:inline-block;min-width:34px;background:#1e3a8a;color:#fff;font-size:.72rem;border-radius:4px;padding:1px 5px;margin-inline-end:6px;text-align:center}.f13v{font-weight:700}.f13-in{width:120px;padding:.2rem .4rem;border:1px solid #bbb;border-radius:6px}.f13-w{width:100%}</style>
        <div class="frm-pay" style="margin-bottom:.6rem">${yearNote}</div>
        ${partial ? `<div class="frm-pay" style="margin-bottom:.6rem">השנה טרם הסתיימה – הנתונים מהספרים נכונים ל-${formatDate(asOf)} בלבד.</div>` : ''}
        <h3>א–ב. פרטים כלליים ואישיים</h3>
        <table class="sm"><tbody>
        ${row('שם העסק / הנישום', esc(st.businessName || '—'))}${row('מספר זהות / עוסק', esc(st.businessId || '—'))}${row('סוג עוסק', kindName)}${row('כתובת', esc(st.address || '—'))}${row('טלפון / דוא״ל', esc([st.phone, st.email].filter(Boolean).join(' · ') || '—'))}
        <tr><td>מצב משפחתי</td><td class="n"><select class="f13-in" data-f13t="marital">${['', 'רווק/ה', 'נשוי/אה וחי/ה יחד', 'פרוד/ה (לפי רישום רשות המסים)', 'גרוש/ה', 'אלמן/ה'].map(o => `<option${(t.marital || '') === o ? ' selected' : ''}>${o}</option>`).join('')}</select></td></tr>
        <tr><td>שם בן/בת הזוג</td><td class="n"><input class="f13-in" type="text" maxlength="60" data-f13t="spName" value="${esc(t.spName || '')}"></td></tr>
        <tr><td>ת.ז. בן/בת הזוג</td><td class="n"><input class="f13-in" type="text" maxlength="9" inputmode="numeric" data-f13t="spId" value="${esc(t.spId || '')}"></td></tr>
        <tr><td>ילדים (שם ושנת לידה – שורה לכל ילד)</td><td class="n"><textarea class="f13-in f13-w" rows="3" maxlength="300" data-f13t="kids">${esc(t.kids || '')}</textarea></td></tr>
        <tr><td><span class="f13no">277</span> מספר חשבון בנק להחזר</td><td class="n"><input class="f13-in" type="text" maxlength="12" inputmode="numeric" data-f13t="277" value="${esc(t['277'] || '')}"></td></tr>
        <tr><td><span class="f13no">278</span> קוד בנק וסניף</td><td class="n"><input class="f13-in" type="text" maxlength="12" inputmode="numeric" data-f13t="278" value="${esc(t['278'] || '')}"></td></tr>
        <tr><td>סוג ספרים</td><td class="n">${!hasVatReporting() ? 'לא חל דוח מע״מ רגיל לפי הסיווג שנבחר' : 'חשבונאות במערכת ממוחשבת (תוכנה זו)'}</td></tr>
        </tbody></table>
        <h3>נספח הכנסה מעסק (בסיס נספח 1320) – חישוב שדה 150</h3>
        <table><thead><tr><th>סעיף</th><th>סכום (₪)</th></tr></thead><tbody>
        ${row('מכירות והכנסות (ללא מע״מ)', W(pl.sales))}${row('זיכויים ללקוחות', '-' + W(pl.credits))}${row('סה״כ הכנסות / מחזור', W(pl.revenue), 'sum')}
        ${row('עלות המכר (קניית סחורה)', '-' + W(pl.cogs))}${catRows}
        ${row('הוצאות לא מוכרות (לפי אחוז ההכרה בתנועות)', '+' + W(pl.opex + pl.cogs - pl.taxableExp))}
        ${row('רווח לפי הספרים לצורכי מס', W(pl.taxableProfit), 'sum')}
        ${inRow('התאמות בתוספת – הוצאות שאינן מוכרות נוספות', 'addBack', 'לדוגמה: קנסות, חלק פרטי ברכב שלא נרשם')}
        ${inRow('התאמות בתוספת – הכנסות נוספות שלא נרשמו', 'addInc')}
        ${inRow('פחת שנתי מוכר (נספחים 1342/1343)', 'dep', 'יש לחשב לפי תקנות פחת; התוכנה אינה מנהלת נכסים קבועים')}
        ${inRow('הפסד עסקי מועבר מנוצל השנה (מתוך שדה 079)', 'lossUsed')}
        ${row('הכנסה חייבת מעסק (שדה 150)', W(ap.taxable), 'sum')}
        </tbody></table>
        ${lossNow ? `<div class="frm-sub">התקבל הפסד של ${W(lossNow)} ₪ בשנה זו – ניתן להעבירו לשנה הבאה (שדה 079, ביחד עם יתרות קודמות).</div>` : ''}
        <h3>סיכום לדוחות 6111 (דוח רווח והפסד ומאזן – לצורך העתקה בלבד)</h3>
        <table class="sm"><thead><tr><th>סעיף</th><th>סכום (₪)</th></tr></thead><tbody>
        ${row('הכנסות נטו', W(pl.revenue))}${row('עלות המכר', W(pl.cogs))}${row('רווח גולמי', W(pl.gross))}${row('הוצאות הפעלה', W(pl.opex))}${row('רווח תפעולי', W(pl.operating))}${row('הפרשה למס (משוער)', W(pl.prov))}${row('רווח נקי', W(pl.net))}
        ${row('מאזן – סה״כ נכסים', W(bs.totalA))}${row('מאזן – סה״כ התחייבויות', W(bs.totalL))}${row('מאזן – הון עצמי', W(bs.equity))}
        </tbody></table>
        <div class="frm-sub">טופס 6111 מחייב מיפוי לקודי סיווג של רשות המסים (מקצועיים לפי ענף) – לא נכלל כאן; הנתונים מיועדים להעברה לרואה החשבון.</div>
        ${F1301.map(section).join('')}
        <h3>חישוב מס משוער (בן/בת הזוג הרשום/ה)</h3>
        <table><thead><tr><th>סעיף</th><th>סכום (₪)</th></tr></thead><tbody>
        ${row('הכנסות חייבות בשיעורים רגילים (חלקים ג׳ + ד׳)', W(incomeReg))}${row('ניכוי 52% מדמי ביטוח לאומי (אוטומטי)', '-' + W(niDed))}${row('ניכויים אישיים שהוזנו (חלק יב)', '-' + W(dedEntered))}
        ${row('הכנסה חייבת', W(taxable))}${row('מס לפי מדרגות', W(gross))}
        ${inRow(`נקודות זיכוי – סה״כ לחישוב (כעת ${points}${c.ptsTotal > 0 ? '' : ' – מההגדרות'}) × ${TAX.creditPointYear.toLocaleString('he-IL')} ₪`, 'ptsTotal')}
        ${row('זיכוי נקודות', '-' + W(Math.min(gross, ptsCredit)))}
        ${row('זיכויים אישיים (חלק יד)' + (credLines.length ? `<div class="frm-sub">${credLines.join(' · ')}</div>` : ''), '-' + W(Math.min(afterPts, personal)))}
        ${row('מס על הכנסות בשיעורים רגילים', W(regTax))}${row('מס על הכנסות בשיעורים מיוחדים (חלק ה׳)', W(special))}
        ${row('מס הכנסה לשנה', W(tax), 'sum')}${row('מקדמות ששולמו (מתוך תשלומים לרשויות)', '-' + W(adv))}${row('מס שנוכה במקור (042 + 043 + 040)', '-' + W(wh))}
        ${row(bal >= 0 ? 'יתרה לתשלום' : 'החזר מס צפוי', W(Math.abs(bal)), 'sum')}</tbody></table>
        <div class="frm-sub">ביטוח לאומי ובריאות מחושבים: ${W(niC.ni + niC.health)} ₪ · שולם בשנה: ${W(niPaid)} ₪. הערכת הזיכויים: ביטוח חיים וקצבת שאירים 25%, פנסיה, תרומות והחזקת קרוב במוסד 35% (תרומות מעל ${F13_DON_MIN} ₪ בלבד), ללא תקרות הזיכוי הרשמיות. בשיעורים מיוחדים הוחל השיעור הנקוב, בלי מס יסף נוסף על הכנסות הוניות. החישוב אינו כולל רווח הון, הכנסות חו״ל והטבות לפי איזור/יישוב.</div>
        <div class="btn-row no-print" style="margin:.8rem 0"><button class="btn btn-primary" type="button" data-f13save="1"><i class="fa-solid fa-floppy-disk"></i> שמירה וחישוב מחדש</button>
        <button class="btn btn-secondary" type="button" data-f13csv="1"><i class="fa-solid fa-file-csv"></i> ייצוא רשימת שדות (CSV)</button>
        <a class="btn btn-secondary" href="https://www.gov.il/he/departments/israel_tax_authority" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> אתר רשות המסים</a></div>
        <div class="frm-pay">דף עזר בלבד – אינו הטופס הרשמי ואינו מוגש לרשות. הקודים נלקחו ממבנה טופס 1301 לשנת 2025 (מקור סרוק; סימון ⚠ מציין שדה שסדר העמודות או המיפוי שלו לא אומתו) ומספרי הסעיפים הושמטו. לא נכללו: סימוני חלק א׳ (חקלאות, שותפות, מייצג), נספחים ג׳/ד׳/1504 ועוד, פירוט ילדים לפי גיל (ממלאים בטופס). מומלץ לאמת מול רואה חשבון.</div>`);
}
function rptPL() {
    const r = rptRange(), y = r.y, asOf = y >= parts(todayStr()).y ? todayStr() : `${y}-12-31`;
    const c = plFor(y, asOf), p = plFor(y - 1, `${y - 1}-12-31`);
    const row = (l, a, b, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${l}</td>${rptTd(fmtMoney(a), 'n')}${rptTd(fmtMoney(b), 'n')}</tr>`;
    const cats = [...new Set([...Object.keys(c.cats), ...Object.keys(p.cats)])].sort();
    return rptWrap(`${rptHead('דוח רווח והפסד', 'הכנסות והוצאות בבסיס מצטבר', `שנת ${y}`)}
        <table><thead><tr><th>סעיף</th><th>${y}</th><th>${y - 1}</th></tr></thead><tbody>
        ${row('מכירות והכנסות (נטו)', c.sales, p.sales)}${row('זיכויים ללקוחות', -c.credits, -p.credits)}${row('סה״כ הכנסות', c.revenue, p.revenue, 'sum')}
        ${row('עלות המכר', -c.cogs, -p.cogs)}${row('רווח גולמי', c.gross, p.gross, 'sum')}
        ${cats.map(k => row(esc(k), -(c.cats[k] || 0), -(p.cats[k] || 0))).join('')}
        ${row('סה״כ הוצאות הפעלה', -c.opex, -p.opex, 'sum')}${row('רווח תפעולי', c.operating, p.operating, 'sum')}
        ${row('הפרשה למס (משוער)', -c.prov, -p.prov)}${row('רווח נקי אחרי מס (משוער)', c.net, p.net, 'final')}</tbody></table>`);
}
function rptVat() { syncPeriodSel(); return vatFormHtml(); }
function rptAdv() { syncPeriodSel(); return advFormHtml(); }
function syncPeriodSel() { renderPeriodic(); $('pr-year').value = $('rpt-year').value; $('pr-period').value = $('rpt-period').value; }
function rptRefreshUI() {
    const ys = $('rpt-year'), nowY = parts(todayStr()).y;
    const years = [...new Set(appState.transactions.map(t => parts(txDate(t)).y).concat(appState.documents.map(d => parts(d.date).y)).concat(nowY))].sort((a, b) => b - a);
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keep = ys.value && years.includes(Number(ys.value)) ? ys.value : String(demoY && years.includes(demoY) ? demoY : nowY);
    ys.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join(''); ys.value = keep;
    const ps = $('rpt-period'), defs = periodDefs(), nowP = parts(todayStr());
    const keepP = ps.value !== '' && Number(ps.value) < defs.length ? ps.value : String(Math.max(0, defs.findIndex(d => nowP.m >= d.from && nowP.m <= d.to)));
    ps.innerHTML = defs.map((d, i) => `<option value="${i}">${d.name}</option>`).join(''); ps.value = keepP;
}
const RPT_MAP = { vat: rptVat, adv: rptAdv, pl: rptPL, 'items-dash': rptItemsDash, 'items-sales': rptItemsSales, debtors: rptDebtors, income: rptIncome, expenses: rptExpenses, ledger: rptLedger, f1301: rpt1301 };

/* =========================================================
   MULTIPLE BUSINESSES / DEMO PROFILE
   ========================================================= */
function switchProfile(id) {
    try { saveState(); } catch (e) { /* ignore */ }
    PROFILES.active = id; writeProfiles();
    location.reload();
}
function createProfile(name, type, bid, demoState) {
    const id = 'p' + uid();
    const st = demoState || defaultState();
    if (!demoState) { st.settings.businessName = name; st.settings.businessType = type; st.settings.businessId = bid; }
    try {
        const payload = JSON.stringify(st);
        localStorage.setItem(profKey(id), payload);
    } catch (e) {
        toast('לא ניתן לשמור את העסק החדש. ייתכן שאחסון הדפדפן מלא או חסום; ייצא גיבוי ופנה מקום לפני ניסיון נוסף.', true);
        return false;
    }
    PROFILES.list.push({ id, name: st.settings.businessName || name, demo: !!demoState });
    writeProfiles();
    switchProfile(id);
    return true;
}
const DEMO_TYPE_CONFIG = {
    company:    { label:'חברה בע״מ', name:'דוגמה שירותים בע״מ', businessId:'500000000', address:'רחוב הדוגמה 1, תל אביב', entryCount:2000, vatRate:DEFAULT_VAT, amutaVatMode:'malchar', smallVatStatus:'exempt' },
    amuta:      { label:'עמותה / מלכ״ר', name:'עמותת דוגמה – קהילה ותמיכה', businessId:'580000000', address:'רחוב הקהילה 12, חיפה', entryCount:80, vatRate:0, amutaVatMode:'malchar', smallVatStatus:'exempt' },
    authorized: { label:'עוסק מורשה', name:'דוגמה שירותים – עוסק מורשה', businessId:'200000000', address:'דרך העצמאות 20, ראשון לציון', entryCount:80, vatRate:DEFAULT_VAT, amutaVatMode:'malchar', smallVatStatus:'exempt' },
    exempt:     { label:'עוסק פטור', name:'דוגמה סטודיו – עוסק פטור', businessId:'300000000', address:'רחוב היצירה 7, רמת גן', entryCount:80, vatRate:0, amutaVatMode:'malchar', smallVatStatus:'exempt' },
    small:      { label:'בעל עסק זעיר', name:'דוגמה ייעוץ – בעל עסק זעיר', businessId:'400000000', address:'רחוב העמק 14, מודיעין', entryCount:80, vatRate:0, amutaVatMode:'malchar', smallVatStatus:'exempt' }
};
function demoConfig(type, year) {
    const key = DEMO_TYPE_CONFIG[type] ? type : 'company';
    const y = Math.max(2000, Math.min(2100, Math.round(Number(year) || 2025)));
    return { ...DEMO_TYPE_CONFIG[key], type:key, year:y };
}
function buildDemoState(options = {}) {
    const cfg = demoConfig(options.type || 'company', options.year || 2025);
    const saved = appState;
    try {
        appState = defaultState();
        const demoVatRate = cfg.vatRate;
        Object.assign(appState.settings, { businessName: cfg.name, businessId: cfg.businessId, businessType: cfg.type, vatRate: demoVatRate, amutaVatMode: cfg.amutaVatMode, smallVatStatus: cfg.smallVatStatus, address: cfg.address, phone: '03-0000000', email: `demo-${cfg.type}@example.invalid`, bankDetails: 'פרטי בנק פיקטיביים לצורכי הדגמה בלבד', openingCash: 20000, advanceRate: 3, docColor: '#7c3aed', demoYear: cfg.year });
        const anchor = `${cfg.year}-12-31`;
        const day = n => addDays(anchor, -n);
        const incomeDocKind = demoVatRate > 0 ? 'invoice' : 'deal';
        [['אלפא טכנולוגיות', '510000011', 'הרצל 10, חיפה', '04-0000001'], ['בטא מסחר', '510000022', 'דרך השלום 5, רמת גן', '03-0000002'], ['גמא יעוץ', '510000033', 'האלון 3, באר שבע', '08-0000003'], ['דלתא קמעונאות', '510000044', 'הנשיא 8, ירושלים', '02-0000004'], ['ספק משרדי בע״מ', '510000055', '', ''], ['חברת תקשורת לדוגמה', '510000066', '', '']]
            .forEach(c => appState.contacts.push({ name: c[0], taxId: c[1], address: c[2], phone: c[3] }));
        appState.products.push(
            { id: 'dp1', kind: 'service', sku: 'SRV-01', name: 'שעת ייעוץ', price: 400, cost: 0, stock: 0, minStock: 0, log: [] },
            { id: 'dp2', kind: 'product', sku: 'PRD-01', name: 'ערכת התקנה', price: 250, cost: 110, stock: 40, minStock: 8, log: [] },
            { id: 'dp3', kind: 'product', sku: 'PRD-02', name: 'כבל מקצועי', price: 60, cost: 22, stock: 30, minStock: 10, log: [] });
        const base = { vatRate: demoVatRate, terms: 30, notes: 'נתוני הדגמה לשנת ' + cfg.year, method: 'העברה בנקאית', allocation: '' };
        const issue = (kind, d, contact, items, extra) => { const r = issueDocument({ ...base, kind, date: day(d), contact, items, ...(extra || {}) }); return r.ok ? r.doc : null; };
        const pay = (doc, d, amount) => { if (!doc) return; const tx = appState.transactions.find(t => t.docId === doc.id); if (tx && isOpen(tx)) issueDocument({ ...base, kind: 'receipt', date: day(d), contact: doc.contact, linkId: tx.id, payAmount: amount || balanceOf(tx), items: [] }); };
        const i1 = issue(incomeDocKind, 150, 'אלפא טכנולוגיות', [{ desc: 'ייעוץ חודשי', qty: 10, price: 400, productId: 'dp1' }]); pay(i1, 125);
        const i2 = issue(incomeDocKind, 120, 'בטא מסחר', [{ desc: 'ערכת התקנה', qty: 12, price: 250, productId: 'dp2' }]); pay(i2, 95);
        const i3 = issue(incomeDocKind, 90, 'גמא יעוץ', [{ desc: 'ייעוץ חודשי', qty: 14, price: 400, productId: 'dp1' }], { allocation: '281000001' }); pay(i3, 55);
        const i4 = issue(incomeDocKind, 62, 'אלפא טכנולוגיות', [{ desc: 'ייעוץ חודשי', qty: 12, price: 400, productId: 'dp1' }, { desc: 'כבל מקצועי', qty: 20, price: 60, productId: 'dp3' }]); pay(i4, 30);
        const i5 = issue(incomeDocKind, 40, 'דלתא קמעונאות', [{ desc: 'ערכת התקנה', qty: 20, price: 250, productId: 'dp2' }], { allocation: '281000002' }); pay(i5, 20, 3000);
        issue(incomeDocKind, 25, 'בטא מסחר', [{ desc: 'ייעוץ חודשי', qty: 8, price: 400, productId: 'dp1' }]);
        const quickSale = issue(demoVatRate > 0 ? 'invoice_receipt' : 'deal', 18, 'גמא יעוץ', [{ desc: 'שעת ייעוץ', qty: 3, price: 400, productId: 'dp1' }], { method: 'כרטיס אשראי' });
        if (demoVatRate <= 0) pay(quickSale, 18);
        issue(incomeDocKind, 9, 'אלפא טכנולוגיות', [{ desc: 'ייעוץ חודשי', qty: 15, price: 400, productId: 'dp1' }, { desc: 'ערכת התקנה', qty: 4, price: 250, productId: 'dp2' }]);
        if (demoVatRate > 0) issue('credit', 6, 'דלתא קמעונאות', [{ desc: 'ערכת התקנה (החזרה)', qty: 2, price: 250, productId: 'dp2' }]);
        issue('quote', 3, 'בטא מסחר', [{ desc: 'פרויקט ייעוץ', qty: 20, price: 400 }], { terms: 0 });
        const exp = (d, contact, docNo, total, category, rec, taxRec, method) => {
            const v = calcVat(total, demoVatRate);
            appState.transactions.push({ id: uid(), type: 'הוצאה', date: day(d), doc: docNo, contact, total, vat: v.vat, net: v.net, vatRate: demoVatRate, notes: '', category, dueDate: '', allocation: '', vatRec: rec, taxRec, payments: [{ date: day(d), amount: total, method: method || 'כרטיס אשראי' }], docId: '' });
        };
        exp(140, 'ספק משרדי בע״מ', 'ח-1001', 3540, 'משרד וציוד', 1, 1);
        exp(110, 'חברת תקשורת לדוגמה', 'ח-2210', 590, 'תקשורת', 1, 1);
        exp(100, 'ספק משרדי בע״מ', 'ח-1044', 14160, 'נכסים קבועים', 1, 1, 'העברה בנקאית');
        exp(80, 'תחנת דלק לדוגמה', 'קבלה 5521', 420, 'רכב ודלק', .67, 1);
        exp(60, 'חברת תקשורת לדוגמה', 'ח-2301', 590, 'תקשורת', 1, 1);
        exp(45, 'ספק משרדי בע״מ', 'ח-1102', 7080, 'קניית סחורה', 1, 1, 'העברה בנקאית');
        exp(20, 'משרד שיווק לדוגמה', 'ח-77', 2360, 'שיווק ופרסום', 1, 1);
        exp(10, 'חברת תקשורת לדוגמה', 'ח-2402', 590, 'תקשורת', 1, 1);
        if (cfg.type === 'company') appState.authorityPayments.push({ id: uid(), date: day(70), kind: 'מס חברות - מקדמה', amount: 1500, note: 'נתוני הדגמה לשנת 2025' }, { id: uid(), date: day(55), kind: 'מע״מ', amount: 4200, note: 'נתוני הדגמה לשנת 2025' });
        else if (cfg.type === 'authorized') appState.authorityPayments.push({ id: uid(), date: day(55), kind: 'מע״מ', amount: 1800, note: 'נתוני הדגמה לשנת 2025' });
        else if (cfg.type === 'amuta') appState.authorityPayments.push({ id: uid(), date: day(55), kind: 'מס שכר / ניכויים – בדיקה', amount: 0, note: 'טעון בדיקה מקצועית; לא חושב אוטומטית' });

        // Synthetic, fictional accounting entries for the selected demo profile and year.
        // The company profile has 2,000 balanced entries; other types use a smaller sample to conserve browser storage.
        const demoYear = cfg.year;
        const yearStart = `${demoYear}-01-01`;
        const yearEnd = `${demoYear}-12-31`;
        const spanDays = Math.max(0, Math.round((new Date(yearEnd + 'T12:00:00') - new Date(yearStart + 'T12:00:00')) / 86400000));
        const demoAccountNames = Object.fromEntries(AJ_DEFAULT_ACCOUNTS.map(a => [String(a.code), a.name]));
        const demoIncomeAccount = cfg.type === 'amuta' ? '4010' : '4000';
        const expenseCodes = ['6010','6030','6040','6050','6060','6070','6080','6090','6110','6120'];
        const addLine = (code, debit, credit, memo) => ({
            accountCode: String(code), accountName: demoAccountNames[String(code)] || `חשבון ${code}`,
            debit: round2(debit), credit: round2(credit), memo: memo || ''
        });
        for (let i = 1; i <= cfg.entryCount; i++) {
            const date = addDays(yearEnd, -Math.round((i - 1) * spanDays / Math.max(1, cfg.entryCount - 1)));
            const ref = `DEMO-${demoYear}-${String(i).padStart(4, '0')}`;
            const kind = i % 8;
            let description = '', lines = [];
            if (kind === 1) {
                const gross = 500 + ((i * 137) % 7500);
                const net = round2(gross / (1 + demoVatRate)); const vat = round2(gross - net);
                description = 'מכירת שירותים – נתוני הדגמה לשנת ' + demoYear;
                lines = [addLine('1200', gross, 0, description), addLine(demoIncomeAccount, 0, net, description)];
                if (vat > 0) lines.push(addLine('2200', 0, vat, description));
            } else if (kind === 2) {
                const amount = 400 + ((i * 43) % 4500);
                description = 'תקבול מלקוח – נתוני הדגמה';
                lines = [addLine('1100', amount, 0, description), addLine('1200', 0, amount, description)];
            } else if (kind === 3) {
                const gross = 250 + ((i * 59) % 3800);
                const net = round2(gross / (1 + demoVatRate)); const vat = round2(gross - net);
                const expenseCode = expenseCodes[i % expenseCodes.length];
                description = 'רכישת ציוד או שירות – נתוני הדגמה לשנת ' + demoYear;
                lines = [addLine(expenseCode, net, 0, description)];
                if (vat > 0) lines.push(addLine('1300', vat, 0, description));
                lines.push(addLine('2100', 0, gross, description));
            } else if (kind === 4) {
                const amount = 300 + ((i * 71) % 3600);
                description = 'תשלום לספק – נתוני הדגמה';
                lines = [addLine('2100', amount, 0, description), addLine('1100', 0, amount, description)];
            } else if (kind === 5) {
                const amount = 15 + (i % 160);
                description = 'עמלות בנק – נתוני הדגמה';
                lines = [addLine('6300', amount, 0, description), addLine('1100', 0, amount, description)];
            } else if (kind === 6) {
                const amount = 3500 + ((i * 83) % 6200);
                description = 'שכר עבודה – נתוני הדגמה';
                lines = [addLine('6200', amount, 0, description), addLine('1100', 0, amount, description)];
            } else if (kind === 7) {
                const gross = 1000 + ((i * 31) % 9000);
                const net = round2(gross / (1 + demoVatRate)); const vat = round2(gross - net);
                description = 'רכישת רכוש קבוע – נתוני הדגמה לשנת ' + demoYear;
                lines = [addLine('1500', net, 0, description)];
                if (vat > 0) lines.push(addLine('1300', vat, 0, description));
                lines.push(addLine('1100', 0, gross, description));
            } else {
                const amount = 10000 + ((i * 97) % 25000);
                if (cfg.type === 'amuta') {
                    description = 'תרומה או תמיכה שהתקבלה – נתוני הדגמה';
                    lines = [addLine('1100', amount, 0, description), addLine('4010', 0, amount, description)];
                } else {
                    description = 'הפקדת הון בעלים – נתוני הדגמה';
                    lines = [addLine('1100', amount, 0, description), addLine('3000', 0, amount, description)];
                }
            }
            const debit = round2(lines.reduce((sum, l) => sum + l.debit, 0));
            const credit = round2(lines.reduce((sum, l) => sum + l.credit, 0));
            if (Math.abs(debit - credit) >= 0.01 || debit <= 0) throw new Error(`נכשלה בדיקת איזון לפקודת הדגמה ${i}`);
            appState.accountingEntries.push({
                id: `demo-aj-${String(i).padStart(4, '0')}`, no: i, date, ref, description, lines,
                status: 'posted', source: 'demo', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
            });
        }
        appState.nextJournalNo = cfg.entryCount + 1;
        appState.settings.demoExportEnabled = cfg.entryCount >= 2000;
        appState.settings.demoAccountingEntries = cfg.entryCount;
        appState.settings.demoYear = demoYear;
        const out = JSON.parse(JSON.stringify(appState));
        out.journal = []; out.lastBackup = new Date().toISOString();
        return out;
    } finally { appState = saved; }
}
function renderProfiles() {
    const act = activeProfile();
    const syncName = appState.settings.businessName;
    if (syncName && act.name !== syncName) { act.name = syncName; writeProfiles(); }
    const typeName = { authorized: 'עוסק מורשה', exempt: 'עוסק פטור', company: 'חברה בע״מ', amuta: 'עמותה / מלכ״ר', small: 'בעל עסק זעיר' };
    $('profiles-list').innerHTML = PROFILES.list.map(p => {
        const isAct = p.id === PROFILES.active;
        let tp = '';
        if (isAct) tp = businessTypeLabel(appState.settings) || typeName[appState.settings.businessType] || '';
        else { try { const ps = JSON.parse(localStorage.getItem(profKey(p.id)) || '{}'); tp = businessTypeLabel(ps.settings || {}) || typeName[ps.settings?.businessType] || ''; } catch (e) { tp = ''; } }
        const yr = p.demoYear ? ` <span class="hint">· שנת ${p.demoYear}</span>` : '';
        return `<div class="row-split" style="gap:.6rem;flex-wrap:wrap"><span><strong>${esc(p.name)}</strong> ${isAct ? '<span class="badge b-paid">פעיל</span>' : ''} ${p.demo ? '<span class="badge b-warn">הדגמה</span>' : ''} ${tp ? `<span class="hint">${tp}</span>` : ''}${p.demo ? yr : ''}</span>
            <span style="display:flex;gap:.4rem">${isAct ? (p.demo ? '<button class="btn btn-secondary" type="button" data-pf="reset-demo">אפס נתוני הדגמה</button>' : '') : `<button class="btn btn-primary" type="button" data-pf="switch" data-id="${esc(p.id)}">מעבר</button>`}
            ${!isAct ? `<button class="btn btn-danger" type="button" data-pf="delete" data-id="${esc(p.id)}"><i class="fa-solid fa-trash"></i></button>` : ''}</span></div>`;
    }).join('');
}
function updateProfileUI() {
    const act = activeProfile();
    $('demo-banner').style.display = act.demo ? 'block' : 'none';
    const details = $('demo-banner-details');
    if (details) {
        const type = demoProfileType(act) || appState.settings.businessType;
        const cfg = demoConfig(type, act.demoYear || appState.settings.demoYear || 2025);
        const count = (appState.accountingEntries || []).filter(e => e && e.status === 'posted').length;
        details.textContent = `מצב הדגמה: ${cfg.label}, נתונים פיקטיביים לשנת ${cfg.year}; ${count.toLocaleString('he-IL')} פקודות יומן רשומות. אין להגיש כדיווח אמיתי.`;
    }
    renderProfiles();
}
function deleteProfile(id) {
    const p = PROFILES.list.find(x => x.id === id);
    if (!p || id === PROFILES.active || PROFILES.list.length < 2) return;
    if (!confirm(`למחוק את "${p.name}" וכל הנתונים שלו? הפעולה אינה הפיכה. מומלץ לעבור אליו ולייצא גיבוי קודם.`)) return;
    try { localStorage.removeItem(profKey(id)); } catch (e) { /* ignore */ }
    PROFILES.list = PROFILES.list.filter(x => x.id !== id);
    writeProfiles(); renderProfiles(); toast('העסק נמחק');
}
function createFromForm() {
    const name = $('np-name').value.trim();
    if (!name) { toast('יש להזין שם', true); return; }
    createProfile(name, $('np-type').value, $('np-id').value.replace(/\D/g, ''));
}
function demoProfileType(profile) {
    if (!profile) return '';
    if (profile.demoType && DEMO_TYPE_CONFIG[profile.demoType]) return profile.demoType;
    try {
        const st = JSON.parse(localStorage.getItem(profKey(profile.id)) || '{}');
        const type = st.settings && st.settings.businessType;
        return DEMO_TYPE_CONFIG[type] ? type : '';
    } catch (e) { return ''; }
}
function findDemoProfile(type) {
    return PROFILES.list.find(p => p.demo && demoProfileType(p) === type) || null;
}
function demoProfileIsComplete(profileId, expectedType = 'company', expectedYear = 2025) {
    try {
        const raw = localStorage.getItem(profKey(profileId));
        if (!raw) return false;
        const st = JSON.parse(raw);
        const cfg = demoConfig(expectedType, expectedYear);
        const posted = Array.isArray(st.accountingEntries) ? st.accountingEntries.filter(e => e && e.status === 'posted') : [];
        if (st.settings?.businessType !== cfg.type || Number(st.settings?.demoYear || st.settings?.businessYear || cfg.year) !== cfg.year) return false;
        if (String(st.settings?.businessName || '') !== cfg.name || posted.length !== cfg.entryCount) return false;
        return posted.every(e => {
            if (!Array.isArray(e.lines) || e.lines.length < 2 || !String(e.date || '').startsWith(String(cfg.year))) return false;
            const d = round2(e.lines.reduce((a, l) => a + Math.max(0, num(l.debit, 0)), 0));
            const c = round2(e.lines.reduce((a, l) => a + Math.max(0, num(l.credit, 0)), 0));
            return d > 0 && Math.abs(d - c) < 0.01;
        });
    } catch (e) { return false; }
}
function persistDemoProfile(type, year, activate = false) {
    const cfg = demoConfig(type, year);
    const existing = findDemoProfile(cfg.type);
    if (existing && demoProfileIsComplete(existing.id, cfg.type, cfg.year)) {
        existing.name = cfg.name; existing.demo = true; existing.demoType = cfg.type; existing.demoYear = cfg.year; existing.demoEntries = cfg.entryCount;
        writeProfiles();
        if (activate) { PROFILES.active = existing.id; writeProfiles(); }
        return existing.id;
    }
    const state = buildDemoState({ type: cfg.type, year: cfg.year });
    const posted = (state.accountingEntries || []).filter(e => e && e.status === 'posted');
    if (posted.length !== cfg.entryCount || state.settings?.businessType !== cfg.type) throw new Error(`נתוני ההדגמה של ${cfg.label} לא נבנו במלואם.`);
    for (const entry of posted) {
        const debit = round2((entry.lines || []).reduce((a, l) => a + Math.max(0, num(l.debit, 0)), 0));
        const credit = round2((entry.lines || []).reduce((a, l) => a + Math.max(0, num(l.credit, 0)), 0));
        if (!entry.lines || entry.lines.length < 2 || debit <= 0 || Math.abs(debit - credit) >= 0.01 || !String(entry.date).startsWith(String(cfg.year))) throw new Error(`נמצאה פקודה לא תקינה בעסק הדוגמה ${cfg.label}.`);
    }
    const id = existing ? existing.id : 'p' + uid();
    // Write the state first; only advertise the profile after its data is stored.
    localStorage.setItem(profKey(id), JSON.stringify(state));
    if (existing) {
        existing.name = cfg.name; existing.demo = true; existing.demoType = cfg.type; existing.demoYear = cfg.year; existing.demoEntries = cfg.entryCount;
    } else {
        PROFILES.list.push({ id, name: cfg.name, demo: true, demoType: cfg.type, demoYear: cfg.year, demoEntries: cfg.entryCount });
    }
    if (activate) PROFILES.active = id;
    localStorage.setItem(PROFILES_KEY, JSON.stringify(PROFILES));
    return id;
}
function prepareAndEnterDemo(type, year) {
    const cfg = demoConfig(type, year);
    try {
        if (typeof saveState === 'function' && !saveState()) throw new Error('לא ניתן לשמור את העסק הפעיל לפני המעבר.');
        const id = persistDemoProfile(cfg.type, cfg.year, true);
        sessionStorage.setItem('pinkasly-skip-launch-once', '1');
        sessionStorage.setItem('pinkasly-demo-year', String(cfg.year));
        if (PROFILES.active === id && demoProfileIsComplete(id, cfg.type, cfg.year)) location.reload();
    } catch (e) {
        console.error('יצירת עסק הדגמה נכשלה:', e);
        setLauncherNotice('יצירת הדוגמה נכשלה: ' + (e && e.message ? e.message : 'ייתכן שאחסון הדפדפן מלא.'), true);
    }
}
function createAllDemoProfiles() {
    const year = launcherYear();
    const btn = $('bl-create-all');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> יוצר נתוני דוגמה...'; }
    try {
        if (!saveState()) throw new Error('לא ניתן לשמור את העסק הפעיל לפני יצירת הדוגמאות.');
        const order = ['company','amuta','authorized','exempt','small'];
        let created = 0;
        for (const type of order) { persistDemoProfile(type, year, false); created++; }
        writeProfiles();
        renderBusinessLauncher();
        setLauncherNotice(`נוצרו או עודכנו ${created} עסקי דוגמה לשנת ${year}. החברה כוללת 2,000 פקודות; יתר הדוגמאות כוללות 80 פקודות כל אחת.`, false);
        toast(`עסקי הדוגמה לשנת ${year} מוכנים.`);
    } catch (e) {
        console.error('יצירת עסקי הדוגמה נכשלה:', e);
        setLauncherNotice('היצירה נעצרה: ' + (e && e.message ? e.message : 'ייתכן שאחסון הדפדפן מלא') + '. ייתכן שחלק מהדוגמאות כבר נשמרו; לחץ על רענון כדי לראות את הרשימה.', true);
        renderBusinessLauncher();
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-layer-group"></i> צור / עדכן את כל חמשת עסקי הדוגמה'; }
    }
}
function createDemo() {
    // Keep the existing settings-page button; it opens the company demonstration for 2025 by default.
    prepareAndEnterDemo('company', launcherYear());
}
function resetDemo() {
    const p = activeProfile();
    if (!p.demo || !confirm('לאפס את נתוני עסק ההדגמה למצב ההתחלתי?')) return;
    try {
        const type = demoProfileType(p) || 'company';
        localStorage.setItem(STORAGE_KEY, JSON.stringify(buildDemoState({ type, year: p.demoYear || appState.settings.demoYear || 2025 })));
    } catch (e) { toast('שגיאה באיפוס: ' + (e.message || ''), true); return; }
    location.reload();
}

/* =========================================================
   BUSINESS LAUNCHER / company selector (pre-entry screen)
   ========================================================= */
const BL_TYPE_LABELS = { company:'חברה בע״מ', amuta:'עמותה / מלכ״ר', authorized:'עוסק מורשה', exempt:'עוסק פטור', small:'בעל עסק זעיר' };
function launcherYear() {
    const input = $('bl-year');
    const n = Math.round(num(input && input.value, 2025));
    const year = Math.max(2000, Math.min(2100, n || 2025));
    if (input) input.value = String(year);
    return year;
}
function setLauncherNotice(message, isError = false) {
    const el = $('bl-notice'); if (!el) return;
    el.textContent = message; el.style.display = message ? 'block' : 'none';
    el.style.background = isError ? '#fef2f2' : '#f0fdf4';
    el.style.color = isError ? '#991b1b' : '#166534';
    el.style.borderColor = isError ? '#fecaca' : '#bbf7d0';
}
function profileYearSummary(profile, st) {
    if (profile.demoYear || st.settings?.demoYear) return String(profile.demoYear || st.settings.demoYear);
    const dates = [];
    ['transactions','documents','accountingEntries'].forEach(k => (st[k] || []).forEach(x => { const d=String(x.date || ''); if(/^\d{4}-\d{2}-\d{2}$/.test(d)) dates.push(d.slice(0,4)); }));
    const years = [...new Set(dates)].sort((a,b)=>Number(b)-Number(a));
    return years.length ? years.slice(0,3).join(', ') : '—';
}
function launcherProfileSummary(profile) {
    let st = {};
    if (profile.id === PROFILES.active) st = appState;
    else { try { st = JSON.parse(localStorage.getItem(profKey(profile.id)) || '{}'); } catch (e) { st = {}; } }
    const settings = st.settings || {};
    const type = settings.businessType || profile.businessType || '';
    let label = type ? BL_TYPE_LABELS[type] || type : 'טרם הוגדר';
    if (type === 'small' && settings.smallVatStatus === 'authorized') label = 'בעל עסק זעיר · מע״מ מורשה';
    if (type === 'amuta' && settings.amutaVatMode === 'authorized') label = 'עמותה · פעילות עסקית';
    const act = profile.id === PROFILES.active;
    const yr = profileYearSummary(profile, st);
    const badge = act ? '<span class="bl-type bl-active">פעיל</span>' : profile.demo ? '<span class="bl-type">דוגמה</span>' : '<span class="bl-type">שמורה</span>';
    return `<tr><td><strong>${esc(settings.businessName || profile.name || 'עסק ללא שם')}</strong>${profile.demo ? `<span class="bl-demo-count">נתוני הדגמה${profile.demoEntries ? ' · ' + Number(profile.demoEntries).toLocaleString('he-IL') + ' פקודות' : ''}</span>` : ''}</td><td>${esc(label)}</td><td>${esc(yr)}</td><td>${badge}</td><td class="bl-actions"><button class="btn ${act ? 'btn-primary' : 'btn-secondary'}" type="button" data-launch-open="${esc(profile.id)}">${act ? 'כניסה' : 'פתח'}</button></td></tr>`;
}
function renderBusinessLauncher() {
    const body = $('bl-businesses-body'), demoBody = $('bl-demos-body');
    if (!body || !demoBody) return;
    body.innerHTML = PROFILES.list.map(launcherProfileSummary).join('');
    $('bl-empty').style.display = PROFILES.list.length ? 'none' : 'block';
    demoBody.innerHTML = Object.keys(DEMO_TYPE_CONFIG).map(type => {
        const cfg = demoConfig(type, launcherYear());
        const existing = findDemoProfile(type);
        const count = existing ? existing.demoEntries || cfg.entryCount : cfg.entryCount;
        const notes = type === 'company' ? '2,000 פקודות · מתאים לבדיקת נפח ייצוא' : '80 פקודות · התאמות לפי סיווג העסק';
        return `<tr><td><span class="bl-type">${esc(cfg.label)}</span></td><td><strong>${esc(cfg.name)}</strong><span class="bl-demo-count">שנה ${cfg.year}</span></td><td>${notes}</td><td class="bl-actions"><button class="btn btn-primary" type="button" data-demo-type="${type}">${existing ? 'פתח / עדכן' : 'צור / פתח'}</button><span class="bl-demo-count">${count.toLocaleString('he-IL')} פקודות צפויות</span></td></tr>`;
    }).join('');
}
function showBusinessLauncher() {
    renderBusinessLauncher();
    $('business-launcher').classList.remove('hidden');
    setLauncherNotice('');
}
function hideBusinessLauncher() { $('business-launcher').classList.add('hidden'); }
function openProfileFromLauncher(id) {
    if (!PROFILES.list.some(p => p.id === id)) { setLauncherNotice('העסק כבר אינו ברשימה. לחץ על רענון.', true); return; }
    if (id === PROFILES.active) { hideBusinessLauncher(); return; }
    try {
        if (typeof saveState === 'function' && !saveState()) throw new Error('שמירת העסק הפעיל נכשלה.');
        PROFILES.active = id;
        localStorage.setItem(PROFILES_KEY, JSON.stringify(PROFILES));
        sessionStorage.setItem('pinkasly-skip-launch-once', '1');
        location.reload();
    } catch (e) { setLauncherNotice('לא ניתן לעבור לעסק: ' + (e.message || 'שגיאת אחסון'), true); }
}
function createRegularBusinessFromLauncher(event) {
    event.preventDefault();
    const name = $('bl-new-name').value.trim();
    if (!name) { setLauncherNotice('יש להזין שם לעסק החדש.', true); return; }
    try {
        if (!saveState()) throw new Error('שמירת העסק הפעיל נכשלה.');
        const type = $('bl-new-type').value;
        const id = $('bl-new-id').value.replace(/\D/g,'').slice(0,9);
        const newId = 'p' + uid();
        const st = defaultState();
        st.settings.businessName = name; st.settings.businessType = type; st.settings.businessId = id;
        if (type === 'exempt' || type === 'small') st.settings.vatRate = 0;
        if (type === 'small') st.settings.smallVatStatus = 'exempt';
        if (type === 'amuta') { st.settings.amutaVatMode = 'malchar'; st.settings.vatRate = 0; }
        localStorage.setItem(profKey(newId), JSON.stringify(st));
        PROFILES.list.push({ id:newId, name, demo:false, businessType:type });
        PROFILES.active = newId;
        localStorage.setItem(PROFILES_KEY, JSON.stringify(PROFILES));
        sessionStorage.setItem('pinkasly-skip-launch-once','1');
        location.reload();
    } catch(e) { setLauncherNotice('לא ניתן ליצור עסק חדש: ' + (e.message || 'ייתכן שהאחסון מלא.'), true); }
}
function initBusinessLauncher() {
    $('bl-refresh').addEventListener('click', renderBusinessLauncher);
    $('bl-year').addEventListener('change', () => { launcherYear(); renderBusinessLauncher(); });
    $('bl-businesses-body').addEventListener('click', e => { const b=e.target.closest('[data-launch-open]'); if(b) openProfileFromLauncher(b.dataset.launchOpen); });
    $('bl-demos-body').addEventListener('click', e => { const b=e.target.closest('[data-demo-type]'); if(b) prepareAndEnterDemo(b.dataset.demoType, launcherYear()); });
    $('bl-create-all').addEventListener('click', createAllDemoProfiles);
    $('bl-enter-active').addEventListener('click', hideBusinessLauncher);
    $('bl-create-form').addEventListener('submit', createRegularBusinessFromLauncher);
    $('open-business-launcher').addEventListener('click', showBusinessLauncher);
    const skip = sessionStorage.getItem('pinkasly-skip-launch-once') === '1';
    if (skip) { sessionStorage.removeItem('pinkasly-skip-launch-once'); hideBusinessLauncher(); }
    renderBusinessLauncher();
}

/* =========================================================
   JOURNAL (audit log) - diff-based, captured on every save
   ========================================================= */
const JR = { prev: null };
const JR_LABELS = { total: 'סכום', date: 'תאריך', contact: 'צד', category: 'קטגוריה', type: 'סוג', notes: 'הערות', allocation: 'מס׳ הקצאה', dueDate: 'פירעון', valueDate: 'תאריך ערך', doc: 'מסמך', vatRec: 'הכרת מע״מ', taxRec: 'הכרת מס', name: 'שם', price: 'מחיר', cost: 'עלות', stock: 'מלאי', minStock: 'מלאי מינימום', sku: 'מק״ט', kind: 'סוג', amount: 'סכום', note: 'הערה', taxId: 'מזהה', phone: 'טלפון', address: 'כתובת', status: 'סטטוס', method: 'אמצעי תשלום', payments: 'תשלומים', items: 'פריטים', businessName: 'שם עסק', businessId: 'מספר עסק', businessType: 'סוג עוסק', vatRate: 'שיעור מע״מ', logo: 'לוגו', printCount: 'מספר הדפסות' };
function jrIndex(st) {
    const m = new Map();
    st.transactions.forEach(x => m.set('tx:' + x.id, { e: 'תנועה', o: x }));
    st.documents.forEach(x => m.set('doc:' + x.id, { e: 'מסמך', o: x }));
    st.products.forEach(x => m.set('prod:' + x.id, { e: 'מוצר', o: x }));
    st.authorityPayments.forEach(x => m.set('auth:' + x.id, { e: 'תשלום לרשות', o: x }));
    st.contacts.forEach(x => m.set('con:' + x.name, { e: 'לקוח/ספק', o: x }));
    m.set('set:', { e: 'הגדרות', o: Object.assign({}, st.settings, { logo: st.settings.logo ? 'יש' : '' }) });
    return m;
}
function jrSnap(st) {
    const m = new Map();
    jrIndex(st).forEach((v, k) => { const s = JSON.stringify(v.o); m.set(k, { e: v.e, s, o: JSON.parse(s) }); });
    return m;
}
function jrReset() { JR.prev = jrSnap(appState); }
function jrDesc(e, o) {
    if (e === 'תנועה') return `${o.type} ${o.doc ? o.doc + ' · ' : ''}${o.contact || '—'} · ${fmtMoney(o.total)}`;
    if (e === 'מסמך') return `${docKindTitle(o.kind)} ${o.number} · ${o.contact || '—'} · ${fmtMoney(o.total)}`;
    if (e === 'תשלום לרשות') return `${o.kind} · ${fmtMoney(o.amount)}`;
    if (e === 'הגדרות') return 'הגדרות העסק';
    return o.name || '';
}
function jrDiff(a, b) {
    const out = [];
    const cut = v => { const t = String(v ?? ''); return t.length > 30 ? t.slice(0, 30) + '…' : t; };
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => {
        if (k === 'id' || k === 'log' || k === 'contactInfo' || k === 'docStarts') return;
        const x = a[k], y = b[k], label = JR_LABELS[k] || k;
        if (JSON.stringify(x) === JSON.stringify(y)) return;
        if (k === 'payments') out.push(`${label}: ${(x || []).length}→${(y || []).length}`);
        else if (typeof y === 'object' || typeof x === 'object') out.push(label);
        else out.push(`${label}: ${cut(x)}→${cut(y)}`);
    });
    return out;
}
function jrAdd(action, entity, ref, detail) {
    appState.journal.push({ id: uid(), ts: new Date().toISOString(), action, entity, ref: ref || '', detail: detail || '' });
    if (appState.journal.length > 3000) appState.journal.splice(0, appState.journal.length - 3000);
}
function jrCapture() {
    if (!JR.prev) { jrReset(); return; }
    const cur = jrSnap(appState), out = [];
    cur.forEach((v, k) => {
        const p = JR.prev.get(k);
        if (!p) { out.push({ action: 'הוספה', entity: v.e, ref: jrDesc(v.e, v.o), detail: '', k }); return; }
        if (p.s === v.s) return;
        const diff = jrDiff(p.o, v.o);
        if (!diff.length) return;
        let action = 'עדכון';
        if (v.e === 'תנועה' && (v.o.payments || []).length > (p.o.payments || []).length) {
            action = 'תשלום';
            const np = v.o.payments[v.o.payments.length - 1];
            if (np) diff.unshift(`התקבל/שולם ${fmtMoney(np.amount)}`);
        }
        out.push({ action, entity: v.e, ref: jrDesc(v.e, v.o), detail: diff.join(' · '), k, onlyStock: v.e === 'מוצר' && diff.every(d => d.startsWith('מלאי')) });
    });
    JR.prev.forEach((p, k) => { if (!cur.has(k)) out.push({ action: 'מחיקה', entity: p.e, ref: jrDesc(p.e, p.o), detail: '', k }); });
    const docAdded = out.some(o => o.entity === 'מסמך' && o.action === 'הוספה');
    out.filter(o => !(docAdded && o.onlyStock)).forEach(o => jrAdd(o.action, o.entity, o.ref, o.detail));
    JR.prev = cur;
}
function jrLocalDate(ts) { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function jrFiltered() {
    const q = $('j-search').value.trim().toLowerCase(), en = $('j-entity').value, ac = $('j-action').value, f = $('j-from').value, t = $('j-to').value;
    return appState.journal.filter(j => {
        if (en && j.entity !== en) return false;
        if (ac && j.action !== ac) return false;
        const d = jrLocalDate(j.ts);
        if (f && d < f) return false;
        if (t && d > t) return false;
        if (q && !(j.ref + ' ' + j.detail + ' ' + j.entity).toLowerCase().includes(q)) return false;
        return true;
    }).slice().reverse();
}
function renderJournal() {
    const rows = jrFiltered();
    const badge = { 'הוספה': 'b-paid', 'תשלום': 'b-paid', 'עדכון': 'b-warn', 'מחיקה': 'b-late' };
    const setText = (id, value) => { const el = $(id); if (el) el.textContent = String(value); };
    setText('j-kpi-total', rows.length);
    setText('j-kpi-add', rows.filter(j => j.action === 'הוספה' || j.action === 'תשלום').length);
    setText('j-kpi-edit', rows.filter(j => j.action === 'עדכון').length);
    setText('j-kpi-delete', rows.filter(j => j.action === 'מחיקה').length);
    setText('j-count', `${rows.length.toLocaleString('he-IL')} רשומות נמצאו` + (rows.length > 500 ? ' · מוצגות 500 האחרונות' : ''));
    $('j-body').innerHTML = rows.slice(0, 500).map(j => {
        const date = new Date(j.ts);
        const dateText = date.toLocaleDateString('he-IL');
        const timeText = date.toLocaleTimeString('he-IL', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
        return `<tr><td><div>${esc(dateText)}</div><div style="font-size:.76rem">${esc(timeText)}</div></td><td>${esc(j.ref || '—')}</td><td><span class="badge">${esc(j.entity || '—')}</span></td><td><span class="badge ${badge[j.action] || 'b-open'}">${esc(j.action || '—')}</span></td><td>${esc(j.detail || 'ללא פירוט נוסף')}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="empty-state">לא נמצאו רשומות לפי המסננים שנבחרו</td></tr>';
}
function exportJournalCSV() {
    const head = ['תאריך ושעה', 'פעולה', 'רשומה', 'פרטים', 'שינוי'];
    const rows = jrFiltered().map(j => [new Date(j.ts).toLocaleString('he-IL'), j.action, j.entity, j.ref, j.detail].map(csvCell).join(','));
    downloadBlob('﻿' + [head.map(csvCell).join(','), ...rows].join('\r\n'), 'text/csv;charset=utf-8;', `journal_${todayStr()}.csv`);
}

/* =========================================================
   ACCOUNTING JOURNAL (double-entry)
   ========================================================= */
const AJ = { view: 'journal', editingId: '', accountEditingCode: '', modalLines: 2 };
const ajDate = d => formatDate(String(d || ''));
const ajMoney = n => new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(round2(n || 0));
const ajAccounts = (includeInactive = false) => (appState.accountingAccounts || AJ_DEFAULT_ACCOUNTS).filter(a => includeInactive || a.active !== false).slice().sort((a,b) => String(a.code).localeCompare(String(b.code), 'en'));
const ajAccount = code => ajAccounts(true).find(a => String(a.code) === String(code)) || null;
const ajAccountName = code => (ajAccount(code) || {}).name || (String(code || '') ? `חשבון ${code}` : 'לא נבחר חשבון');
const ajTypeFor = code => (ajAccount(code) || {}).type || 'asset';
const ajNormalSide = code => ['liability','equity','income'].includes(ajTypeFor(code)) ? 'credit' : 'debit';
const ajIsSystem = e => e && e.source === 'system';
const ajCurrentYear = () => { const raw = $('aj-year') ? $('aj-year').value : ''; return raw ? Math.max(2000, Math.min(2100, Math.round(num(raw, parts(todayStr()).y)))) : parts(todayStr()).y; };
const ajManualEntries = () => (appState.accountingEntries || []).map(e => ({ ...e, source: 'manual' }));
function ajSystemEntries(year) {
    // Generated live from existing source records. This does not write a second copy to storage.
    let sourceRows = [];
    try { sourceRows = exJournal(year); } catch (e) { return []; }
    const groups = new Map();
    sourceRows.forEach((r, index) => {
        const baseText = String(r.text || 'תנועת מערכת').replace(/\s+מע״מ$/, '').trim();
        const key = [r.date, r.ref, baseText].join('|');
        if (!groups.has(key)) groups.set(key, { id: `sys-${year}-${groups.size+1}`, no: `מ-${String(groups.size+1).padStart(4,'0')}`, date: r.date, ref: String(r.ref || ''), description: baseText, status: 'posted', source: 'system', lines: [], seq: index });
        const g = groups.get(key);
        let dr = g.lines.find(l => l.accountCode === String(r.dr));
        if (!dr) { dr = { id: uid(), accountCode: String(r.dr), accountName: String(r.drName || ajAccountName(r.dr)), memo: baseText, debit: 0, credit: 0 }; g.lines.push(dr); }
        dr.debit = round2(dr.debit + Number(r.amount || 0));
        let cr = g.lines.find(l => l.accountCode === String(r.cr));
        if (!cr) { cr = { id: uid(), accountCode: String(r.cr), accountName: String(r.crName || ajAccountName(r.cr)), memo: baseText, debit: 0, credit: 0 }; g.lines.push(cr); }
        cr.credit = round2(cr.credit + Number(r.amount || 0));
    });
    return Array.from(groups.values()).map(e => ({ ...e, lines: e.lines.filter(l => l.debit || l.credit) }));
}
function ajAllEntries(year = ajCurrentYear()) {
    return [...ajSystemEntries(year), ...ajManualEntries().filter(e => String(e.date || '').slice(0,4) === String(year))]
        .sort((a,b) => String(b.date).localeCompare(String(a.date)) || (Number(b.no)||0) - (Number(a.no)||0));
}
function ajTotals(entry) {
    const debit = round2((entry.lines || []).reduce((n,l) => n + num(l.debit), 0));
    const credit = round2((entry.lines || []).reduce((n,l) => n + num(l.credit), 0));
    return { debit, credit, diff: round2(debit-credit) };
}
function ajFilters() {
    const q = String(($('aj-search') || {}).value || '').trim().toLowerCase();
    const f = ($('aj-from') || {}).value || '', t = ($('aj-to') || {}).value || '';
    const account = ($('aj-account-filter') || {}).value || '', status = ($('aj-status-filter') || {}).value || '';
    return ajAllEntries().filter(e => {
        if (f && e.date < f) return false;
        if (t && e.date > t) return false;
        if (status && e.status !== status) return false;
        if (account && !(e.lines || []).some(l => String(l.accountCode) === account)) return false;
        if (q) {
            const hay = [e.no,e.ref,e.description,e.source,e.status,...(e.lines||[]).flatMap(l => [l.accountCode, l.accountName || ajAccountName(l.accountCode),l.memo])].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });
}
function ajAccountOptions(selected = '', includeInactive = false) {
    const accounts = ajAccounts(includeInactive);
    return '<option value="">בחר חשבון</option>' + accounts.map(a => `<option value="${esc(a.code)}" ${String(selected)===String(a.code)?'selected':''}>${esc(a.code)} · ${esc(a.name)}${a.active===false?' (לא פעיל)':''}</option>`).join('');
}
function ajFillFilters() {
    if ($('aj-account-filter')) {
        const cur = $('aj-account-filter').value;
        $('aj-account-filter').innerHTML = '<option value="">כל החשבונות</option>' + ajAccounts().map(a => `<option value="${esc(a.code)}">${esc(a.code)} · ${esc(a.name)}</option>`).join('');
        $('aj-account-filter').value = ajAccounts().some(a => a.code === cur) ? cur : '';
    }
    if ($('aj-ledger-account')) {
        const cur = $('aj-ledger-account').value;
        $('aj-ledger-account').innerHTML = ajAccounts().map(a => `<option value="${esc(a.code)}">${esc(a.code)} · ${esc(a.name)}</option>`).join('') || '<option value="">אין חשבונות פעילים</option>';
        if (ajAccounts().some(a => a.code === cur)) $('aj-ledger-account').value = cur;
    }
}
function ajRenderJournal() {
    if (!$('aj-body')) return;
    ajFillFilters();
    const entries = ajFilters();
    const allTotals = entries.reduce((a,e) => { const t=ajTotals(e); a.debit=round2(a.debit+t.debit); a.credit=round2(a.credit+t.credit); return a; }, {debit:0,credit:0});
    $('aj-kpi-count').textContent = String(entries.length);
    $('aj-kpi-debit').textContent = fmtMoney(allTotals.debit);
    $('aj-kpi-credit').textContent = fmtMoney(allTotals.credit);
    $('aj-kpi-diff').textContent = fmtMoney(allTotals.debit-allTotals.credit);
    $('aj-count').textContent = `${entries.length.toLocaleString('he-IL')} פקודות לשנת ${ajCurrentYear()} · ${entries.filter(e=>ajIsSystem(e)).length} פקודות מערכת · ${entries.filter(e=>!ajIsSystem(e)).length} פקודות ידניות`;
    const badge = allTotals.debit === allTotals.credit ? 'balanced' : 'unbalanced';
    $('aj-balance-indicator').className = 'aj-balance-indicator ' + badge;
    $('aj-balance-indicator').textContent = badge === 'balanced' ? 'סה״כ חובה וזכות שווים' : 'נמצא הפרש בסינון הנוכחי';
    let html = '';
    entries.forEach(e => {
        const totals = ajTotals(e), n = Math.max(1,(e.lines||[]).length), system = ajIsSystem(e);
        (e.lines || []).forEach((l,i) => {
            html += `<tr class="${i===0?'aj-entry-start':''} ${system?'aj-system-row':'aj-manual-row'}">`;
            if (i===0) {
                html += `<td rowspan="${n}"><strong>${esc(e.no)}</strong>${system?'<div class="aj-source-tag">מערכת</div>':'<div class="aj-source-tag manual">ידנית</div>'}</td>`;
                html += `<td rowspan="${n}">${esc(formatDate(e.date))}</td><td rowspan="${n}">${esc(e.ref || '—')}</td>`;
                html += `<td rowspan="${n}"><div class="aj-desc">${esc(e.description || 'ללא פירוט')}</div><div class="aj-entry-total">פקודה: ${ajMoney(totals.debit)} ₪</div></td>`;
            }
            html += `<td><span class="aj-account-code">${esc(l.accountCode || '')}</span> ${esc(l.accountName || ajAccountName(l.accountCode))}${l.memo && l.memo !== e.description ? `<div class="hint">${esc(l.memo)}</div>`:''}</td>`;
            html += `<td class="money ${l.debit?'aj-debit':''}">${l.debit ? ajMoney(l.debit) : '—'}</td><td class="money ${l.credit?'aj-credit':''}">${l.credit ? ajMoney(l.credit) : '—'}</td>`;
            if (i===0) {
                const reversing = !system && !!e.reversesEntryId;
                const reversalEntry = !system && !reversing ? (appState.accountingEntries||[]).find(x=>x.reversesEntryId===e.id && x.status==='posted') : null;
                const statusLabel = e.status==='posted' ? (reversing ? `ביטול פקודה #${esc(e.reversesEntryNo||'')}` : reversalEntry ? `רשומה · בוטלה בפקודה #${esc(reversalEntry.no)}` : 'רשומה · נעולה') : 'טיוטה';
                html += `<td rowspan="${n}"><span class="aj-status ${e.status==='posted'?'posted':'draft'}">${statusLabel}</span></td>`;
                const actions = system ? '<button type="button" class="btn btn-secondary btn-xs" disabled title="פקודת מערכת נגזרת מנתוני המקור">מערכת</button>' : e.status!=='posted' ? `<button type="button" class="btn btn-secondary btn-xs" data-aj-edit="${esc(e.id)}" title="עריכת טיוטה"><i class="fa-solid fa-pen"></i></button> <button type="button" class="btn btn-secondary btn-xs" data-aj-duplicate="${esc(e.id)}" title="שכפול"><i class="fa-regular fa-copy"></i></button> <button type="button" class="btn btn-danger btn-xs" data-aj-delete="${esc(e.id)}" title="מחיקת טיוטה"><i class="fa-solid fa-trash"></i></button>` : `<button type="button" class="btn btn-secondary btn-xs" data-aj-duplicate="${esc(e.id)}" title="שכפול לפקודה חדשה"><i class="fa-regular fa-copy"></i></button>${(!reversing && !reversalEntry) ? ` <button type="button" class="btn btn-secondary btn-xs" data-aj-reverse="${esc(e.id)}" title="יצירת פקודת ביטול מקושרת"><i class="fa-solid fa-rotate-left"></i> ביטול</button>` : ''}`;
                html += `<td rowspan="${n}" class="no-print aj-actions">${actions}</td>`;
            }
            html += '</tr>';
        });
    });
    $('aj-body').innerHTML = html || '<tr><td colspan="9" class="empty-state">לא נמצאו פקודות בשנה ובמסננים שנבחרו. לחץ על ״פקודת יומן חדשה״ כדי ליצור פקודה ידנית.</td></tr>';
    $('aj-foot').innerHTML = `<tr><th colspan="5">סה״כ לתצוגה</th><th class="money">${ajMoney(allTotals.debit)}</th><th class="money">${ajMoney(allTotals.credit)}</th><th colspan="2">הפרש: ${ajMoney(allTotals.debit-allTotals.credit)} ₪</th></tr>`;
}
function ajTrialRows() {
    const entries = ajAllEntries().filter(e => e.status === 'posted');
    const map = new Map();
    entries.forEach(e => (e.lines||[]).forEach(l => {
        const code = String(l.accountCode || ''); if (!code) return;
        if (!map.has(code)) map.set(code,{code,name:l.accountName || ajAccountName(code),debit:0,credit:0});
        const a=map.get(code); a.debit=round2(a.debit+num(l.debit)); a.credit=round2(a.credit+num(l.credit));
    }));
    return Array.from(map.values()).map(a => { const net=round2(a.debit-a.credit); return {...a, debitBalance:Math.max(0,net), creditBalance:Math.max(0,-net)}; }).sort((a,b)=>a.code.localeCompare(b.code,'en'));
}
function ajRenderTrial() {
    if (!$('aj-trial-body')) return;
    const rows=ajTrialRows(), sum=rows.reduce((a,r)=>({debit:round2(a.debit+r.debit),credit:round2(a.credit+r.credit),db:round2(a.db+r.debitBalance),cb:round2(a.cb+r.creditBalance)}),{debit:0,credit:0,db:0,cb:0});
    $('aj-trial-body').innerHTML=rows.map(r=>`<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td class="money">${ajMoney(r.debit)}</td><td class="money">${ajMoney(r.credit)}</td><td class="money">${r.debitBalance?ajMoney(r.debitBalance):'—'}</td><td class="money">${r.creditBalance?ajMoney(r.creditBalance):'—'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty-state">אין עדיין פקודות רשומות לשנה שנבחרה</td></tr>';
    $('aj-trial-foot').innerHTML=`<tr><th colspan="2">סה״כ</th><th class="money">${ajMoney(sum.debit)}</th><th class="money">${ajMoney(sum.credit)}</th><th class="money">${ajMoney(sum.db)}</th><th class="money">${ajMoney(sum.cb)}</th></tr>`;
    $('aj-trial-summary').innerHTML=`<span>סך תנועות חובה: <strong>${ajMoney(sum.debit)} ₪</strong></span><span>סך תנועות זכות: <strong>${ajMoney(sum.credit)} ₪</strong></span><span class="${Math.abs(sum.debit-sum.credit)<0.01?'aj-good':'aj-bad'}">הפרש: <strong>${ajMoney(sum.debit-sum.credit)} ₪</strong></span>`;
}
function ajLedgerRows() {
    const code = ($('aj-ledger-account')||{}).value || '';
    const from = ($('aj-ledger-from')||{}).value || '', to = ($('aj-ledger-to')||{}).value || '';
    const arr=[];
    ajAllEntries().filter(e=>e.status==='posted' && (!from||e.date>=from) && (!to||e.date<=to)).forEach(e=>(e.lines||[]).forEach(l=>{ if(String(l.accountCode)===String(code)) arr.push({entry:e,line:l}); }));
    arr.sort((a,b)=>String(a.entry.date).localeCompare(String(b.entry.date)) || String(a.entry.no).localeCompare(String(b.entry.no),'en'));
    let running=0;
    return arr.map(r=>{ running=round2(running+num(r.line.debit)-num(r.line.credit)); return {...r, running: round2(running * (ajNormalSide(code)==='credit'?-1:1))}; });
}
function ajRenderLedger() {
    if (!$('aj-ledger-body')) return;
    const code=$('aj-ledger-account').value, rows=ajLedgerRows();
    $('aj-ledger-title').textContent=`כרטסת: ${code} · ${ajAccountName(code)}`;
    $('aj-ledger-sub').textContent=`שנה ${ajCurrentYear()} · ${rows.length} שורות תנועה · היתרה מוצגת לפי צד היתרה הטבעי של החשבון`;
    let debit=0,credit=0;
    $('aj-ledger-body').innerHTML=rows.map(r=>{debit=round2(debit+num(r.line.debit));credit=round2(credit+num(r.line.credit));return `<tr><td>${esc(formatDate(r.entry.date))}</td><td>${esc(r.entry.no)}</td><td>${esc(r.entry.ref||'—')}</td><td>${esc(r.entry.description||r.line.memo||'')}</td><td class="money">${r.line.debit?ajMoney(r.line.debit):'—'}</td><td class="money">${r.line.credit?ajMoney(r.line.credit):'—'}</td><td class="money">${ajMoney(r.running)} ₪ ${r.running<0?'(יתרת נגד)':''}</td></tr>`;}).join('') || '<tr><td colspan="7" class="empty-state">אין תנועות לחשבון זה בשנה/טווח שנבחרו</td></tr>';
    const last=rows.length?rows[rows.length-1].running:0;
    $('aj-ledger-foot').innerHTML=`<tr><th colspan="4">סה״כ ותוצאת כרטסת</th><th class="money">${ajMoney(debit)}</th><th class="money">${ajMoney(credit)}</th><th class="money">${ajMoney(last)} ₪</th></tr>`;
}
function ajRenderAll() { ajRenderJournal(); ajRenderTrial(); ajFillFilters(); ajRenderLedger(); }
function ajSetTab(tab) {
    AJ.view=tab;
    document.querySelectorAll('[data-aj-tab]').forEach(b=>b.classList.toggle('active',b.dataset.ajTab===tab));
    ['journal','trial','ledger','audit'].forEach(v=>{ const el=$(`aj-view-${v}`); if(el) el.hidden=v!==tab; });
    const top=$('aj-new'); if(top) top.style.display=tab==='audit'?'none':'';
    const imp=$('aj-import'); if(imp) imp.style.display=tab==='audit'?'none':'';
    const acc=$('aj-accounts'); if(acc) acc.style.display=tab==='audit'?'none':'';
    const exp=$('aj-export'); if(exp) exp.style.display=tab==='audit'?'none':'';
    const pr=$('aj-print'); if(pr) pr.style.display='';
    if(tab==='audit') renderJournal();
    else ajRenderAll();
}
function ajOpenEntry(entry = null, duplicate = false) {
    if(entry && !duplicate && entry.source!=='system' && entry.status==='posted'){toast('פקודה שנרשמה נעולה. לצורך תיקון יש ליצור פקודת ביטול או פקודת תיקון חדשה.',true);return;}
    const e=entry?JSON.parse(JSON.stringify(entry)):null;
    AJ.editingId=(!duplicate && e && e.source!=='system')?e.id:'';
    const no = e && !duplicate ? e.no : (appState.nextJournalNo || 1);
    const date = e && !duplicate ? e.date : todayStr();
    const ref = duplicate ? '' : (e && e.ref || '');
    const desc = duplicate ? (e && e.description ? 'העתק: '+e.description : '') : (e && e.description || '');
    let lines=e && e.lines ? e.lines : [{accountCode:'',memo:'',debit:0,credit:0},{accountCode:'',memo:'',debit:0,credit:0}];
    if(duplicate) lines=lines.map(l=>({...l,id:uid()}));
    while(lines.length<2) lines.push({accountCode:'',memo:'',debit:0,credit:0});
    AJ.modalLines=lines.length;
    const lineHtml=lines.map((l,i)=>ajLineHtml(l,i)).join('');
    openModal(`<div class="aj-modal-head"><div><h2>${AJ.editingId?'עריכת פקודת יומן':duplicate?'שכפול פקודת יומן':'פקודת יומן חדשה'}</h2><p>מספר פקודה ${AJ.editingId?esc(no):'יוקצה בעת השמירה'} · חובה וזכות חייבות להיות שוות כדי לרשום את הפקודה</p></div></div>
      <form id="aj-entry-form" data-entry-id="${esc(AJ.editingId)}">
       <div class="aj-entry-head-fields"><label>תאריך פקודה<input type="date" id="aj-entry-date" required value="${esc(date)}"></label><label>אסמכתה<input type="text" id="aj-entry-ref" maxlength="100" value="${esc(ref)}" placeholder="מס׳ מסמך / אסמכתה"></label><label class="aj-desc-field">פרטים / תיאור<input type="text" id="aj-entry-desc" maxlength="300" required value="${esc(desc)}" placeholder="תיאור תמציתי של הפקודה"></label></div>
       <div class="aj-entry-line-head"><h3>שורות פקודה</h3><button type="button" class="btn btn-secondary" data-aj-modal="add-line"><i class="fa-solid fa-plus"></i> הוספת שורה</button></div>
       <div class="table-container aj-lines-wrap"><table class="aj-lines-table"><thead><tr><th>#</th><th>חשבון</th><th>פרטי שורה</th><th>חובה (₪)</th><th>זכות (₪)</th><th></th></tr></thead><tbody id="aj-lines-body">${lineHtml}</tbody><tfoot><tr><th colspan="3">סה״כ</th><th id="aj-modal-debit">0.00</th><th id="aj-modal-credit">0.00</th><th id="aj-modal-diff">הפרש: 0.00</th></tr></tfoot></table></div>
       <div class="aj-modal-validation" id="aj-modal-validation">השלם את שורות הפקודה ובדוק שהפקודה מאוזנת.</div>
       <div class="aj-modal-footer"><button type="button" class="btn btn-secondary" data-aj-modal="cancel">ביטול</button><button type="button" class="btn btn-secondary" data-aj-modal="draft">שמירה כטיוטה</button><button type="button" class="btn btn-primary" data-aj-modal="post"><i class="fa-solid fa-check"></i> שמירה ורישום</button></div>
      </form>`, false);
    $('modal-card').classList.add('aj-wide');
    ajUpdateModalTotals();
}
function ajLineHtml(l,i) {
    return `<tr data-aj-line="${i}"><td class="aj-line-num">${i+1}</td><td><select class="aj-line-account" required>${ajAccountOptions(l.accountCode||'')}</select></td><td><input class="aj-line-memo" maxlength="200" value="${esc(l.memo||'')}" placeholder="פרטי שורה (רשות)"></td><td><input type="number" class="aj-line-debit" min="0" step="0.01" value="${num(l.debit)?num(l.debit):''}" inputmode="decimal" placeholder="0.00"></td><td><input type="number" class="aj-line-credit" min="0" step="0.01" value="${num(l.credit)?num(l.credit):''}" inputmode="decimal" placeholder="0.00"></td><td><button type="button" class="btn btn-secondary btn-xs" data-aj-modal="remove-line" title="הסרת שורה" ${i<2?'disabled':''}><i class="fa-solid fa-xmark"></i></button></td></tr>`;
}
function ajUpdateModalTotals() {
    if (!$('aj-lines-body')) return;
    let debit=0,credit=0;
    $('aj-lines-body').querySelectorAll('tr').forEach(tr=>{debit+=Math.max(0,num(tr.querySelector('.aj-line-debit').value));credit+=Math.max(0,num(tr.querySelector('.aj-line-credit').value));});
    debit=round2(debit);credit=round2(credit);const diff=round2(debit-credit);
    $('aj-modal-debit').textContent=ajMoney(debit);$('aj-modal-credit').textContent=ajMoney(credit);$('aj-modal-diff').textContent=`הפרש: ${ajMoney(diff)}`;
    const valid=Math.abs(diff)<0.01 && debit>0 && $('aj-lines-body').querySelectorAll('tr').length>=2;
    $('aj-modal-diff').className=valid?'aj-good':'aj-bad';
    $('aj-modal-validation').className='aj-modal-validation '+(valid?'valid':'invalid');
    $('aj-modal-validation').textContent=valid?'הפקודה מאוזנת וניתן לרשום אותה.':'הפקודה אינה מאוזנת עדיין. ניתן לשמור כטיוטה; רישום יחייב סך חובה השווה לסך זכות.';
    $('aj-lines-body').querySelectorAll('tr').forEach(tr=>{
        const dr=tr.querySelector('.aj-line-debit'),cr=tr.querySelector('.aj-line-credit');
        if(Number(dr.value)>0) cr.classList.add('aj-muted-input'); else cr.classList.remove('aj-muted-input');
        if(Number(cr.value)>0) dr.classList.add('aj-muted-input'); else dr.classList.remove('aj-muted-input');
    });
}
function ajCollectModalLines() {
    return Array.from($('aj-lines-body').querySelectorAll('tr')).map(tr=>({id:uid(),accountCode:tr.querySelector('.aj-line-account').value,memo:tr.querySelector('.aj-line-memo').value.trim(),debit:round2(Math.max(0,num(tr.querySelector('.aj-line-debit').value))),credit:round2(Math.max(0,num(tr.querySelector('.aj-line-credit').value)))})).filter(l=>l.accountCode && (l.debit>0 || l.credit>0 || l.memo));
}
function ajSubmitEntry(asPosted) {
    const date=$('aj-entry-date').value,ref=$('aj-entry-ref').value.trim(),description=$('aj-entry-desc').value.trim(),lines=ajCollectModalLines();
    if(!date || !description){toast('יש למלא תאריך ותיאור לפקודה',true);return;}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number(date.slice(0,4))<2000 || Number(date.slice(0,4))>2100){toast('תאריך הפקודה אינו תקין',true);return;}
    if(lines.some(l=>l.debit>0 && l.credit>0)){toast('בכל שורה יש לרשום חובה או זכות, לא את שניהם',true);return;}
    if(lines.some(l=>!ajAccount(l.accountCode) || ajAccount(l.accountCode).active===false)){toast('בחר חשבון פעיל לכל שורת פקודה',true);return;}
    const entry={date,ref,description,lines};const totals=ajTotals(entry);
    if(asPosted && (lines.length<2 || totals.debit<=0 || Math.abs(totals.diff)>=0.01)){toast('לא ניתן לרשום: נדרשות לפחות שתי שורות, סכום חיובי וסך חובה השווה לסך זכות',true);return;}
    if(!lines.length){toast('יש להזין לפחות שורת חשבון אחת כדי לשמור טיוטה',true);return;}
    const now=new Date().toISOString();let saved;
    if(AJ.editingId){
        const ix=appState.accountingEntries.findIndex(e=>e.id===AJ.editingId);if(ix<0){toast('הפקודה לא נמצאה',true);return;}
        if(appState.accountingEntries[ix].status==='posted'){toast('לא ניתן לשנות פקודת יומן שכבר נרשמה. צור פקודת ביטול או תיקון.',true);return;}
        const oldStatus=appState.accountingEntries[ix].status;
        saved={...appState.accountingEntries[ix],date,ref,description,lines,status:asPosted?'posted':'draft',updatedAt:now};appState.accountingEntries[ix]=saved;
        jrAdd(asPosted && oldStatus!=='posted'?'רישום':'עדכון','פקודת יומן',`#${saved.no}`,`${description} · חובה ${ajMoney(totals.debit)} · זכות ${ajMoney(totals.credit)}`);
    }else{
        const no=Math.max(1,Math.round(num(appState.nextJournalNo,1)));appState.nextJournalNo=no+1;
        saved={id:uid(),no,date,ref,description,lines,status:asPosted?'posted':'draft',source:'manual',createdAt:now,updatedAt:now};appState.accountingEntries.push(saved);
        jrAdd('הוספה','פקודת יומן',`#${no}`,`${description} · חובה ${ajMoney(totals.debit)} · זכות ${ajMoney(totals.credit)}`);
    }
    if(saveState()){closeModal();$('modal-card').classList.remove('aj-wide');if($('aj-year'))$('aj-year').value=Number(date.slice(0,4));ajRenderAll();toast(asPosted?'פקודת היומן נשמרה ונרשמה':'הטיוטה נשמרה');}
}
function ajDeleteEntry(id) {
    const e=appState.accountingEntries.find(x=>x.id===id);if(!e)return;
    if(e.status==='posted'){toast('פקודה שנרשמה אינה ניתנת למחיקה. יש ליצור פקודת ביטול מקושרת.',true);return;}
    if(!confirm(`למחוק את טיוטת פקודה ${e.no} — ${e.description}?\nהמחיקה תתועד ביומן הפעילות.`))return;
    appState.accountingEntries=appState.accountingEntries.filter(x=>x.id!==id);
    jrAdd('מחיקת טיוטה','פקודת יומן',`#${e.no}`,e.description||'');saveState();ajRenderAll();toast('טיוטת הפקודה נמחקה');
}
function ajReverseEntry(id) {
    const original=appState.accountingEntries.find(x=>x.id===id);if(!original)return;
    if(original.status!=='posted' || original.reversesEntryId){toast('ניתן לבטל רק פקודה שנרשמה ואינה פקודת ביטול.',true);return;}
    const existing=(appState.accountingEntries||[]).find(x=>x.reversesEntryId===original.id && x.status==='posted');
    if(existing){toast(`הפקודה כבר בוטלה בפקודה #${existing.no}`,true);return;}
    if(!confirm(`ליצור פקודת ביטול חדשה עבור פקודה #${original.no} — ${original.description}?\nהפקודה המקורית תישאר ללא שינוי. פקודת הביטול תירשם בתאריך ${todayStr()}.`))return;
    const lines=(original.lines||[]).map(l=>({id:uid(),accountCode:String(l.accountCode),memo:`ביטול: ${String(l.memo||original.description||'').slice(0,160)}`,debit:round2(num(l.credit,0)),credit:round2(num(l.debit,0))}));
    const totals={debit:round2(lines.reduce((n,l)=>n+l.debit,0)),credit:round2(lines.reduce((n,l)=>n+l.credit,0))};
    if(lines.length<2 || totals.debit<=0 || Math.abs(totals.debit-totals.credit)>=0.01){toast('לא ניתן לבטל: הפקודה המקורית אינה מאוזנת או שאינה תקינה.',true);return;}
    const no=Math.max(1,Math.round(num(appState.nextJournalNo,1)));appState.nextJournalNo=no+1;
    const now=new Date().toISOString(),date=todayStr();
    const reversal={id:uid(),no,date,ref:original.ref||String(original.no),description:`ביטול פקודה #${original.no} · ${original.description}`.slice(0,300),lines,status:'posted',source:'manual',createdAt:now,updatedAt:now,reversesEntryId:original.id,reversesEntryNo:original.no};
    appState.accountingEntries.push(reversal);
    jrAdd('ביטול','פקודת יומן',`#${no}`,`ביטול פקודה #${original.no} · ${reversal.description}`);
    if(saveState()){if($('aj-year'))$('aj-year').value=Number(date.slice(0,4));ajRenderAll();toast(`נוצרה פקודת ביטול #${no}; הפקודה המקורית נשמרה ללא שינוי.`);}
}
function ajOpenAccounts() {
    AJ.accountEditingCode='';
    const rows=ajAccounts(true).map(a=>`<tr><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td>${esc(AJ_TYPE_LABEL[a.type]||a.type)}</td><td>${a.active===false?'לא פעיל':'פעיל'}</td><td><button class="btn btn-secondary btn-xs" type="button" data-aj-acc-edit="${esc(a.code)}"><i class="fa-solid fa-pen"></i> עריכה</button> ${!a.builtin?`<button class="btn btn-danger btn-xs" type="button" data-aj-acc-delete="${esc(a.code)}"><i class="fa-solid fa-trash"></i></button>`:''}</td></tr>`).join('');
    openModal(`<div class="aj-modal-head"><div><h2>ניהול תרשים חשבונות</h2><p>קוד חשבון חייב להיות ייחודי. חשבון שכבר שימש בפקודות לא ניתן למחוק.</p></div></div><div class="table-container aj-account-list"><table class="aj-table"><thead><tr><th>קוד</th><th>שם חשבון</th><th>סיווג</th><th>מצב</th><th>פעולות</th></tr></thead><tbody>${rows}</tbody></table></div><form id="aj-account-form" class="aj-account-form"><h3 id="aj-account-form-title">הוספת חשבון</h3><div class="aj-entry-head-fields"><label>קוד חשבון<input id="aj-acc-code" inputmode="numeric" pattern="[0-9]{1,12}" maxlength="12" required placeholder="לדוגמה 1205"></label><label>שם חשבון<input id="aj-acc-name" maxlength="120" required placeholder="שם החשבון"></label><label>סיווג<select id="aj-acc-type" required><option value="asset">נכס</option><option value="liability">התחייבות</option><option value="equity">הון</option><option value="income">הכנסה</option><option value="expense">הוצאה</option></select></label></div><div class="aj-account-actions"><label class="aj-check"><input id="aj-acc-active" type="checkbox" checked> חשבון פעיל</label><button class="btn btn-secondary" type="button" data-aj-modal="account-reset">ניקוי טופס</button><button class="btn btn-primary" type="submit">שמירת חשבון</button></div></form>`,false);
    $('modal-card').classList.add('aj-wide');
}
function ajResetAccountForm() {
    AJ.accountEditingCode='';$('aj-acc-code').disabled=false;$('aj-acc-code').value='';$('aj-acc-name').value='';$('aj-acc-type').value='asset';$('aj-acc-active').checked=true;$('aj-account-form-title').textContent='הוספת חשבון';
}
function ajEditAccount(code) {
    const a=ajAccount(code);if(!a)return;
    AJ.accountEditingCode=code;$('aj-acc-code').value=a.code;$('aj-acc-code').disabled=true;$('aj-acc-name').value=a.name;$('aj-acc-type').value=a.type;$('aj-acc-active').checked=a.active!==false;$('aj-account-form-title').textContent=`עריכת חשבון ${a.code}`;
    $('aj-acc-name').focus();
}
function ajSaveAccount(form) {
    const code=$('aj-acc-code').value.trim(),name=$('aj-acc-name').value.trim(),type=$('aj-acc-type').value,active=$('aj-acc-active').checked;
    if(!/^\d{1,12}$/.test(code)||!name){toast('יש להזין קוד מספרי ושם חשבון',true);return;}
    const existing=ajAccount(code);
    if(existing && code!==AJ.accountEditingCode){toast('קוד החשבון כבר קיים',true);return;}
    if(AJ.accountEditingCode){
        const a=ajAccount(AJ.accountEditingCode);if(!a)return;
        const usedInPosted=(appState.accountingEntries||[]).some(e=>e.status==='posted'&&(e.lines||[]).some(l=>String(l.accountCode)===String(code)));
        const usedInSystem=Object.values(exAcct()).map(String).includes(String(code));
        if(a.type!==type&&(usedInPosted||usedInSystem)){toast('לא ניתן לשנות סיווג חשבון שכבר שימש ברישום. ניתן לשנות שם או לסמן כלא פעיל.',true);return;}
        a.name=name;a.type=type;a.active=active;
    }
    else appState.accountingAccounts.push({code,name,type,active,builtin:false});
    jrAdd(AJ.accountEditingCode?'עדכון':'הוספה','חשבון חשבונאי',code,`${name} · ${AJ_TYPE_LABEL[type]}`);
    if(saveState()){ajOpenAccounts();ajRenderAll();toast('תרשים החשבונות נשמר');}
}
function ajDeleteAccount(code) {
    const a=ajAccount(code);if(!a || a.builtin)return;
    const used=(appState.accountingEntries||[]).some(e=>(e.lines||[]).some(l=>String(l.accountCode)===String(code)));
    const systemUsed=Object.values(exAcct()).map(String).includes(String(code)) || ajSystemEntries(ajCurrentYear()).some(e=>(e.lines||[]).some(l=>String(l.accountCode)===String(code)));
    if(used||systemUsed){toast('החשבון כבר בשימוש. ניתן לסמן אותו כלא פעיל במקום למחוק.',true);return;}
    if(!confirm(`למחוק את החשבון ${code} — ${a.name}?`))return;
    appState.accountingAccounts=appState.accountingAccounts.filter(x=>x.code!==code);jrAdd('מחיקה','חשבון חשבונאי',code,a.name);saveState();ajOpenAccounts();ajRenderAll();
}
function ajExportCurrentCSV() {
    const rows=ajFilters(),head=['מספר פקודה','תאריך','אסמכתה','תיאור פקודה','קוד חשבון','שם חשבון','פרטי שורה','חובה','זכות','מצב','מקור'];
    const body=[];rows.forEach(e=>(e.lines||[]).forEach(l=>body.push([e.no,e.date,e.ref,e.description,l.accountCode,ajAccountName(l.accountCode),l.memo,l.debit,l.credit,e.status,ajIsSystem(e)?'מערכת':'ידנית'].map(csvCell).join(','))));
    downloadBlob('﻿'+[head.map(csvCell).join(','),...body].join('\r\n'),'text/csv;charset=utf-8;',`פקודות_יומן_${ajCurrentYear()}.csv`);
}
/* ---- Import accounting journal entries from CSV / TSV ---- */
function ajCsvRows(text, delimiter) {
    const rows=[]; let row=[], field='', quoted=false;
    text=String(text||'').replace(/^\uFEFF/,'');
    for(let i=0;i<text.length;i++){
        const ch=text[i];
        if(quoted){
            if(ch==='"' && text[i+1]==='"'){field+='"';i++;}
            else if(ch==='"') quoted=false;
            else field+=ch;
        }else if(ch==='"' && field==='') quoted=true;
        else if(ch===delimiter){row.push(field);field='';}
        else if(ch==='\n' || ch==='\r'){
            if(ch==='\r' && text[i+1]==='\n') i++;
            row.push(field);field='';
            if(row.some(v=>String(v).trim()!=='')) rows.push(row);
            row=[];
        }else field+=ch;
    }
    row.push(field); if(row.some(v=>String(v).trim()!=='')) rows.push(row);
    return rows;
}
function ajDetectDelimiter(text) {
    const line=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).find(x=>x.trim())||'';
    const counts={',':0,';':0,'\t':0}; let quoted=false;
    for(let i=0;i<line.length;i++){
        const ch=line[i];
        if(ch==='"' && line[i+1]==='"'){i++;continue;}
        if(ch==='"') quoted=!quoted;
        else if(!quoted && Object.prototype.hasOwnProperty.call(counts,ch)) counts[ch]++;
    }
    return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0] || ',';
}
function ajHeaderKey(s){return String(s||'').replace(/^\uFEFF/,'').trim().toLowerCase().replace(/[\s._\-\/\\()\[\]׳״'":]/g,'');}
function ajImportCol(headers, aliases){
    const set=new Set(aliases.map(ajHeaderKey));
    return headers.findIndex(h=>set.has(ajHeaderKey(h)));
}
function ajImportDate(v){
    const t=String(v||'').trim(); if(!t)return '';
    let m=t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    let y,mo,d;
    if(m){y=+m[1];mo=+m[2];d=+m[3];}
    else{
        m=t.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
        if(!m)return '';
        d=+m[1];mo=+m[2];y=+m[3];
    }
    const dt=new Date(Date.UTC(y,mo-1,d));
    if(y<2000||y>2100||dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return '';
    return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function ajImportAmount(v){
    let t=String(v==null?'':v).trim().replace(/[₪\u00a0\s]/g,'').replace(/ש["״']?ח/g,'');
    if(!t)return 0;
    let neg=false;
    if(/^\(.*\)$/.test(t)){neg=true;t=t.slice(1,-1);}
    if(t.includes(',')&&t.includes('.')){
        if(t.lastIndexOf(',')>t.lastIndexOf('.')) t=t.replace(/\./g,'').replace(',','.');
        else t=t.replace(/,/g,'');
    }else if(t.includes(',')){
        if(/,\d{1,2}$/.test(t))t=t.replace(',','.');else t=t.replace(/,/g,'');
    }
    const n=Number(t); if(!Number.isFinite(n))return NaN;
    return neg?-n:n;
}
function ajImportAccountType(v){
    const t=String(v||'').trim().toLowerCase();
    if(['asset','נכס','נכסים','רכוש'].includes(t))return 'asset';
    if(['liability','התחייבות','התחייבויות'].includes(t))return 'liability';
    if(['equity','הון','הון עצמי'].includes(t))return 'equity';
    if(['income','הכנסה','הכנסות'].includes(t))return 'income';
    if(['expense','הוצאה','הוצאות'].includes(t))return 'expense';
    return '';
}
function ajImportAccountCode(v, accountName=''){
    let code=String(v||'').trim().replace(/^'+/,'');
    const m=code.match(/^(\d{1,12})(?:\s|·|\||-|$)/); if(m)code=m[1];
    if(/^\d{1,12}$/.test(code))return code;
    if(accountName){
        const target=String(accountName).trim().toLocaleLowerCase('he');
        const found=ajAccounts(true).find(a=>String(a.name||'').trim().toLocaleLowerCase('he')===target);
        if(found)return String(found.code);
    }
    return '';
}
function ajImportSignature(e){
    const acc=new Map();
    (e.lines||[]).forEach(l=>{const k=String(l.accountCode||'');if(!acc.has(k))acc.set(k,{d:0,c:0});const a=acc.get(k);a.d=round2(a.d+num(l.debit));a.c=round2(a.c+num(l.credit));});
    return [String(e.date||''),String(e.ref||''),String(e.description||'').trim().toLowerCase(),Array.from(acc.entries()).sort((a,b)=>a[0].localeCompare(b[0],'en')).map(([k,v])=>`${k}:${v.d.toFixed(2)}:${v.c.toFixed(2)}`).join('|')].join('~');
}
function ajBuildImport(text, filename){
    const delimiter=ajDetectDelimiter(text), rows=ajCsvRows(text,delimiter);
    if(rows.length<2)throw new Error('הקובץ ריק או אינו מכיל שורת כותרות ונתונים. שמור את הגיליון כ-CSV UTF-8 או TSV.');
    const h=rows[0];
    const c={
        no:ajImportCol(h,['מספר פקודה','מספר פקודת יומן','מספר תנועה','entry_no','entry number','journal no','journal number','entryno']),
        date:ajImportCol(h,['תאריך','date','תאריך פקודה']),
        ref:ajImportCol(h,['אסמכתה','אסמכתא','מספר אסמכתה','reference','ref','מספר מסמך']),
        desc:ajImportCol(h,['תיאור פקודה','תיאור','פרטים','תיאור תנועה','description','memo','details']),
        ac:ajImportCol(h,['קוד חשבון','account code','account_code','חשבון']),
        an:ajImportCol(h,['שם חשבון','account name','account_name']),
        memo:ajImportCol(h,['פרטי שורה','תיאור שורה','line memo','line details','memo שורה']),
        dr:ajImportCol(h,['חובה','debit','debit amount']),
        cr:ajImportCol(h,['זכות','credit','credit amount']),
        drac:ajImportCol(h,['קוד חשבון חובה','חשבון חובה','debit account code','debit account','dr account','dr']),
        dran:ajImportCol(h,['שם חשבון חובה','debit account name','dr account name']),
        crac:ajImportCol(h,['קוד חשבון זכות','חשבון זכות','credit account code','credit account','cr account','cr']),
        cran:ajImportCol(h,['שם חשבון זכות','credit account name','cr account name']),
        amount:ajImportCol(h,['סכום','amount','סכום תנועה','סכום פקודה']),
        type:ajImportCol(h,['סיווג חשבון','סוג חשבון','account type','account_type']),
        source:ajImportCol(h,['מקור','source','journal source']),
        drtype:ajImportCol(h,['סיווג חשבון חובה','סוג חשבון חובה','debit account type']),
        crtype:ajImportCol(h,['סיווג חשבון זכות','סוג חשבון זכות','credit account type'])
    };
    const paired=c.drac>=0&&c.crac>=0&&c.amount>=0;
    const ledger=c.ac>=0&&c.dr>=0&&c.cr>=0;
    if(c.date<0||(!paired&&!ledger))throw new Error('לא זוהו העמודות הנדרשות. נדרשים תאריך ועמודות קוד חשבון/חובה/זכות, או חשבון חובה/חשבון זכות/סכום.');
    const get=(r,i)=>i>=0?String(r[i]??'').trim():'';
    const groups=new Map(),errors=[],accountHints=new Map();
    let systemSkipped=0;
    const missingAccount=(code,name,type,rowNo)=>{
        const existing=ajAccount(code);
        if(existing)return;
        const old=accountHints.get(code)||{code,name:'',type:''};
        if(name&&!old.name)old.name=name;
        if(type&&!old.type)old.type=type;
        accountHints.set(code,old);
    };
    for(let ri=1;ri<rows.length;ri++){
        const r=rows[ri]; if(!r.some(v=>String(v||'').trim()))continue;
        const lineNo=ri+1;
        const source=ajHeaderKey(get(r,c.source));
        // A CSV exported from this screen also contains live system-generated rows.
        // These are rebuilt from source documents and must not be imported as manual copies.
        if(source==='מערכת'||source==='system'){systemSkipped++;continue;}
        const date=ajImportDate(get(r,c.date)), ref=get(r,c.ref), desc=get(r,c.desc)||'ייבוא תנועות יומן';
        const no=get(r,c.no);
        if(!date){errors.push(`שורה ${lineNo}: תאריך חסר או לא תקין (${get(r,c.date)||'ריק'})`);continue;}
        const key=[no||'ללא-מספר',date,ref,desc].join('|');
        if(!groups.has(key))groups.set(key,{date,ref,description:desc,sourceNo:no,lines:[],lineNos:[],accountTypes:{}});
        const g=groups.get(key); g.lineNos.push(lineNo);
        if(paired){
            const amount=ajImportAmount(get(r,c.amount));
            const drName=get(r,c.dran), crName=get(r,c.cran);
            const dr=ajImportAccountCode(get(r,c.drac),drName), cr=ajImportAccountCode(get(r,c.crac),crName);
            if(!Number.isFinite(amount)||amount<=0){errors.push(`שורה ${lineNo}: סכום חסר או לא חיובי`);continue;}
            if(!dr||!cr){errors.push(`שורה ${lineNo}: קוד חשבון חובה או זכות חסר/אינו מספרי`);continue;}
            if(dr===cr){errors.push(`שורה ${lineNo}: חשבון החובה והזכות זהים (${dr})`);continue;}
            g.lines.push({id:uid(),accountCode:dr,accountName:drName||ajAccountName(dr),memo:get(r,c.memo)||desc,debit:round2(amount),credit:0});
            g.lines.push({id:uid(),accountCode:cr,accountName:crName||ajAccountName(cr),memo:get(r,c.memo)||desc,debit:0,credit:round2(amount)});
            missingAccount(dr,drName,ajImportAccountType(get(r,c.drtype))||ajImportAccountType(get(r,c.type)),lineNo);
            missingAccount(cr,crName,ajImportAccountType(get(r,c.crtype))||ajImportAccountType(get(r,c.type)),lineNo);
        }else{
            const code=ajImportAccountCode(get(r,c.ac),get(r,c.an));
            const debit=ajImportAmount(get(r,c.dr)), credit=ajImportAmount(get(r,c.cr));
            if(!code){errors.push(`שורה ${lineNo}: קוד חשבון חסר או אינו מספרי`);continue;}
            if(!Number.isFinite(debit)||!Number.isFinite(credit)||debit<0||credit<0){errors.push(`שורה ${lineNo}: סכום חובה/זכות אינו תקין`);continue;}
            if((debit>0&&credit>0)||(debit===0&&credit===0)){errors.push(`שורה ${lineNo}: יש להזין סכום בצד אחד בלבד — חובה או זכות`);continue;}
            const name=get(r,c.an)||ajAccountName(code), type=ajImportAccountType(get(r,c.type));
            g.lines.push({id:uid(),accountCode:code,accountName:name,memo:get(r,c.memo)||desc,debit:round2(debit),credit:round2(credit)});
            missingAccount(code,name,type,lineNo);
        }
    }
    if(!groups.size&&!errors.length&&!systemSkipped)errors.push('לא נמצאו שורות תנועת יומן בקובץ.');
    const entries=Array.from(groups.values());
    entries.forEach((e,i)=>{
        const totals=ajTotals(e);
        if(e.lines.length<2)errors.push(`פקודה ${e.sourceNo||i+1} (${e.date}): נדרשות לפחות שתי שורות חשבון`);
        if(e.lines.some(l=>l.debit<0||l.credit<0||(l.debit>0&&l.credit>0)))errors.push(`פקודה ${e.sourceNo||i+1} (${e.date}): שורה עם סכום שלילי או חובה וזכות יחד`);
        if(totals.debit<=0||Math.abs(totals.diff)>=0.01)errors.push(`פקודה ${e.sourceNo||i+1} (${e.date}): אינה מאוזנת — חובה ${totals.debit.toFixed(2)}, זכות ${totals.credit.toFixed(2)}`);
    });
    const existingAccounts=new Set(ajAccounts(true).map(a=>String(a.code)));
    const missing=Array.from(accountHints.values()).filter(a=>!existingAccounts.has(String(a.code))).sort((a,b)=>a.code.localeCompare(b.code,'en'));
    const signatures=new Set((appState.accountingEntries||[]).map(ajImportSignature));
    let duplicateCount=0;
    entries.forEach(e=>{e.id=uid();e.no=0;e.status='draft';e.source='import';e.createdAt=new Date().toISOString();e.updatedAt=e.createdAt;const sig=ajImportSignature(e);if(signatures.has(sig)){e.duplicate=true;duplicateCount++;}else signatures.add(sig);});
    const years=entries.filter(e=>!e.duplicate).map(e=>Number(e.date.slice(0,4))).sort((a,b)=>b-a);
    return {entries,errors,missing,duplicateCount,filename,years,paired,systemSkipped,rowsRead:rows.length-1};
}
function ajImportTemplate(){
    const rows=[
        ['מספר פקודה','תאריך','אסמכתה','תיאור פקודה','קוד חשבון','שם חשבון','פרטי שורה','חובה','זכות','סיווג חשבון'],
        ['דוגמה-001','2026-01-05','אסמכתה-001','דוגמה: קבלת תשלום','1100','בנק','קבלת תשלום','1000.00','0.00','נכס'],
        ['דוגמה-001','2026-01-05','אסמכתה-001','דוגמה: קבלת תשלום','4000','הכנסות משירותים ומכירות','קבלת תשלום','0.00','1000.00','הכנסה']
    ];
    const csv=rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
    downloadBlob('\uFEFF'+csv,'text/csv;charset=utf-8;','תבנית_ייבוא_תנועות_יומן.csv');
}
function ajImportOpenReview(result){
    const errors=result.errors||[], missing=result.missing||[];
    const valid=result.entries.filter(e=>!e.duplicate).length;
    const sample=result.entries.filter(e=>!e.duplicate).slice(0,4).map(e=>{
        const t=ajTotals(e);return `<tr><td>${esc(e.sourceNo||'חדש')}</td><td>${esc(ajDate(e.date))}</td><td>${esc(e.ref||'—')}</td><td>${esc(e.description)}</td><td class="money">${ajMoney(t.debit)}</td><td class="money">${ajMoney(t.credit)}</td></tr>`;
    }).join('');
    const typeOpts=(selected)=>`<option value="">בחר סיווג</option><option value="asset" ${selected==='asset'?'selected':''}>נכס</option><option value="liability" ${selected==='liability'?'selected':''}>התחייבות</option><option value="equity" ${selected==='equity'?'selected':''}>הון</option><option value="income" ${selected==='income'?'selected':''}>הכנסה</option><option value="expense" ${selected==='expense'?'selected':''}>הוצאה</option>`;
    const missingHtml=missing.length?`<h3 style="margin-top:1rem">חשבונות שאינם קיימים בתרשים החשבונות</h3><p class="hint">בחר סיווג לכל חשבון חדש. אין סיווג אוטומטי כדי לא לפגוע במאזן הבוחן.</p><div class="table-container"><table class="aj-table"><thead><tr><th>קוד</th><th>שם חשבון</th><th>סיווג בדוח</th><th>סיווג בפינקסלי</th></tr></thead><tbody>${missing.map(a=>`<tr><td>${esc(a.code)}</td><td>${esc(a.name||'חשבון '+a.code)}</td><td>${esc(a.type||'לא צוין')}</td><td><select required data-aj-import-type="${esc(a.code)}">${typeOpts(a.type)}</select></td></tr>`).join('')}</tbody></table></div>`:'';
    const errorHtml=errors.length?`<div class="banner" style="display:block;background:#fef2f2;border-color:#dc2626;color:#991b1b;margin-top:1rem"><strong>נמצאו ${errors.length} שגיאות. לא ניתן לייבא עד לתיקונן:</strong><ul style="margin:.5rem 1.2rem 0">${errors.slice(0,12).map(x=>`<li>${esc(x)}</li>`).join('')}${errors.length>12?`<li>ועוד ${errors.length-12} שגיאות…</li>`:''}</ul></div>`:'';
    openModal(`<div class="aj-modal-head"><div><h2>בדיקת קובץ ייבוא תנועות יומן</h2><p>${esc(result.filename)} · פורמט ${result.paired?'חשבון חובה/זכות וסכום':'שורה לכל חשבון עם עמודות חובה/זכות'}</p></div></div>
      <div class="aj-kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin:.5rem 0 1rem"><div class="aj-kpi"><span>שורות שנקראו</span><strong>${result.rowsRead}</strong></div><div class="aj-kpi"><span>פקודות בקובץ</span><strong>${result.entries.length}</strong></div><div class="aj-kpi"><span>פקודות חדשות</span><strong>${valid}</strong></div><div class="aj-kpi"><span>כפולות שדולגו</span><strong>${result.duplicateCount}</strong></div></div>
      <p class="hint">תאריך, חשבונות וחובה/זכות נבדקו. כברירת מחדל, הפקודות המיובאות יישמרו כטיוטות לצורך בדיקה ואישור. ${result.systemSkipped?`דולגו ${result.systemSkipped} שורות מקור-מערכת מתוך קובץ שיוצא מפינקסלי, כדי למנוע רישום כפול.`:''}</p>
      ${missingHtml}${errorHtml}
      <h3 style="margin-top:1rem">תצוגה מקדימה</h3><div class="table-container"><table class="aj-table"><thead><tr><th>מס׳ מקור</th><th>תאריך</th><th>אסמכתה</th><th>תיאור</th><th>חובה</th><th>זכות</th></tr></thead><tbody>${sample||'<tr><td colspan="6">אין פקודות חדשות להצגה</td></tr>'}</tbody></table></div>
      <label class="aj-check" style="display:flex;gap:.5rem;align-items:center;margin:1rem 0"><input id="aj-import-post" type="checkbox"> לרשום את הפקודות המאוזנות מיד (במקום לשמור כטיוטות)</label>
      <div class="btn-row"><button type="button" class="btn btn-secondary" id="aj-import-template"><i class="fa-solid fa-file-csv"></i> הורדת תבנית CSV</button><button type="button" class="btn btn-secondary" id="aj-import-cancel">ביטול</button><button type="button" class="btn btn-primary" id="aj-import-confirm" ${errors.length||valid===0?'disabled':''}><i class="fa-solid fa-file-import"></i> ייבוא ${valid} פקודות</button></div>`);
    $('aj-import-template').addEventListener('click',ajImportTemplate);
    $('aj-import-cancel').addEventListener('click',closeModal);
    $('aj-import-confirm').addEventListener('click',()=>ajImportConfirm(result));
}
function ajImportConfirm(result){
    if((result.errors||[]).length){toast('לא ניתן לייבא: יש לתקן את השגיאות בקובץ',true);return;}
    const addAccounts=[];
    for(const a of result.missing||[]){
        const sel=document.querySelector(`[data-aj-import-type="${CSS.escape(String(a.code))}"]`);
        const type=sel?sel.value:(a.type||'');
        if(!type){toast(`בחר סיווג לחשבון ${a.code} — ${a.name||''}`,true);return;}
        if(!/^\d{1,12}$/.test(String(a.code))){toast(`קוד החשבון ${a.code} אינו מספרי תקין`,true);return;}
        addAccounts.push({code:String(a.code),name:String(a.name||('חשבון '+a.code)),type,active:true,builtin:false});
    }
    const entries=result.entries.filter(e=>!e.duplicate);
    if(!entries.length){toast('כל הפקודות בקובץ כבר קיימות במערכת',true);return;}
    const oldEntries=JSON.parse(JSON.stringify(appState.accountingEntries||[]));
    const oldAccounts=JSON.parse(JSON.stringify(appState.accountingAccounts||[]));
    const oldNext=appState.nextJournalNo;
    const now=new Date().toISOString(),post=$('aj-import-post').checked;
    addAccounts.forEach(a=>appState.accountingAccounts.push(a));
    const imported=[];
    entries.forEach(e=>{
        const no=Math.max(1,Math.round(num(appState.nextJournalNo,1)));appState.nextJournalNo=no+1;
        const lines=e.lines.map(l=>({...l,id:uid(),accountCode:String(l.accountCode),accountName:(ajAccount(l.accountCode)||{}).name||l.accountName||`חשבון ${l.accountCode}`,memo:String(l.memo||e.description||'').slice(0,300),debit:round2(num(l.debit)),credit:round2(num(l.credit))}));
        const saved={id:uid(),no,date:e.date,ref:String(e.ref||'').slice(0,120),description:String(e.description||'ייבוא תנועת יומן').slice(0,300),lines,status:post?'posted':'draft',source:'import',sourceEntryNo:String(e.sourceNo||''),createdAt:now,updatedAt:now};
        appState.accountingEntries.push(saved); imported.push(saved);
    });
    const dates=imported.map(e=>Number(e.date.slice(0,4))).sort((a,b)=>b-a);
    if(dates.length&&$('aj-year'))$('aj-year').value=String(dates[0]);
    jrAdd('ייבוא','פקודות יומן',`${imported.length} פקודות`,`${result.filename}; ${post?'נרשמו':'נשמרו כטיוטות'}; דולגו ${result.duplicateCount} כפולות`);
    if(!saveState()){
        appState.accountingEntries=oldEntries;appState.accountingAccounts=oldAccounts;appState.nextJournalNo=oldNext;
        toast('הייבוא בוטל כי השמירה נכשלה. בדוק מקום באחסון ונסה שוב.',true);return;
    }
    closeModal();showScreen('journal-screen');ajRenderAll();toast(`יובאו ${imported.length} פקודות${post?' ונרשמו':' כטיוטות'}; דולגו ${result.duplicateCount} כפולות.`);
}
async function ajImportFile(file){
    try{
        const text=await file.text();
        const result=ajBuildImport(text,file.name||'קובץ ייבוא');
        ajImportOpenReview(result);
    }catch(err){toast('לא ניתן לייבא את הקובץ: '+(err&&err.message?err.message:String(err)),true);}
}

function ajExportTrialCSV() {
    const head=['קוד חשבון','שם חשבון','סך חובה','סך זכות','יתרה לחובה','יתרה לזכות'];
    const body=ajTrialRows().map(r=>[r.code,r.name,r.debit,r.credit,r.debitBalance,r.creditBalance].map(csvCell).join(','));
    downloadBlob('﻿'+[head.map(csvCell).join(','),...body].join('\r\n'),'text/csv;charset=utf-8;',`מאזן_בוחן_${ajCurrentYear()}.csv`);
}
function ajExportLedgerCSV() {
    const code=$('aj-ledger-account').value;const head=['תאריך','מספר פקודה','אסמכתה','תיאור','חובה','זכות','יתרה'];
    const body=ajLedgerRows().map(r=>[r.entry.date,r.entry.no,r.entry.ref,r.entry.description,r.line.debit,r.line.credit,r.running].map(csvCell).join(','));
    downloadBlob('﻿'+[head.map(csvCell).join(','),...body].join('\r\n'),'text/csv;charset=utf-8;',`כרטסת_${code}_${ajCurrentYear()}.csv`);
}

/* =========================================================
   AUTO BACKUP TO A FOLDER (File System Access API)
   ========================================================= */
const AB = { handle: null, perm: 'none', timer: null, running: false, again: false, lastOk: null, lastErr: '' };
const AB_SUPPORTED = typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined';

function abDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open('invoice_click_backup', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}
async function abStore(handle) {
    const db = await abDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        if (handle) tx.objectStore('kv').put(handle, 'dir'); else tx.objectStore('kv').delete('dir');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}
async function abLoad() {
    const db = await abDb();
    return new Promise((resolve, reject) => {
        const req = db.transaction('kv').objectStore('kv').get('dir');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
    });
}
async function abCheckPerm(request) {
    if (!AB.handle) { AB.perm = 'none'; return false; }
    const opts = { mode: 'readwrite' };
    let p = await AB.handle.queryPermission(opts);
    if (p !== 'granted' && request) p = await AB.handle.requestPermission(opts);
    AB.perm = p;
    return p === 'granted';
}
function abBusinessFolderName(){
    const profile=activeProfile()||{};
    const business=String(appState.settings.businessName||profile.name||'עסק ללא שם').trim();
    const clean=business.normalize('NFKC').replace(/[\\/:*?"<>|]+/g,'-').replace(/[. ]+$/g,'').replace(/\s+/g,' ').slice(0,72)||'עסק ללא שם';
    const bid=String(appState.settings.businessId||'').replace(/\D/g,'');
    const suffix=bid ? bid : (profile.id==='main'?'פרופיל-ראשי':String(profile.id||'עסק'));
    return `${clean}_${suffix}`.slice(0,90);
}
async function abBusinessDir(create=true){
    if(!AB.handle)throw new Error('לא הוגדרה תיקיית גיבוי');
    return await AB.handle.getDirectoryHandle(abBusinessFolderName(),{create});
}
function scheduleAutoBackup() {
    if (!AB.handle) return;
    clearTimeout(AB.timer);
    AB.timer = setTimeout(() => { runAutoBackup(); }, 800);
}
async function runAutoBackup(manual) {
    if (dataLocked) return false;
    if (!AB.handle) return false;
    if (AB.running) { AB.again = true; return false; }
    AB.running = true;
    try {
        if (!(await abCheckPerm(!!manual))) { AB.lastErr = 'נדרש אישור גישה מחדש לתיקייה'; renderAutoBackupStatus(); return false; }
        const stamp = new Date().toISOString();
        const businessDir = await abBusinessDir(true);
        const snapshot = Object.assign({}, appState, { lastBackup: stamp, backupProfile: { id: PROFILES.active, name: activeProfile().name, folder: abBusinessFolderName() } });
        const json = JSON.stringify(snapshot, null, 2);
        for (const name of ['backup_latest.json', `backup_${todayStr()}.json`]) {
            const fh = await businessDir.getFileHandle(name, { create: true });
            const w = await fh.createWritable();
            await w.write(json);
            await w.close();
        }
        appState.lastBackup = stamp;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appState)); } catch (e) { /* ignore */ }
        AB.lastOk = stamp; AB.lastErr = '';
        updateBackupBanner();
        renderAutoBackupStatus();
        return true;
    } catch (err) {
        AB.lastErr = 'הכתיבה לתיקייה נכשלה: ' + (err && err.message ? err.message : err);
        renderAutoBackupStatus();
        return false;
    } finally {
        AB.running = false;
        if (AB.again) { AB.again = false; scheduleAutoBackup(); }
    }
}
function renderAutoBackupStatus() {
    const el = $('auto-backup-status');
    if (!el) return;
    const has = !!AB.handle;
    if ($('btn-backup-now')) $('btn-backup-now').disabled = !has;
    if ($('btn-unlink-folder')) $('btn-unlink-folder').disabled = !has;
    if (!AB_SUPPORTED) {
        el.style.color = 'var(--danger, #dc2626)';
        el.textContent = 'הדפדפן הזה לא תומך בבחירת תיקייה (נדרש Chrome / Edge, ופתיחת הקובץ מדפדפן רגיל). בינתיים השתמשו ב"ייצוא גיבוי JSON".';
        if ($('btn-pick-folder')) $('btn-pick-folder').disabled = true;
        return;
    }
    if (!has) { el.style.color = ''; el.textContent = 'לא הוגדרה תיקיית גיבוי.'; return; }
    const t = AB.lastOk ? ' · גיבוי אחרון: ' + new Date(AB.lastOk).toLocaleString('he-IL') : '';
    if (AB.lastErr) { el.style.color = 'var(--danger, #dc2626)'; el.textContent = `תיקיית בסיס: ${AB.handle.name} · תיקיית יעד: ${abBusinessFolderName()} · ${AB.lastErr} (לחצו "גבה עכשיו" כדי לאשר)`; return; }
    el.style.color = 'var(--success, #16a34a)';
    el.textContent = `✔ תיקיית בסיס: ${AB.handle.name} · תיקיית העסק: ${abBusinessFolderName()}${t}`;
}
async function pickBackupFolder() {
    if (!AB_SUPPORTED) { toast('הדפדפן לא תומך בבחירת תיקייה', true); return; }
    try {
        const h = await window.showDirectoryPicker({ mode: 'readwrite', id: 'invoice-click-backup', startIn: 'documents' });
        AB.handle = h; AB.lastErr = '';
        await abStore(h);
        await abCheckPerm(true);
        const businessDir = await abBusinessDir(true);
        const ok = await runAutoBackup(true);
        toast(ok ? `נוצרה תיקיית העסק "${businessDir.name}" והגיבוי הראשון נשמר` : `תיקיית העסק "${businessDir.name}" נוצרה, אך כתיבת הגיבוי נכשלה`, !ok);
    } catch (err) {
        if (err && err.name === 'AbortError') return;
        toast('לא ניתן לגשת לתיקייה: ' + (err && err.message ? err.message : err), true);
    }
    renderAutoBackupStatus();
}
async function unlinkBackupFolder() {
    AB.handle = null; AB.perm = 'none'; AB.lastErr = '';
    try { await abStore(null); } catch (e) { /* ignore */ }
    renderAutoBackupStatus();
    toast('התיקייה נותקה. הקבצים הקיימים בה לא נמחקו');
}
async function initAutoBackup() {
    renderAutoBackupStatus();
    if (!AB_SUPPORTED) return;
    try {
        AB.handle = await abLoad();
        if (AB.handle) {
            if (!(await abCheckPerm(false))) AB.lastErr = 'נדרש אישור גישה מחדש לתיקייה';
            else {
                try { await abBusinessDir(true); } catch (e) { AB.lastErr = 'לא ניתן ליצור את תיקיית העסק: ' + (e && e.message ? e.message : e); }
            }
        }
    } catch (e) { AB.handle = null; }
    renderAutoBackupStatus();
}

/* Normalizes data from older versions / imported files */
function migrate(raw) {
    raw = upgradeData(raw);
    const s = defaultState();
    if (!raw || typeof raw !== 'object') return s;

    if (raw.settings && typeof raw.settings === 'object') {
        Object.assign(s.settings, raw.settings);
    } else if (raw.businessInfo) {
        s.settings.businessName = raw.businessInfo.name || '';
        s.settings.businessId = raw.businessInfo.id || '';
    }
    const st = s.settings;
    st.vatRate = (typeof st.vatRate === 'number' && st.vatRate >= 0) ? st.vatRate : DEFAULT_VAT;
    st.businessType = ['exempt', 'company', 'amuta', 'small'].includes(st.businessType) ? st.businessType : 'authorized';
    st.amutaVatMode = ['malchar', 'authorized'].includes(st.amutaVatMode) ? st.amutaVatMode : 'malchar';
    st.smallVatStatus = ['exempt', 'authorized'].includes(st.smallVatStatus) ? st.smallVatStatus : 'exempt';
    st.vatFrequency = st.vatFrequency === 'monthly' ? 'monthly' : 'bimonthly';
    st.exemptCeiling = num(st.exemptCeiling, 122833);
    st.creditPoints = num(st.creditPoints, 2.25);
    st.paymentTerms = Math.max(0, Math.round(num(st.paymentTerms, 30)));
    st.docStart = Math.max(1, Math.round(num(st.docStart, 1)));
    st.docStamp = st.docStamp !== false;
    st.openingCash = round2(num(st.openingCash, 0));
    st.advanceRate = Math.min(100, Math.max(0, num(st.advanceRate, 0)));
    st.docColor = /^#[0-9a-f]{6}$/i.test(st.docColor || '') ? st.docColor : '#1e3a8a';
    st.logo = (typeof st.logo === 'string' && st.logo.startsWith('data:image/') && st.logo.length < 450000) ? st.logo : '';
    const ds = (st.docStarts && typeof st.docStarts === 'object') ? st.docStarts : {};
    st.docStarts = {};
    Object.keys(DOC_KINDS).forEach(k => { const v = Math.round(num(ds[k], 0)); if (v >= 1) st.docStarts[k] = v; });
    ['businessName', 'businessId', 'address', 'phone', 'email', 'bankDetails'].forEach(k => st[k] = String(st[k] || ''));
    s.lastBackup = raw.lastBackup || null;
    s.exportCfg = { acct: {} };
    if (raw.exportCfg && raw.exportCfg.acct && typeof raw.exportCfg.acct === 'object') Object.keys(EX_ACCT_DEFAULT).forEach(k => { const v = String(raw.exportCfg.acct[k] || '').replace(/[^\w-]/g, '').slice(0, 12); if (v) s.exportCfg.acct[k] = v; });
    s.taxConn = { noAlloc: raw.taxConn ? raw.taxConn.noAlloc !== false : true, noId: raw.taxConn ? raw.taxConn.noId !== false : true };
    s.tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).filter(t => t && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) && String(t.title || '').trim())
        .map(t => ({ id: String(t.id || uid()), title: String(t.title).trim().slice(0, 120), date: t.date, pri: ['h', 'm', 'l'].includes(t.pri) ? t.pri : 'm', notes: String(t.notes || '').slice(0, 200), done: !!t.done }));
    s.f1301 = {};
    if (raw.f1301 && typeof raw.f1301 === 'object') Object.keys(raw.f1301).forEach(k => {
        if (!/^\d{4}$/.test(k)) return; const v = raw.f1301[k] || {}, c = {};
        if (v.c && typeof v.c === 'object') Object.keys(v.c).forEach(code => { if (F13_KEYS.test(code)) c[code] = Math.max(0, round2(num(v.c[code], 0))); });
        const legacy = { f112: '112', f113: '113', f036: '036', f081: '081', f140: '140', f240: '240', spouseProfit: '170', withheld: '040' };
        Object.keys(legacy).forEach(lk => { if (v[lk] !== undefined && c[legacy[lk]] === undefined) c[legacy[lk]] = Math.max(0, round2(num(v[lk], 0))); });
        const t = {};
        if (v.t && typeof v.t === 'object') Object.keys(v.t).forEach(tk => { if (/^[A-Za-z0-9_]{1,12}$/.test(tk)) t[tk] = String(v.t[tk] ?? '').slice(0, 300); });
        s.f1301[k] = { c, t };
    });
    s.periodData = {};
    if (raw.periodData && typeof raw.periodData === 'object') Object.keys(raw.periodData).forEach(k => {
        const v = raw.periodData[k] || {};
        if (/^\d{4}-\d{1,2}$/.test(k)) s.periodData[k] = { wTax: Math.max(0, round2(num(v.wTax, 0))), wBase: Math.max(0, round2(num(v.wBase, 0))) };
    });
    s.journal = (Array.isArray(raw.journal) ? raw.journal : []).filter(j => j && j.ts).slice(-3000)
        .map(j => ({ id: String(j.id || uid()), ts: String(j.ts), action: String(j.action || ''), entity: String(j.entity || ''), ref: String(j.ref || ''), detail: String(j.detail || '') }));

    s.accountingAccounts = (Array.isArray(raw.accountingAccounts) ? raw.accountingAccounts : AJ_DEFAULT_ACCOUNTS)
        .filter(a => a && /^\d{1,12}$/.test(String(a.code || '')) && String(a.name || '').trim())
        .map(a => ({ code: String(a.code), name: String(a.name).trim().slice(0, 120), type: ['asset','liability','equity','income','expense'].includes(a.type) ? a.type : 'asset', builtin: !!a.builtin, active: a.active !== false }));
    const usedAccountCodes = new Set(s.accountingAccounts.map(a => a.code));
    AJ_DEFAULT_ACCOUNTS.forEach(a => { if (!usedAccountCodes.has(a.code)) s.accountingAccounts.push({ ...a }); });
    s.accountingEntries = (Array.isArray(raw.accountingEntries) ? raw.accountingEntries : []).filter(e => e && e.date && Array.isArray(e.lines))
        .map(e => ({
            id: String(e.id || uid()), no: Math.max(1, Math.round(num(e.no, 1))), date: String(e.date), ref: String(e.ref || '').slice(0, 100),
            description: String(e.description || '').slice(0, 300), status: e.status === 'posted' ? 'posted' : 'draft', source: 'manual',
            createdAt: String(e.createdAt || new Date().toISOString()), updatedAt: String(e.updatedAt || e.createdAt || new Date().toISOString()),
            reversesEntryId: String(e.reversesEntryId || ''), reversesEntryNo: Math.max(0, Math.round(num(e.reversesEntryNo, 0))),
            lines: e.lines.slice(0, 100).map(l => ({ id: String(l.id || uid()), accountCode: String(l.accountCode || ''), memo: String(l.memo || '').slice(0, 200), debit: Math.max(0, round2(num(l.debit, 0))), credit: Math.max(0, round2(num(l.credit, 0))) }))
        }));
    const maxAJNo = s.accountingEntries.reduce((m, e) => Math.max(m, e.no || 0), 0);
    s.nextJournalNo = Math.max(1, Math.round(num(raw.nextJournalNo, maxAJNo + 1)), maxAJNo + 1);

    s.transactions = (Array.isArray(raw.transactions) ? raw.transactions : [])
        .filter(t => t && typeof t === 'object' && Number(t.total) > 0)
        .map((t, i) => {
            const total = round2(t.total);
            const vat = round2(t.vat || 0);
            const rate = typeof t.vatRate === 'number' ? t.vatRate : (total - vat > 0 ? round2(vat / (total - vat) * 1000) / 1000 : 0);
            const date = String(t.date || todayStr());
            const payments = Array.isArray(t.payments)
                ? t.payments.filter(p => p && Number(p.amount) > 0).map(p => ({ date: String(p.date || date), amount: round2(p.amount), method: String(p.method || '') }))
                : [{ date, amount: total, method: '' }];
            return {
                id: String(t.id || (uid() + i)),
                type: ['הכנסה', 'הוצאה', 'זיכוי'].includes(t.type) ? t.type : 'הכנסה',
                date,
                doc: String(t.doc || ''),
                contact: String(t.contact || ''),
                total, vat, net: round2(total - vat), vatRate: rate,
                notes: String(t.notes || ''),
                category: String(t.category || ''),
                valueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(t.valueDate || '')) ? String(t.valueDate) : '',
                locked: t.locked === true,
                dueDate: String(t.dueDate || ''),
                allocation: String(t.allocation || ''),
                vatRec: clamp01(t.vatRec, 1),
                taxRec: clamp01(t.taxRec, 1),
                payments,
                docId: String(t.docId || '')
            };
        });

    s.contacts = (Array.isArray(raw.contacts) ? raw.contacts : [])
        .filter(c => c && c.name)
        .map(c => ({ name: String(c.name).trim(), taxId: String(c.taxId || c.id || ''), phone: String(c.phone || ''), address: String(c.address || '') }));
    s.transactions.forEach(t => {
        if (t.contact && !s.contacts.some(c => c.name === t.contact)) s.contacts.push({ name: t.contact, taxId: '', phone: '', address: '' });
    });

    s.products = (Array.isArray(raw.products) ? raw.products : []).filter(p => p && p.name).map(p => ({
        id: String(p.id || uid()), kind: p.kind === 'service' ? 'service' : 'product',
        sku: String(p.sku || ''), name: String(p.name), price: num(p.price), cost: num(p.cost),
        stock: num(p.stock), minStock: num(p.minStock),
        log: (Array.isArray(p.log) ? p.log : []).slice(-50).map(l => ({ date: String(l.date || ''), delta: num(l.delta), reason: String(l.reason || '') }))
    }));

    s.documents = (Array.isArray(raw.documents) ? raw.documents : []).filter(d => d && DOC_KINDS[d.kind]).map(d => ({
        id: String(d.id || uid()), kind: d.kind, number: Math.round(num(d.number)), date: String(d.date || todayStr()),
        contact: String(d.contact || ''),
        contactInfo: { taxId: String(d.contactInfo?.taxId || ''), address: String(d.contactInfo?.address || ''), phone: String(d.contactInfo?.phone || '') },
        items: (Array.isArray(d.items) ? d.items : []).map(i => ({ desc: String(i.desc || ''), qty: num(i.qty), price: num(i.price), productId: String(i.productId || '') })),
        vatRate: num(d.vatRate), net: round2(d.net), vat: round2(d.vat), total: round2(d.total),
        notes: String(d.notes || ''), allocation: String(d.allocation || ''), method: String(d.method || ''),
        terms: Math.round(num(d.terms)), dueDate: String(d.dueDate || ''), txId: String(d.txId || ''),
        refText: String(d.refText || ''), status: String(d.status || ''), printCount: Math.max(0, Math.round(num(d.printCount, 0)))
    }));

    s.authorityPayments = (Array.isArray(raw.authorityPayments) ? raw.authorityPayments : [])
        .filter(p => p && Number(p.amount) > 0)
        .map(p => ({ id: String(p.id || uid()), date: String(p.date || todayStr()), kind: String(p.kind || 'אחר'), amount: round2(p.amount), note: String(p.note || '') }));
    return s;
}

function loadData() {
    try {
        const data = localStorage.getItem(STORAGE_KEY);
        appState = data ? migrate(JSON.parse(data)) : defaultState();
        jrReset();
    } catch (err) {
        appState = defaultState();
        dataLocked = true;
        console.error(err);
        toast('לא ניתן היה לקרוא את הנתונים השמורים. השמירה נחסמה כדי לא לדרוס אותם.', true);
    }
}

/* =========================================================
   DOMAIN HELPERS
   ========================================================= */
function vatModeFor(st = appState.settings) {
    const type = st.businessType || 'authorized';
    if (type === 'exempt') return 'exempt';
    if (type === 'amuta') return st.amutaVatMode === 'authorized' ? 'dealer' : 'malchar';
    if (type === 'small') return st.smallVatStatus === 'authorized' ? 'dealer' : 'exempt';
    return 'dealer'; // company and עוסק מורשה use the VAT-registered path in this app
}
const isExempt = () => vatModeFor() !== 'dealer'; // VAT mode only; this is not an income-tax exemption
const hasVatReporting = () => vatModeFor() === 'dealer';
const isAmutaMalchar = (st = appState.settings) => st.businessType === 'amuta' && vatModeFor(st) === 'malchar';
function businessTypeLabel(st = appState.settings) {
    if (st.businessType === 'company') return 'חברה בע״מ';
    if (st.businessType === 'amuta') return vatModeFor(st) === 'malchar' ? 'עמותה / מלכ״ר' : 'עמותה עם סיווג עוסק מורשה';
    if (st.businessType === 'exempt') return 'עוסק פטור';
    if (st.businessType === 'small') return `בעל עסק זעיר (מע״מ: ${vatModeFor(st) === 'dealer' ? 'עוסק מורשה' : 'עוסק פטור'})`;
    return 'עוסק מורשה';
}
function businessIdLabel(st = appState.settings) {
    if (st.businessType === 'company') return 'ח.פ.:';
    if (st.businessType === 'amuta') return 'מס׳ עמותה / תאגיד:';
    return vatModeFor(st) === 'dealer' ? 'עוסק מורשה מס.:' : 'עוסק פטור מס.:';
}
function docKindTitle(kind, st = appState.settings) {
    // Do not imply that this receipt is a tax-credit donation certificate under section 46.
    if (kind === 'receipt' && isAmutaMalchar(st)) return 'קבלה (עמותה / מלכ״ר)';
    if (kind === 'deal' && isAmutaMalchar(st)) return 'דרישת תשלום / מסמך חיוב';
    return DOC_KINDS[kind] ? DOC_KINDS[kind].title : String(kind || '');
}
function businessTypeNotice(st = appState.settings) {
    if (st.businessType === 'company') return 'המסמכים והעסקאות פועלים במסלול מע״מ רגיל. מס חברות הוא אומדן בלבד; דוח חברה (טופס 1214) אינו מופק כאן.';
    if (st.businessType === 'amuta' && vatModeFor(st) === 'malchar') return 'העמותה מסווגת כאן כמלכ״ר: לא מחושב מע״מ רגיל. מופקת קבלה כללית בלבד; אישור תרומה המזכה במס לפי סעיף 46, דוחות מלכ״ר וניהול שכר אינם מופקים כאן. יש להתאים את התוכנה לסיווג ולחובות העמותה בפועל.';
    if (st.businessType === 'amuta') return 'העמותה מסווגת כאן כעוסק מורשה: חישובי מע״מ פעילים. דוחות וניהול חשבונות ייעודיים לעמותות עדיין דורשים טיפול נפרד.';
    if (st.businessType === 'exempt') return 'עוסק פטור: המערכת אינה מוסיפה מע״מ למסמכים ואינה מחשבת קיזוז תשומות. הפטור הוא ממע״מ בלבד, לא ממס הכנסה או מביטוח לאומי.';
    if (st.businessType === 'small') return `בעל עסק זעיר: סיווג המע״מ מוגדר בנפרד כ${vatModeFor(st) === 'dealer' ? 'עוסק מורשה' : 'עוסק פטור'}. חישוב הוצאה נורמטיבית של 30% הוא אומדן בלבד וכפוף לזכאות ולתנאי המסלול.`;
    return 'עוסק מורשה: חישובי מע״מ עסקאות ותשומות פעילים לפי השיעור והתקופה שהוגדרו.';
}
// Keep each historical transaction's saved tax split. Changing the business profile affects new entries,
// but must not silently rewrite the VAT split of transactions already recorded.
const netOf = t => Number.isFinite(Number(t && t.net)) ? round2(Number(t.net)) : round2(Number(t && t.total) || 0);
const vatOf = t => Number.isFinite(Number(t && t.vat)) ? round2(Number(t.vat)) : 0;
const signOf = t => t.type === 'זיכוי' ? -1 : 1;
const paidAmount = t => round2((t.payments || []).reduce((a, p) => a + p.amount, 0));
const balanceOf = t => Math.max(0, round2(t.total - paidAmount(t)));
const isOpen = t => t.type !== 'זיכוי' && balanceOf(t) > 0.004;

function inPeriod(dateStr, period) {
    if (period === 'all') return true;
    const t = parts(todayStr());
    const d = parts(dateStr);
    if (period === 'demo-year') return d.y === Number(activeProfile().demoYear || appState.settings.demoYear || t.y);
    if (period === 'year') return d.y === t.y;
    if (period === 'month') return d.y === t.y && d.m === t.m;
    if (period === 'bimonth') return d.y === t.y && Math.ceil(d.m / 2) === Math.ceil(t.m / 2);
    return true;
}

function summarize(list) {
    const r = { incomeNet: 0, incomeVat: 0, incomeTotal: 0, expenseNet: 0, expenseVat: 0, expenseTotal: 0, expenseCost: 0, expenseTaxable: 0 };
    list.forEach(t => {
        const net = netOf(t), vat = vatOf(t);
        if (t.type === 'הוצאה') {
            const cost = net + vat * (1 - t.vatRec);
            r.expenseNet += net;
            r.expenseVat += vat * t.vatRec;
            r.expenseTotal += t.total;
            r.expenseCost += cost;
            r.expenseTaxable += cost * t.taxRec;
        } else {
            const s = signOf(t);
            r.incomeNet += s * net; r.incomeVat += s * vat; r.incomeTotal += s * t.total;
        }
    });
    Object.keys(r).forEach(k => r[k] = round2(r[k]));
    return r;
}

function calcVat(total, rate) {
    const vat = round2(total * rate / (1 + rate));
    return { vat, net: round2(total - vat) };
}

function ensureContact(name, extra) {
    name = (name || '').trim();
    if (!name) return;
    if (!appState.contacts.some(c => c.name === name)) appState.contacts.push({ name, taxId: '', phone: '', address: '', ...(extra || {}) });
}

/* =========================================================
   DASHBOARD
   ========================================================= */
function updateDashboard() {
    const period = $('dash-period').value;
    const list = appState.transactions.filter(t => inPeriod(txDate(t), period));
    const s = summarize(list);

    $('dash-income').textContent = fmtMoney(s.incomeNet);
    $('dash-expense').textContent = fmtMoney(s.expenseCost);
    $('dash-vat').textContent = fmtMoney(s.incomeVat - s.expenseVat);
    $('dash-profit').textContent = fmtMoney(s.incomeNet - s.expenseCost);
    $('dash-count').textContent = list.length;
    $('vat-card').style.display = (!hasVatReporting() && !appState.transactions.some(t => vatOf(t) > 0)) ? 'none' : '';

    const today = todayStr();
    const openIn = appState.transactions.filter(t => t.type === 'הכנסה' && isOpen(t));
    $('dash-recv').textContent = fmtMoney(openIn.reduce((a, t) => a + balanceOf(t), 0));
    $('dash-over').textContent = fmtMoney(openIn.filter(t => (t.dueDate || t.date) < today).reduce((a, t) => a + balanceOf(t), 0));

    renderRecent();
    renderChart();
    renderAlerts();
}

function renderRecent() {
    const box = $('recent-list');
    const recent = [...appState.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 6);
    if (!recent.length) { box.innerHTML = '<div class="empty-state">אין תנועות עדיין</div>'; return; }
    box.innerHTML = recent.map(t => {
        const income = t.type === 'הכנסה';
        return `<div class="row-split">
            <div><div>${esc(t.contact)}</div><div class="hint">${formatDate(t.date)}${t.valueDate ? ` · תאריך ערך ${formatDate(t.valueDate)}` : ''} · ${esc(t.doc)}</div></div>
            <div class="${income ? 'text-income' : 'text-expense'}">${income ? '+' : '−'}${fmtMoney(t.total)}</div>
        </div>`;
    }).join('');
}

function renderChart() {
    const year = Number(activeProfile().demoYear || appState.settings.demoYear || parts(todayStr()).y);
    $('chart-year').textContent = year;
    if (typeof Chart === 'undefined') return;

    const inc = Array(12).fill(0), exp = Array(12).fill(0);
    appState.transactions.forEach(t => {
        const p = parts(txDate(t));
        if (p.y !== year) return;
        if (t.type === 'הוצאה') exp[p.m - 1] += netOf(t); else inc[p.m - 1] += signOf(t) * netOf(t);
    });

    const labels = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
    const css = getComputedStyle(document.documentElement);
    const txtColor = css.getPropertyValue('--text-muted').trim() || '#64748b';
    const gridColor = css.getPropertyValue('--border-color').trim() || '#e2e8f0';

    if (chartInstance) chartInstance.destroy();
    chartInstance = new Chart($('monthly-chart'), {
        type: 'bar',
        data: { labels, datasets: [
            { label: 'הכנסות', data: inc.map(round2), backgroundColor: '#10b981', borderRadius: 6 },
            { label: 'הוצאות', data: exp.map(round2), backgroundColor: '#ef4444', borderRadius: 6 }
        ] },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { labels: { color: txtColor, font: { family: 'Rubik' } } } },
            scales: {
                x: { ticks: { color: txtColor, font: { family: 'Rubik' } }, grid: { display: false } },
                y: { ticks: { color: txtColor, font: { family: 'Rubik' } }, grid: { color: gridColor }, beginAtZero: true }
            }
        }
    });
}

function buildAlerts() {
    const a = [];
    if (!appState.settings.businessName) a.push({ lvl: 'warn', text: 'פרטי העסק עדיין לא הוגדרו. כדאי להשלים שם, מספר עוסק ומספר ראשון בכל סדרת מסמכים במסך "הגדרות וגיבוי".' });
    const today = todayStr();
    const open = appState.transactions.filter(isOpen);
    const lateIn = open.filter(t => t.type === 'הכנסה' && (t.dueDate || t.date) < today);
    const lateEx = open.filter(t => t.type === 'הוצאה' && (t.dueDate || t.date) < today);
    if (lateIn.length) a.push({ lvl: 'bad', text: `${lateIn.length} חובות לקבל באיחור, בסך ${fmtMoney(lateIn.reduce((x, t) => x + balanceOf(t), 0))}` });
    if (lateEx.length) a.push({ lvl: 'bad', text: `${lateEx.length} חובות לספקים באיחור, בסך ${fmtMoney(lateEx.reduce((x, t) => x + balanceOf(t), 0))}` });

    if (vatModeFor() === 'exempt' && !isAmutaMalchar()) {
        const y = parts(today).y;
        const inc = summarize(appState.transactions.filter(t => parts(txDate(t)).y === y)).incomeTotal;
        const ceil = appState.settings.exemptCeiling;
        if (ceil > 0) {
            const ratio = inc / ceil;
            if (ratio >= 1) a.push({ lvl: 'bad', text: `המחזור השנתי (${fmtMoney(inc)}) חרג מתקרת עוסק פטור (${fmtMoney(ceil)}). יש לבדוק מעבר לעוסק מורשה.` });
            else if (ratio >= .8) a.push({ lvl: 'warn', text: `המחזור השנתי הגיע ל-${Math.round(ratio * 100)}% מתקרת עוסק פטור.` });
        }
    } else {
        const missingDocs = appState.documents.filter(needsAlloc);
        if (missingDocs.length) a.push({ lvl: 'warn', text: `${missingDocs.length} חשבוניות שהופקו מעל סף מספר ההקצאה ללא מספר. אפשר להוסיף מספר במסך "הפקת מסמכים".` });
        const missing = appState.transactions.filter(t => t.type === 'הוצאה' && t.vat > 0 && !t.allocation && txDate(t) >= '2024-01-01' && t.net > allocThreshold(txDate(t)));
        if (missing.length) a.push({ lvl: 'warn', text: `${missing.length} הוצאות מעל סף מספר ההקצאה ללא מספר. אם הספק עוסק מורשה, ייתכן שלא ניתן לנכות את המע״מ.` });
    }

    Object.keys(DOC_KINDS).forEach(k => {
        const nums = [...new Set(appState.documents.filter(d => d.kind === k).map(d => d.number))].sort((x, y) => x - y);
        if (nums.length < 2) return;
        const set = new Set(nums), missingN = [];
        for (let n = nums[0]; n <= nums[nums.length - 1] && missingN.length < 5; n++) if (!set.has(n)) missingN.push(n);
        if (missingN.length) a.push({ lvl: 'warn', text: `פער ברצף המספור של ${docKindTitle(k)}: חסרים ${missingN.join(', ')}. מספור המסמכים צריך להיות רצוף.` });
    });
    const lowStock = appState.products.filter(p => p.kind === 'product' && p.minStock > 0 && p.stock <= p.minStock);
    if (lowStock.length) a.push({ lvl: 'warn', text: `${lowStock.length} מוצרים במלאי נמוך: ${lowStock.slice(0, 3).map(p => p.name).join(', ')}` });

    if (!a.length) a.push({ lvl: 'ok', text: 'אין התראות פתוחות' });
    return a;
}

function renderAlerts() {
    const icons = { bad: 'fa-circle-exclamation', warn: 'fa-triangle-exclamation', ok: 'fa-circle-check' };
    $('alerts-list').innerHTML = buildAlerts().map(x =>
        `<div class="alert-item lvl-${x.lvl}"><i class="fa-solid ${icons[x.lvl]}"></i><div>${esc(x.text)}</div></div>`).join('');

    const today = todayStr();
    const lateIn = appState.transactions.filter(t => t.type === 'הכנסה' && isOpen(t) && (t.dueDate || t.date) < today).length;
    const low = appState.products.filter(p => p.kind === 'product' && p.minStock > 0 && p.stock <= p.minStock).length;
    const navLate = $('nav-late'), navStock = $('nav-stock');
    navLate.textContent = lateIn; navLate.style.display = lateIn ? 'inline-block' : 'none';
    navStock.textContent = low; navStock.style.display = low ? 'inline-block' : 'none';

    const dl = nextDeadlines(4);
    $('dash-deadlines').innerHTML = deadlinesHtml(dl);
    $('deadlines-list').innerHTML = deadlinesHtml(nextDeadlines(6));
}

function nextDeadlines(limit) {
    const out = [];
    const today = todayStr();
    const y = parts(today).y;
    const freq = appState.settings.vatFrequency;

    if (!isExempt()) {
        const step = freq === 'monthly' ? 1 : 2;
        for (let yy = y - 1; yy <= y + 1; yy++) {
            for (let m = step; m <= 12; m += step) {
                const start = m - step + 1;
                let dy = yy, dm = m + 1;
                if (dm > 12) { dm = 1; dy = yy + 1; }
                const due = `${dy}-${String(dm).padStart(2, '0')}-15`;
                if (due >= today) out.push({ date: due, text: `דיווח ותשלום מע״מ: ${MONTHS[start - 1]}${step > 1 ? '–' + MONTHS[m - 1] : ''} ${yy}`, note: 'עד ה-15 בחודש (בדיווח מקוון לרוב עד ה-19)' });
            }
        }
    }
    const bType = appState.settings.businessType;
    const tp = parts(today);
    let ay = tp.y, am = tp.m;
    if (`${ay}-${String(am).padStart(2, '0')}-15` < today) { am++; if (am > 12) { am = 1; ay++; } }
    if (bType !== 'amuta') {
        for (let i = 0; i < 3; i++) {
            let mm = am + i, yy = ay;
            if (mm > 12) { mm -= 12; yy++; }
            out.push({ date: `${yy}-${String(mm).padStart(2, '0')}-15`,
                text: bType === 'company' ? 'מקדמות מס חברות' : 'מקדמות מס הכנסה / ביטוח לאומי', note: 'רלוונטי אם נקבעו לך מקדמות' });
        }
        const md = bType === 'company' ? '05-31' : '04-30';
        const annual = `${y}-${md}` >= today ? `${y}-${md}` : `${y + 1}-${md}`;
        out.push({ date: annual, text: bType === 'company' ? `הגשת דוח שנתי לחברה (טופס 1214) לשנת ${parts(annual).y - 1}` : `הגשת דוח שנתי לשנת ${parts(annual).y - 1}`, note: 'המועד מוארך לעיתים, יש לוודא מול רשות המסים' });
    }

    out.sort((a, b) => a.date.localeCompare(b.date));
    return out.slice(0, limit);
}

function deadlinesHtml(list) {
    const today = todayStr();
    if (!list.length) return '<div class="empty-state">אין מועדים</div>';
    return list.map(d => {
        const left = daysBetween(today, d.date);
        const badge = left <= 7 ? 'b-late' : left <= 21 ? 'b-warn' : 'b-open';
        return `<div class="row-split">
            <div><div>${esc(d.text)}</div><div class="hint">${esc(d.note)}</div></div>
            <div style="text-align:left"><div>${formatDate(d.date)}</div><span class="badge ${badge}">${left === 0 ? 'היום' : `בעוד ${left} ימים`}</span></div>
        </div>`;
    }).join('');
}

/* =========================================================
   TRANSACTIONS
   ========================================================= */
function getFilteredTransactions() {
    const q = $('search-transactions').value.trim().toLowerCase();
    const type = $('filter-type').value;
    const status = $('filter-status').value;
    const from = $('filter-from').value;
    const to = $('filter-to').value;

    const list = appState.transactions.filter(t => {
        if (type && t.type !== type) return false;
        if (status === 'open' && !isOpen(t)) return false;
        if (status === 'paid' && (isOpen(t) || t.type === 'זיכוי')) return false;
        if (from && txDate(t) < from) return false;
        if (to && txDate(t) > to) return false;
        if (q && !(`${t.contact} ${t.doc} ${t.notes} ${t.category}`.toLowerCase().includes(q))) return false;
        return true;
    });

    const { key, dir } = sortState;
    const mul = dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
        const av = key === 'net' ? netOf(a) : key === 'vat' ? vatOf(a) : a[key];
        const bv = key === 'net' ? netOf(b) : key === 'vat' ? vatOf(b) : b[key];
        const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv), 'he');
        return cmp * mul || b.id.localeCompare(a.id);
    });
    return list;
}

function statusBadge(t) {
    if (t.type === 'זיכוי') return '<span class="badge">זיכוי</span>';
    if (!isOpen(t)) return '<span class="badge b-paid">שולם</span>';
    const late = (t.dueDate || t.date) < todayStr();
    return late ? '<span class="badge b-late">באיחור</span>' : '<span class="badge b-open">פתוח</span>';
}

// תאריך אפקטיבי לדוחות וחישובים: תאריך ערך (אם הוזן), אחרת תאריך התנועה
function txDate(t) { return (t && t.valueDate) || (t && t.date) || ''; }

function renderTransactions() {
    const tbody = $('transactions-body');
    const list = getFilteredTransactions();

    if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="10"><div class="empty-state">אין תנועות להצגה</div></td></tr>';
        $('transactions-foot').innerHTML = '';
        return;
    }

    tbody.innerHTML = list.map(t => {
        const sg = signOf(t);
        const cls = t.type === 'הכנסה' ? 'text-income' : 'text-expense';
        const sub = [t.category && t.type === 'הוצאה' ? t.category : '', t.notes].filter(Boolean).join(' · ');
        return `<tr class="drill-row" data-id="${esc(t.id)}" title="לחיצה כפולה לעריכת התנועה">
            <td>${formatDate(t.date)}</td>
            <td>${t.valueDate ? formatDate(t.valueDate) : '—'}</td>
            <td>${esc(t.doc)}${sub ? `<div class="hint">${esc(sub)}</div>` : ''}</td>
            <td>${esc(t.contact)}</td>
            <td class="${cls}">${t.type}</td>
            <td>${fmtMoney(sg * netOf(t))}</td>
            <td>${fmtMoney(sg * vatOf(t))}</td>
            <td><strong>${fmtMoney(sg * t.total)}</strong></td>
            <td>${statusBadge(t)}</td>
            <td style="white-space:nowrap">
                ${txLocked(t) ? `<button class="btn-icon" data-action="unlock" data-id="${esc(t.id)}" title="נעולה – לחיצה לפתיחת הנעילה"><i class="fa-solid fa-lock"></i></button>` : `<button class="btn-icon" data-action="edit" data-id="${esc(t.id)}" title="עריכה"><i class="fa-solid fa-pen"></i></button>
                <button class="btn-icon" data-action="lock" data-id="${esc(t.id)}" title="נעילת התנועה"><i class="fa-solid fa-lock-open"></i></button>
                <button class="btn-icon del" data-action="delete" data-id="${esc(t.id)}" title="מחיקה"><i class="fa-solid fa-trash"></i></button>`}
            </td>
        </tr>`;
    }).join('');

    const s = summarize(list);
    $('transactions-foot').innerHTML = `<tr>
        <td colspan="5">סה״כ בסינון הנוכחי (${list.length} תנועות)</td>
        <td colspan="5">הכנסות ${fmtMoney(s.incomeTotal)} · הוצאות ${fmtMoney(s.expenseTotal)}</td></tr>`;
}

function fillSelect(id, values, selected) {
    const sel = $(id);
    sel.innerHTML = values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
    if (selected !== undefined) sel.value = selected;
}

function setupVatSelect() {
    const def = appState.settings.vatRate;
    const rates = [...new Set([def, 0])];
    const html = rates.map(r => `<option value="${r}">${round2(r * 100)}%</option>`).join('');
    $('tx-vat-rate').innerHTML = html;
    $('doc-vat-rate').innerHTML = html;
    $('vat-rate-group').style.display = isExempt() ? 'none' : '';
}

function currentVatRate() {
    return isExempt() ? 0 : parseFloat($('tx-vat-rate').value) || 0;
}

function updateTxFormUI() {
    const type = $('tx-type').value;
    const unpaid = $('tx-status').value === 'unpaid';
    const isCredit = type === 'זיכוי';
    $('tx-category-group').style.display = type === 'הוצאה' ? '' : 'none';
    $('tx-adv').style.display = type === 'הוצאה' ? '' : 'none';
    $('tx-alloc-group').style.display = (type === 'הוצאה' && !isExempt()) ? '' : 'none';
    $('tx-status-group').style.display = isCredit ? 'none' : '';
    $('tx-method-group').style.display = (!isCredit && !unpaid) ? '' : 'none';
    $('tx-due-group').style.display = (!isCredit && unpaid) ? '' : 'none';
    updatePreview();
}

function updatePreview() {
    const total = parseFloat($('tx-amount').value);
    const box = $('tx-preview');
    if (!(total > 0) || isExempt()) { box.textContent = ''; return; }
    const { vat, net } = calcVat(total, currentVatRate());
    let msg = `נטו ${fmtMoney(net)} · מע״מ ${fmtMoney(vat)}`;
    if ($('tx-type').value === 'הוצאה' && vat > 0 && !$('tx-alloc').value.trim() && net > allocThreshold($('tx-date').value || todayStr())) {
        msg += ` · הסכום לפני מע״מ מעל ${allocThreshold($('tx-date').value || todayStr()).toLocaleString('he-IL')} ₪. אם הספק עוסק מורשה, נדרש מספר הקצאה לניכוי המע״מ.`;
    }
    box.textContent = msg;
}

function resetTxForm() {
    $('transaction-form').reset();
    $('tx-id').value = '';
    $('tx-date').value = todayStr();
    $('tx-value-date').value = '';
    $('tx-due').value = '';
    $('form-title').textContent = 'הוספת תנועה';
    $('tx-submit').innerHTML = '<i class="fa-solid fa-plus"></i> הוסף תנועה';
    $('tx-cancel').style.display = 'none';
    $('tx-preview').textContent = '';
    updateTxFormUI();
}

const txLocked = t => !!t.locked;
const LOCK_MSG = 'התנועה נעולה. יש לפתוח את הנעילה (סמל המנעול בשורה) כדי לערוך או למחוק.';

function setTxLock(id, locked) {
    const t = appState.transactions.find(x => x.id === id);
    if (!t) return;
    t.locked = !!locked;
    saveState();
    refreshAll();
    toast(locked ? 'התנועה ננעלה' : 'הנעילה הוסרה');
}

function startEdit(id) {
    const t = appState.transactions.find(x => x.id === id);
    if (!t) return;
    if (txLocked(t)) { toast(LOCK_MSG, true); return; }
    showScreen('transactions-screen');
    $('tx-id').value = t.id;
    $('tx-type').value = t.type;
    $('tx-date').value = t.date;
    $('tx-value-date').value = t.valueDate || '';
    $('tx-doc').value = t.doc;
    $('tx-contact').value = t.contact;
    $('tx-amount').value = t.total;
    $('tx-notes').value = t.notes || '';
    $('tx-category').value = CATEGORIES.includes(t.category) ? t.category : 'כללי';
    $('tx-alloc').value = t.allocation || '';
    $('tx-vat-rec').value = Math.round(t.vatRec * 100);
    $('tx-tax-rec').value = Math.round(t.taxRec * 100);
    $('tx-status').value = isOpen(t) ? 'unpaid' : 'paid';
    $('tx-due').value = t.dueDate || '';
    const lastPay = t.payments[t.payments.length - 1];
    $('tx-method').value = lastPay && PAY_METHODS.includes(lastPay.method) ? lastPay.method : PAY_METHODS[0];

    const sel = $('tx-vat-rate');
    if (![...sel.options].some(o => parseFloat(o.value) === t.vatRate)) sel.add(new Option(`${round2(t.vatRate * 100)}%`, t.vatRate));
    sel.value = String(t.vatRate);

    $('form-title').textContent = 'עריכת תנועה';
    $('tx-submit').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> עדכן תנועה';
    $('tx-cancel').style.display = '';
    updateTxFormUI();
    $('tx-doc').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function deleteTransaction(id) {
    const t = appState.transactions.find(x => x.id === id);
    if (!t) return;
    if (txLocked(t)) { toast(LOCK_MSG, true); return; }
    const msg = t.docId ? 'התנועה קשורה למסמך שהופק. מחיקתה לא תמחק את המסמך. להמשיך?' : 'למחוק את התנועה?';
    if (!confirm(msg)) return;
    appState.transactions = appState.transactions.filter(x => x.id !== id);
    saveState();
    refreshAll();
    toast('התנועה נמחקה');
}

function submitTransaction(e) {
    e.preventDefault();

    const total = round2(parseFloat($('tx-amount').value));
    if (!(total > 0)) { toast('הסכום חייב להיות גדול מאפס', true); return; }
    const date = $('tx-date').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('תאריך לא תקין', true); return; }
    const valueDate = $('tx-value-date').value;
    if (valueDate && !/^\d{4}-\d{2}-\d{2}$/.test(valueDate)) { toast('תאריך ערך לא תקין', true); return; }
    const doc = $('tx-doc').value.trim();
    const contact = $('tx-contact').value.trim();
    if (!doc || !contact) { toast('יש למלא אסמכתא ולקוח / ספק', true); return; }

    const editId = $('tx-id').value;
    const type = $('tx-type').value;
    const dup = appState.transactions.some(t => t.id !== editId && t.doc === doc && t.contact === contact && t.type === type);
    if (dup && !confirm('קיימת כבר תנועה עם אותה אסמכתא ואותו לקוח / ספק. להמשיך בכל זאת?')) return;

    const rate = currentVatRate();
    const { vat, net } = calcVat(total, rate);
    const existing = editId ? (appState.transactions.find(t => t.id === editId) || {}) : {};
    const status = $('tx-status').value;
    let payments;
    if (type === 'זיכוי') payments = [];
    else if (status === 'paid') payments = [{ date, amount: total, method: $('tx-method').value }];
    else payments = existing.payments || [];

    const isExp = type === 'הוצאה';
    const data = {
        type, date, valueDate, doc, contact, total, vat, net, vatRate: rate, notes: $('tx-notes').value.trim(),
        category: isExp ? $('tx-category').value : '',
        dueDate: (type !== 'זיכוי' && status === 'unpaid') ? ($('tx-due').value || addDays(date, appState.settings.paymentTerms)) : '',
        allocation: isExp ? $('tx-alloc').value.trim() : '',
        vatRec: isExp ? clamp01(parseFloat($('tx-vat-rec').value) / 100, 1) : 1,
        taxRec: isExp ? clamp01(parseFloat($('tx-tax-rec').value) / 100, 1) : 1,
        payments
    };

    if (editId) {
        const idx = appState.transactions.findIndex(t => t.id === editId);
        if (idx >= 0) appState.transactions[idx] = { ...appState.transactions[idx], ...data };
    } else {
        appState.transactions.push({ id: uid(), docId: '', ...data });
    }
    ensureContact(contact);
    if (!saveState()) return;

    resetTxForm();
    refreshAll();
    toast(editId ? 'התנועה עודכנה' : 'התנועה נוספה בהצלחה');
}

/* =========================================================
   CSV / DOWNLOAD
   ========================================================= */
function csvCell(v) {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function downloadBlob(content, mime, filename) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCSV() {
    const list = getFilteredTransactions();
    if (!list.length) { toast('אין נתונים לייצוא', true); return; }
    const head = ['תאריך', 'תאריך ערך', 'מסמך', 'לקוח / ספק', 'סוג', 'קטגוריה', 'נטו', 'מע"מ', 'סה"כ', 'שולם', 'יתרה', 'פירעון', 'מספר הקצאה', 'הערות'];
    const rows = list.map(t => {
        const sg = signOf(t);
        return [t.date, t.valueDate || '', t.doc, t.contact, t.type, t.category, sg * netOf(t), sg * vatOf(t), sg * t.total, paidAmount(t), balanceOf(t), t.dueDate, t.allocation, t.notes].map(csvCell).join(',');
    });
    downloadBlob('﻿' + [head.map(csvCell).join(','), ...rows].join('\r\n'), 'text/csv;charset=utf-8;', `transactions_${todayStr()}.csv`);
}

/* =========================================================
   DOCUMENTS
   ========================================================= */
function availableKinds() {
    return isExempt() ? ['deal', 'receipt', 'quote'] : ['invoice', 'invoice_receipt', 'receipt', 'credit', 'quote'];
}

function nextDocNumber(kind) {
    const nums = appState.documents.filter(d => d.kind === kind).map(d => d.number);
    return nums.length ? Math.max(...nums) + 1 : (appState.settings.docStarts[kind] || appState.settings.docStart);
}

function setupDocForm() {
    const kinds = availableKinds();
    const cur = $('doc-kind').value;
    $('doc-kind').innerHTML = kinds.map(k => `<option value="${k}">${docKindTitle(k)}</option>`).join('');
    if (kinds.includes(cur)) $('doc-kind').value = cur;

    const allKinds = Object.keys(DOC_KINDS);
    const fcur = $('doc-filter-kind').value;
    $('doc-filter-kind').innerHTML = '<option value="">כל סוגי המסמכים</option>' + allKinds.map(k => `<option value="${k}">${docKindTitle(k)}</option>`).join('');
    $('doc-filter-kind').value = fcur;

    $('doc-method').innerHTML = PAY_METHODS.map(m => `<option>${m}</option>`).join('');
    $('products-list').innerHTML = appState.products.map(p => `<option value="${esc(p.name)}">`).join('');
    updateDocFormUI();
}

function openIncomeTx() {
    return appState.transactions.filter(t => t.type === 'הכנסה' && isOpen(t))
        .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));
}

function updateDocFormUI() {
    const kind = $('doc-kind').value;
    if (!kind) return;

    $('doc-number').value = nextDocNumber(kind);
    $('doc-link-box').style.display = kind === 'receipt' ? '' : 'none';
    if (kind === 'receipt') {
        const prev = $('doc-link').value;
        const opts = openIncomeTx().map(t => `<option value="${esc(t.id)}">${esc(t.doc)} · ${esc(t.contact)} · יתרה ${fmtMoney(balanceOf(t))}</option>`);
        const noneOpt = isExempt() ? '<option value="">ללא חשבונית קיימת (הכנסה חדשה)</option>' : '';
        $('doc-link').innerHTML = noneOpt + opts.join('');
        if ([...$('doc-link').options].some(o => o.value === prev)) $('doc-link').value = prev;
    }
    const linked = kind === 'receipt' && $('doc-link').value;
    if (linked) {
        const t = appState.transactions.find(x => x.id === $('doc-link').value);
        if (t) {
            $('doc-contact').value = t.contact;
            if (!$('doc-pay').dataset.touched) $('doc-pay').value = balanceOf(t);
        }
    }
    $('doc-pay-box').style.display = linked ? '' : 'none';
    $('doc-items-box').style.display = linked ? 'none' : '';
    $('doc-contact').readOnly = !!linked;

    $('doc-vat-group').style.display = (!isExempt() && kind !== 'receipt') ? '' : 'none';
    $('doc-terms-group').style.display = (kind === 'invoice' || kind === 'deal') ? '' : 'none';
    $('doc-method-group').style.display = (kind === 'invoice_receipt' || kind === 'receipt') ? '' : 'none';
    $('doc-alloc-group').style.display = (kind === 'invoice' || kind === 'invoice_receipt') ? '' : 'none';
    $('doc-price-hint').textContent = isExempt() ? 'המחיר בשורה הוא הסכום הסופי (עוסק פטור אינו גובה מע״מ).' : 'המחיר בשורה הוא לפני מע״מ.';
    if (!$('doc-terms').value) $('doc-terms').value = appState.settings.paymentTerms;
    if (!$('doc-items').children.length) addItemRow();
    updateDocTotals();
}

function addItemRow(data) {
    const row = document.createElement('div');
    row.className = 'item-row';
    row.innerHTML = `<input class="it-desc" list="products-list" placeholder="תיאור / מוצר" maxlength="120">
        <input class="it-qty" type="number" min="0.01" step="0.01" value="1" aria-label="כמות">
        <input class="it-price" type="number" min="0" step="0.01" placeholder="מחיר" aria-label="מחיר">
        <button type="button" class="btn-icon del it-del" title="הסר שורה">×</button>`;
    if (data) {
        row.querySelector('.it-desc').value = data.desc || '';
        row.querySelector('.it-qty').value = data.qty || 1;
        row.querySelector('.it-price').value = data.price ?? '';
        if (data.productId) row.dataset.pid = data.productId;
    }
    $('doc-items').appendChild(row);
}

function readItems() {
    return [...$('doc-items').querySelectorAll('.item-row')].map(r => ({
        desc: r.querySelector('.it-desc').value.trim(),
        qty: parseFloat(r.querySelector('.it-qty').value) || 0,
        price: parseFloat(r.querySelector('.it-price').value) || 0,
        productId: r.dataset.pid || ''
    })).filter(i => i.desc || i.price);
}

function calcDocTotals(items, rate, withVat) {
    const net = round2(items.reduce((a, i) => a + round2(i.qty * i.price), 0));
    const vat = withVat ? round2(net * rate) : 0;
    return { net, vat, total: round2(net + vat) };
}

function docVatRate(kind) {
    return (!isExempt() && kind !== 'receipt') ? (parseFloat($('doc-vat-rate').value) || 0) : 0;
}

function updateDocTotals() {
    const kind = $('doc-kind').value;
    if (!kind) return;
    const linked = kind === 'receipt' && $('doc-link').value;
    const box = $('doc-totals');
    if (linked) {
        box.textContent = `סכום קבלה: ${fmtMoney(parseFloat($('doc-pay').value) || 0)}`;
        $('doc-alloc-hint').textContent = '';
        return;
    }
    const rate = docVatRate(kind);
    const t = calcDocTotals(readItems(), rate, rate > 0);
    box.textContent = rate > 0
        ? `לפני מע״מ ${fmtMoney(t.net)} · מע״מ ${fmtMoney(t.vat)} · סה״כ ${fmtMoney(t.total)}`
        : `סה״כ ${fmtMoney(t.total)}`;
    const hint = $('doc-alloc-hint');
    hint.textContent = '';
    if ((kind === 'invoice' || kind === 'invoice_receipt') && t.net > 0) {
        const thr = allocThreshold($('doc-date').value || todayStr());
        if (t.net > thr) hint.textContent = `הסכום לפני מע״מ מעל ${thr.toLocaleString('he-IL')} ₪. בחשבונית ללקוח עוסק מורשה נדרש מספר הקצאה. מבקשים אותו באתר רשות המסים ומזינים כאן.`;
    }
}

function applyStock(items, sign, reason) {
    items.forEach(i => {
        if (!i.productId) return;
        const p = appState.products.find(x => x.id === i.productId);
        if (!p || p.kind !== 'product') return;
        const delta = sign * i.qty;
        p.stock = round2(p.stock + delta);
        p.log.push({ date: todayStr(), delta, reason });
        if (p.log.length > 50) p.log.shift();
    });
}

function createReceiptDoc(tx, amount, date, method) {
    const doc = {
        id: uid(), kind: 'receipt', number: nextDocNumber('receipt'), date, contact: tx.contact,
        contactInfo: contactInfo(tx.contact), items: [], vatRate: 0, net: amount, vat: 0, total: amount,
        notes: '', allocation: '', method, terms: 0, dueDate: '', txId: tx.id, refText: tx.doc, status: ''
    };
    appState.documents.push(doc);
    return doc;
}

function contactInfo(name) {
    const c = appState.contacts.find(x => x.name === name);
    return { taxId: c?.taxId || '', address: c?.address || '', phone: c?.phone || '' };
}

function issueDocument(p) {
    const k = DOC_KINDS[p.kind];
    if (!k) return { ok: false, error: 'סוג מסמך לא תקין' };
    if (!p.contact) return { ok: false, error: 'יש להזין שם לקוח' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return { ok: false, error: 'תאריך לא תקין' };

    /* receipt against an existing invoice */
    if (p.kind === 'receipt' && p.linkId) {
        const tx = appState.transactions.find(t => t.id === p.linkId);
        if (!tx || !isOpen(tx)) return { ok: false, error: 'החשבונית אינה פתוחה לתשלום' };
        const amount = round2(p.payAmount);
        if (!(amount > 0)) return { ok: false, error: 'יש להזין סכום קבלה' };
        if (amount > balanceOf(tx) + 0.005) return { ok: false, error: 'הסכום גדול מיתרת החוב' };
        tx.payments.push({ date: p.date, amount, method: p.method });
        const doc = createReceiptDoc(tx, amount, p.date, p.method);
        doc.notes = p.notes; doc.refText = p.ref || tx.doc;
        return { ok: true, doc };
    }

    const items = (p.items || []).filter(i => i.desc && i.qty > 0 && i.price >= 0);
    if (!items.length) return { ok: false, error: 'יש להוסיף לפחות שורה אחת עם תיאור, כמות ומחיר' };
    const rate = (!isExempt() && k.vat) ? p.vatRate : 0;
    const t = calcDocTotals(items, rate, rate > 0);
    if (!(t.total > 0)) return { ok: false, error: 'סכום המסמך חייב להיות גדול מאפס' };

    const number = nextDocNumber(p.kind);
    const doc = {
        id: uid(), kind: p.kind, number, date: p.date, contact: p.contact, contactInfo: contactInfo(p.contact),
        items, vatRate: rate, net: t.net, vat: t.vat, total: t.total, notes: p.notes, allocation: p.allocation || '',
        method: p.method, terms: p.terms, dueDate: '', txId: '', refText: p.ref || '', status: p.kind === 'quote' ? 'open' : ''
    };

    if (!k.noTx) {
        const label = `${docKindTitle(p.kind)} ${number}`;
        const paidNow = !!k.paid || p.kind === 'receipt';
        const tx = {
            id: uid(), type: k.tx || 'הכנסה', date: p.date, doc: label, contact: p.contact,
            total: t.total, vat: t.vat, net: t.net, vatRate: rate, notes: '', category: '', allocation: '',
            vatRec: 1, taxRec: 1, docId: doc.id,
            dueDate: (!paidNow && k.tx === 'הכנסה') ? addDays(p.date, p.terms || 0) : '',
            payments: (k.tx === 'זיכוי') ? [] : (paidNow ? [{ date: p.date, amount: t.total, method: p.method }] : [])
        };
        doc.txId = tx.id;
        doc.dueDate = tx.dueDate;
        appState.transactions.push(tx);
        applyStock(items, k.tx === 'זיכוי' ? 1 : -1, label);
    }
    appState.documents.push(doc);
    return { ok: true, doc };
}

function submitDoc(e) {
    e.preventDefault();
    const kind = $('doc-kind').value;
    const date = $('doc-date').value;
    const contact = $('doc-contact').value.trim();
    const linkId = kind === 'receipt' ? $('doc-link').value : '';
    const params = {
        kind, date, contact, linkId,
        payAmount: parseFloat($('doc-pay').value),
        items: readItems(),
        vatRate: docVatRate(kind),
        notes: $('doc-notes').value.trim(),
        ref: $('doc-ref').value.trim(),
        method: $('doc-method').value,
        terms: Math.max(0, parseInt($('doc-terms').value) || 0),
        allocation: $('doc-alloc').value.trim()
    };

    if ((kind === 'invoice' || kind === 'invoice_receipt') && !isExempt()) {
        const t0 = calcDocTotals(params.items.filter(i => i.qty > 0), params.vatRate, params.vatRate > 0);
        if (t0.net > allocThreshold(date) && !appState.taxConn.noId && !contactInfo(contact).taxId) { toast('הסכום מעל הסף: נדרש מספר ת.ז / ח.פ ללקוח (ניתן לשנות בהגדרות החיבור לרשות המסים)', true); return; }
        if (t0.net > allocThreshold(date) && !appState.taxConn.noAlloc && !params.allocation) { toast('הסכום מעל הסף: נדרש מספר הקצאה (ניתן לשנות בהגדרות החיבור לרשות המסים)', true); return; }
    }
    if ((kind === 'invoice' || kind === 'invoice_receipt') && !params.allocation) {
        const t = calcDocTotals(params.items.filter(i => i.qty > 0), params.vatRate, params.vatRate > 0);
        if (t.net > allocThreshold(date) && !confirm('הסכום לפני מע״מ מעל סף מספר ההקצאה, ולא הוזן מספר. אם הלקוח עוסק מורשה הוא לא יוכל לנכות את המע״מ. להמשיך בלי מספר?')) return;
    }

    const res = issueDocument(params);
    if (!res.ok) { toast(res.error, true); return; }
    if (pendingQuoteId) {
        const q = appState.documents.find(d => d.id === pendingQuoteId);
        if (q) q.status = 'converted';
        pendingQuoteId = '';
    }
    ensureContact(contact, { taxId: '', address: '', phone: '' });
    if (!saveState()) return;
    resetDocForm();
    refreshAll();
    toast(`${docKindTitle(kind)} ${res.doc.number} הופק`);
    viewDoc(res.doc.id);
}

function resetDocForm() {
    const kind = $('doc-kind').value;
    $('doc-form').reset();
    if (kind && availableKinds().includes(kind)) $('doc-kind').value = kind;
    $('doc-items').innerHTML = '';
    $('doc-date').value = todayStr();
    $('doc-terms').value = appState.settings.paymentTerms;
    $('doc-pay').value = ''; delete $('doc-pay').dataset.touched;
    $('doc-contact').readOnly = false;
    pendingQuoteId = '';
    $('doc-form-title').textContent = 'מסמך חדש';
    updateDocFormUI();
}

function renderDocuments() {
    const q = $('doc-search').value.trim().toLowerCase();
    const kind = $('doc-filter-kind').value;
    const list = appState.documents
        .filter(d => (!kind || d.kind === kind) && (!q || `${d.contact} ${d.number}`.toLowerCase().includes(q)))
        .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
    const tbody = $('docs-body');
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">עדיין לא הופקו מסמכים</div></td></tr>'; return; }
    tbody.innerHTML = list.map(d => {
        const acts = [`<button class="btn-icon" data-action="view-doc" data-id="${esc(d.id)}" title="צפייה והדפסה"><i class="fa-solid fa-eye"></i></button>`];
        if (d.kind === 'quote' && d.status !== 'converted') acts.push(`<button class="btn-icon" data-action="convert-quote" data-id="${esc(d.id)}" title="המרה לחשבונית"><i class="fa-solid fa-right-left"></i></button>`);
        if (d.kind === 'invoice' || d.kind === 'invoice_receipt') acts.push(`<button class="btn-icon" data-action="credit-doc" data-id="${esc(d.id)}" title="הפקת זיכוי"><i class="fa-solid fa-rotate-left"></i></button>`);
        if (ALLOC_KINDS.includes(d.kind)) acts.push(`<button class="btn-icon" data-action="alloc-doc" data-id="${esc(d.id)}" title="מספר הקצאה"><i class="fa-solid fa-hashtag"></i></button>`);
        let tag = d.kind === 'quote' ? (d.status === 'converted' ? ' <span class="badge b-paid">הומרה</span>' : ' <span class="badge b-open">פתוחה</span>') : '';
        if (needsAlloc(d)) tag += ' <span class="badge b-warn">חסר מס׳ הקצאה</span>';
        else if (d.allocation) tag += ' <span class="badge b-paid">מס׳ הקצאה</span>';
        return `<tr><td>${d.number}</td><td>${docKindTitle(d.kind)}${tag}</td><td>${formatDate(d.date)}</td><td>${esc(d.contact)}</td><td>${fmtMoney(d.total)}</td><td style="white-space:nowrap">${acts.join('')}</td></tr>`;
    }).join('');
}

function docHtml(d, sOv) {
    const k = DOC_KINDS[d.kind];
    const s = sOv || appState.settings;
    const ci = d.contactInfo || {};
    const exempt = vatModeFor(s) !== 'dealer';
    const accent = /^#[0-9a-f]{6}$/i.test(s.docColor || '') ? s.docColor : '#1e3a8a';
    const stamp = s.docStamp !== false;
    const logo = s.logo ? `<img class="doc-logo" src="${esc(s.logo)}" alt="">` : '';
    const skuOf = i => { const p = i.productId && appState.products.find(x => x.id === i.productId); return p && p.sku ? p.sku : ''; };
    const rows = d.items.map((i, idx) => `<tr><td class="sku">${esc(skuOf(i) || idx + 1)}</td><td>${esc(i.desc)}</td><td class="num">${Number(i.qty).toFixed(2)}</td><td class="num">${fmtMoney(i.price)}</td><td class="num">${fmtMoney(round2(i.qty * i.price))}</td></tr>`).join('');
    const body = d.kind === 'receipt' && !d.items.length
        ? `<p style="margin:1rem 0">התקבל מאת ${esc(d.contact)} סך <strong>${fmtMoney(d.total)}</strong> עבור: ${esc(d.refText || '—')}</p>`
        : `<div class="doc-h">פריטים:</div><table><thead><tr><th style="width:11%">מק"ט</th><th>פירוט</th><th style="width:10%">כמות</th><th style="width:16%">מחיר</th><th style="width:16%">סכום</th></tr></thead><tbody>${rows}</tbody></table>`;
    const totals = d.vat > 0
        ? `<div class="doc-totals"><div><span>סה"כ חייב במע"מ:</span><span>${fmtMoney(d.net)}</span></div><div><span>מע"מ ${round2(d.vatRate * 100).toFixed(2)}%:</span><span>${fmtMoney(d.vat)}</span></div><div><span>סה"כ:</span><span>${fmtMoney(d.total)}</span></div></div>`
        : `<div class="doc-totals"><div><span>סה"כ:</span><span>${fmtMoney(d.total)}</span></div></div>`;
    const extra = [];
    if (d.method && (d.kind === 'invoice_receipt' || d.kind === 'receipt')) extra.push(`אמצעי תשלום: ${esc(d.method)}`);
    if (d.kind === 'quote') extra.push('הצעה זו אינה מהווה חשבונית.');
    const bank = (d.kind === 'invoice' || d.kind === 'deal' || d.kind === 'quote') && s.bankDetails ? `${esc(s.bankDetails)}` : '';
    const noteTxt = [extra.join('\n'), d.notes ? esc(d.notes) : '', bank].filter(Boolean).join('\n');
    return `<div class="doc-sheet" data-doc-id="${esc(d.id)}" style="--doc-accent:${accent}"><div class="doc-inner">
        <div class="doc-biz">
            ${logo}
            <div>
                <h2>${esc(s.businessName || 'שם העסק')}</h2>
                <div class="sub">${businessIdLabel(s)} ${esc(s.businessId)}</div>
                ${s.address ? `<div class="sub">${esc(s.address)}</div>` : ''}
                ${s.phone ? `<div class="sub">טל': ${esc(s.phone)}</div>` : ''}
                ${s.email ? `<div class="sub">${esc(s.email)}</div>` : ''}
            </div>
        </div>
        <hr class="doc-rule">
        <div class="doc-meta">
            <div class="doc-party">
                <div class="nm">לכבוד: ${esc(d.contact)}</div>
                ${ci.taxId ? `<div class="sub">ח.פ/ת.ז.: ${esc(ci.taxId)}</div>` : ''}
                ${ci.address ? `<div class="sub">כתובת: ${esc(ci.address)}</div>` : ''}
                ${ci.phone ? `<div class="sub">טלפון: ${esc(ci.phone)}</div>` : ''}
            </div>
            <div class="doc-orig">
                <div class="nm">${(d.printCount || 0) === 0 ? '[מקור]' : `העתק נאמן למקור${d.printCount > 1 ? ` (${d.printCount})` : ''}`}</div>
                <div class="nm">תאריך: ${formatDate(d.date)}</div>
                <div class="sub">מסמך ממוחשב${stamp ? ' · סמל עיצובי בלבד, ללא חתימה דיגיטלית' : ''}</div>
                ${stamp ? `<svg class="doc-stamp" viewBox="0 0 100 100" width="76" height="76"><circle cx="50" cy="50" r="46" fill="none" stroke="#777" stroke-width="3"/><circle cx="50" cy="50" r="38" fill="none" stroke="#777" stroke-width="1.5" stroke-dasharray="3 3"/><text x="50" y="46" text-anchor="middle" font-size="13" fill="#777" font-weight="700">פינקסלי</text><text x="50" y="62" text-anchor="middle" font-size="11" fill="#777">ממוחשב</text></svg>` : ''}
            </div>
        </div>
        <div class="doc-center">
            <h1>${docKindTitle(d.kind, s)} מספר ${d.number}</h1>
            ${activeProfile().demo ? '<div class="sub" style="color:#b91c1c;font-weight:700">מסמך הדגמה – אינו תקף</div>' : ''}
            ${d.refText ? `<div class="sub">${esc(d.refText)}</div>` : ''}
            ${d.allocation ? `<div class="doc-alloc">הקצאה מספר: <strong>${esc(d.allocation)}</strong></div>` : ''}
        </div>
        ${body}
        ${totals}
        ${d.dueDate ? `<div class="doc-pay">לתשלום עד: ${formatDate(d.dueDate)}</div>` : ''}
        ${noteTxt ? `<div class="doc-notes"><span class="nh">הערה מצורפת:</span>${noteTxt}</div>` : ''}
        <div class="doc-foot">הופק באמצעות פינקסלי</div>
    </div></div>
    <div class="btn-row no-print"><button class="btn btn-primary" data-action="print-doc"><i class="fa-solid fa-print"></i> הדפסה / שמירה כ-PDF</button>${(ALLOC_KINDS.includes(d.kind) && d.id !== 'sample') ?`<button class="btn btn-secondary" data-action="alloc-doc" data-id="${esc(d.id)}"><i class="fa-solid fa-hashtag"></i> ${d.allocation ? 'עדכון' : 'הוספת'} מספר הקצאה</button>` : ''}<button class="btn btn-secondary" data-action="close-modal">סגירה</button></div>`;
}

const ALLOC_KINDS = ['invoice', 'invoice_receipt', 'credit'];
function needsAlloc(d) {
    return (d.kind === 'invoice' || d.kind === 'invoice_receipt') && !d.allocation && d.net > allocThreshold(d.date);
}

function openAllocModal(id) {
    const d = appState.documents.find(x => x.id === id);
    if (!d) return;
    const thr = allocThreshold(d.date);
    openModal(`<h2 style="margin-bottom:.4rem">מספר הקצאה: ${docKindTitle(d.kind)} ${d.number}</h2>
        <p class="hint" style="margin-bottom:1rem">${esc(d.contact)} · לפני מע״מ ${fmtMoney(d.net)}${d.net > thr ? ` · מעל הסף (${thr.toLocaleString('he-IL')} ₪)` : ` · מתחת לסף (${thr.toLocaleString('he-IL')} ₪)`}</p>
        <form id="alloc-form" data-id="${esc(d.id)}">
            <div class="form-group"><label>מספר הקצאה</label><input type="text" id="alloc-input" value="${esc(d.allocation)}" maxlength="30" inputmode="numeric" placeholder="ריק = הסרת המספר"></div>
            <button class="btn btn-primary w-full" type="submit">שמור</button>
        </form>
        <p class="hint" style="margin-top:1rem">בדרך כלל מספר ההקצאה מתקבל מרשות המסים לפני הפקת החשבונית ומופיע בה. הוספה בדיעבד כאן מעדכנת את המסמך שבמערכת בלבד. אם כבר שלחת את החשבונית ללקוח, כדאי להתייעץ עם רואה החשבון. מבקשים מספר <a href="https://www.gov.il/he/service/request-assignment-number-for-tax-invoice" target="_blank" rel="noopener">באתר רשות המסים</a>.</p>`, true);
}

function submitAlloc(form) {
    const d = appState.documents.find(x => x.id === form.dataset.id);
    if (!d) return;
    d.allocation = $('alloc-input').value.trim();
    if (!saveState()) return;
    refreshAll();
    toast(d.allocation ? 'מספר ההקצאה נשמר' : 'מספר ההקצאה הוסר');
    viewDoc(d.id);
}

function viewDoc(id) {
    const d = appState.documents.find(x => x.id === id);
    if (!d) return;
    openModal(docHtml(d));
}

function printDoc() {
    const el = document.querySelector('#modal-body .doc-sheet');
    const id = el && el.dataset ? el.dataset.docId : '';
    document.body.classList.add('print-doc');
    window.print();
    setTimeout(() => document.body.classList.remove('print-doc'), 500);
    // Original vs. copy: the first printout is the original, later ones are marked as copies
    const d = id && appState.documents.find(x => x.id === id);
    if (d) {
        d.printCount = (d.printCount || 0) + 1;
        if (saveState()) setTimeout(() => { if ($('modal').style.display === 'block') openModal(docHtml(d)); }, 600);
    }
}

function convertQuote(id) {
    const q = appState.documents.find(d => d.id === id);
    if (!q) return;
    showScreen('documents-screen');
    $('doc-kind').value = isExempt() ? 'deal' : 'invoice';
    $('doc-items').innerHTML = '';
    q.items.forEach(i => addItemRow(i));
    $('doc-contact').value = q.contact;
    $('doc-notes').value = q.notes;
    $('doc-ref').value = `הצעת מחיר ${q.number}`;
    pendingQuoteId = q.id;
    $('doc-form-title').textContent = `המרת הצעת מחיר ${q.number} לחשבונית`;
    updateDocFormUI();
}

function creditFromDoc(id) {
    const d = appState.documents.find(x => x.id === id);
    if (!d) return;
    showScreen('documents-screen');
    $('doc-kind').value = 'credit';
    $('doc-items').innerHTML = '';
    d.items.forEach(i => addItemRow(i));
    $('doc-contact').value = d.contact;
    $('doc-ref').value = `זיכוי עבור ${docKindTitle(d.kind)} ${d.number}`;
    $('doc-form-title').textContent = 'חשבונית זיכוי';
    updateDocFormUI();
}

/* =========================================================
   COLLECTIONS
   ========================================================= */
function renderCollections() {
    const kind = $('col-kind').value;
    const type = kind === 'income' ? 'הכנסה' : 'הוצאה';
    const today = todayStr();
    const list = appState.transactions.filter(t => t.type === type && isOpen(t))
        .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));

    const buckets = [
        { label: 'טרם הגיע מועד', from: -Infinity, to: 0, sum: 0, icon: 'bg-green' },
        { label: 'באיחור 1–30 ימים', from: 1, to: 30, sum: 0, icon: 'bg-amber' },
        { label: 'באיחור 31–60 ימים', from: 31, to: 60, sum: 0, icon: 'bg-amber' },
        { label: 'באיחור 61–90 ימים', from: 61, to: 90, sum: 0, icon: 'bg-red' },
        { label: 'באיחור מעל 90 ימים', from: 91, to: Infinity, sum: 0, icon: 'bg-red' }
    ];
    const delayOf = t => Math.max(daysBetween(t.dueDate || t.date, today), -9999);
    list.forEach(t => { const dl = delayOf(t); const b = buckets.find(x => dl >= x.from && dl <= x.to); if (b) b.sum += balanceOf(t); });
    $('aging-cards').innerHTML = buckets.map(b => `<div class="card stat-card"><div class="stat-info"><h3>${b.label}</h3><p>${fmtMoney(b.sum)}</p></div><div class="stat-icon ${b.icon}"><i class="fa-solid fa-clock"></i></div></div>`).join('');

    const tbody = $('collections-body');
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="8"><div class="empty-state">אין חובות פתוחים 🎉</div></td></tr>'; $('collections-foot').innerHTML = ''; return; }
    tbody.innerHTML = list.map(t => {
        const dl = delayOf(t);
        const badge = dl > 0 ? `<span class="badge b-late">${dl} ימים</span>` : '<span class="badge b-open">במועד</span>';
        const remind = type === 'הכנסה'
            ? `<button class="btn-icon" data-action="remind-copy" data-id="${esc(t.id)}" title="העתק תזכורת"><i class="fa-solid fa-copy"></i></button>
               <button class="btn-icon" data-action="remind-wa" data-id="${esc(t.id)}" title="שלח בוואטסאפ"><i class="fa-brands fa-whatsapp"></i></button>` : '';
        return `<tr>
            <td>${formatDate(t.dueDate || t.date)}</td><td>${esc(t.contact)}</td><td>${esc(t.doc)}</td>
            <td>${fmtMoney(t.total)}</td><td>${fmtMoney(paidAmount(t))}</td><td><strong>${fmtMoney(balanceOf(t))}</strong></td><td>${badge}</td>
            <td style="white-space:nowrap">
                <button class="btn-icon" data-action="pay" data-id="${esc(t.id)}" title="רישום תשלום"><i class="fa-solid fa-money-bill-wave"></i></button>
                ${remind}
                <button class="btn-icon" data-action="edit-tx" data-id="${esc(t.id)}" title="עריכה"><i class="fa-solid fa-pen"></i></button>
            </td></tr>`;
    }).join('');
    $('collections-foot').innerHTML = `<tr><td colspan="5">סה״כ יתרה פתוחה</td><td colspan="3">${fmtMoney(list.reduce((a, t) => a + balanceOf(t), 0))}</td></tr>`;
}

function openPaymentModal(id) {
    const t = appState.transactions.find(x => x.id === id);
    if (!t) return;
    const income = t.type === 'הכנסה';
    openModal(`<h2 style="margin-bottom:1rem">רישום תשלום: ${esc(t.doc)}</h2>
        <p class="hint" style="margin-bottom:1rem">${esc(t.contact)} · יתרה ${fmtMoney(balanceOf(t))}</p>
        <form id="pay-form" data-id="${esc(t.id)}">
            <div class="form-group"><label>סכום</label><input type="number" id="pay-amount" step="0.01" min="0.01" max="${balanceOf(t)}" value="${balanceOf(t)}" required></div>
            <div class="form-row">
                <div class="form-group"><label>תאריך</label><input type="date" id="pay-date" value="${todayStr()}" required></div>
                <div class="form-group"><label>אמצעי תשלום</label><select id="pay-method">${PAY_METHODS.map(m => `<option>${m}</option>`).join('')}</select></div>
            </div>
            ${income ? '<label style="display:flex;gap:.5rem;align-items:center;margin-bottom:1rem"><input type="checkbox" id="pay-receipt" checked style="width:auto"> הפק קבלה על התשלום</label>' : ''}
            <button class="btn btn-primary w-full" type="submit">שמור תשלום</button>
        </form>`, true);
}

function submitPayment(form) {
    const t = appState.transactions.find(x => x.id === form.dataset.id);
    if (!t) return;
    const amount = round2(parseFloat($('pay-amount').value));
    const date = $('pay-date').value;
    const method = $('pay-method').value;
    if (!(amount > 0)) { toast('יש להזין סכום', true); return; }
    if (amount > balanceOf(t) + 0.005) { toast('הסכום גדול מיתרת החוב', true); return; }
    t.payments.push({ date, amount, method });
    let doc = null;
    if (t.type === 'הכנסה' && $('pay-receipt') && $('pay-receipt').checked) doc = createReceiptDoc(t, amount, date, method);
    if (!saveState()) return;
    closeModal();
    refreshAll();
    toast('התשלום נרשם');
    if (doc) viewDoc(doc.id);
}

function reminderText(t) {
    const s = appState.settings;
    return `שלום ${t.contact}, תזכורת ידידותית: ${t.doc} מתאריך ${formatDate(t.date)} על סך ${fmtMoney(balanceOf(t))} טרם שולמה${t.dueDate ? ` (מועד פירעון ${formatDate(t.dueDate)})` : ''}. נשמח להסדרת התשלום. תודה, ${s.businessName || ''}`.trim();
}

function remind(id, wa) {
    const t = appState.transactions.find(x => x.id === id);
    if (!t) return;
    const text = reminderText(t);
    if (wa) {
        let phone = (appState.contacts.find(c => c.name === t.contact)?.phone || '').replace(/\D/g, '');
        if (phone.startsWith('0')) phone = '972' + phone.slice(1);
        window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
        return;
    }
    const done = () => toast('נוסח התזכורת הועתק');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => openModal(`<p style="white-space:pre-wrap">${esc(text)}</p>`, true));
    else openModal(`<p style="white-space:pre-wrap">${esc(text)}</p>`, true);
}

/* =========================================================
   INVENTORY
   ========================================================= */
function updateProductFormUI() {
    $('p-stock-row').style.display = $('p-kind').value === 'product' ? '' : 'none';
}

function renderInventory() {
    const q = $('p-search').value.trim().toLowerCase();
    const list = appState.products.filter(p => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q))
        .sort((a, b) => a.name.localeCompare(b.name, 'he'));
    const tbody = $('products-body');
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state">אין פריטים</div></td></tr>'; $('products-foot').innerHTML = ''; return; }
    tbody.innerHTML = list.map(p => {
        const margin = p.price > 0 && p.cost > 0 ? Math.round((p.price - p.cost) / p.price * 100) + '%' : '—';
        const low = p.kind === 'product' && p.minStock > 0 && p.stock <= p.minStock;
        const stock = p.kind === 'product' ? `${p.stock}${low ? ' <span class="badge b-late">נמוך</span>' : ''}` : '<span class="badge">שירות</span>';
        return `<tr>
            <td>${esc(p.sku) || '—'}</td><td>${esc(p.name)}</td><td>${fmtMoney(p.price)}</td><td>${p.cost ? fmtMoney(p.cost) : '—'}</td><td>${margin}</td><td>${stock}</td>
            <td style="white-space:nowrap">
                ${p.kind === 'product' ? `<button class="btn-icon" data-action="adjust" data-id="${esc(p.id)}" title="עדכון מלאי"><i class="fa-solid fa-boxes-packing"></i></button>` : ''}
                <button class="btn-icon" data-action="edit-product" data-id="${esc(p.id)}" title="עריכה"><i class="fa-solid fa-pen"></i></button>
                <button class="btn-icon del" data-action="del-product" data-id="${esc(p.id)}" title="מחיקה"><i class="fa-solid fa-trash"></i></button>
            </td></tr>`;
    }).join('');
    const value = appState.products.filter(p => p.kind === 'product').reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0);
    $('products-foot').innerHTML = `<tr><td colspan="5">שווי מלאי לפי עלות</td><td colspan="2">${fmtMoney(value)}</td></tr>`;
}

function resetProductForm() {
    $('product-form').reset();
    $('p-id').value = '';
    $('product-form-title').textContent = 'הוספת פריט';
    $('p-submit').innerHTML = '<i class="fa-solid fa-plus"></i> הוסף פריט';
    $('p-cancel').style.display = 'none';
    updateProductFormUI();
}

function submitProduct(e) {
    e.preventDefault();
    const id = $('p-id').value;
    const name = $('p-name').value.trim();
    if (!name) return;
    if (appState.products.some(p => p.id !== id && p.name === name)) { toast('כבר קיים פריט בשם הזה', true); return; }
    const data = {
        kind: $('p-kind').value, sku: $('p-sku').value.trim(), name,
        price: round2(parseFloat($('p-price').value) || 0), cost: round2(parseFloat($('p-cost').value) || 0),
        stock: parseFloat($('p-stock').value) || 0, minStock: parseFloat($('p-min').value) || 0
    };
    if (data.kind === 'service') { data.stock = 0; data.minStock = 0; }
    if (id) {
        const p = appState.products.find(x => x.id === id);
        if (p) {
            if (p.stock !== data.stock) p.log.push({ date: todayStr(), delta: round2(data.stock - p.stock), reason: 'תיקון ידני בעריכה' });
            Object.assign(p, data);
        }
    } else {
        appState.products.push({ id: uid(), log: data.stock ? [{ date: todayStr(), delta: data.stock, reason: 'מלאי פתיחה' }] : [], ...data });
    }
    if (!saveState()) return;
    resetProductForm();
    refreshAll();
    toast(id ? 'הפריט עודכן' : 'הפריט נוסף');
}

function editProduct(id) {
    const p = appState.products.find(x => x.id === id);
    if (!p) return;
    $('p-id').value = p.id; $('p-kind').value = p.kind; $('p-sku').value = p.sku; $('p-name').value = p.name;
    $('p-price').value = p.price; $('p-cost').value = p.cost || ''; $('p-stock').value = p.stock; $('p-min').value = p.minStock;
    $('product-form-title').textContent = 'עריכת פריט';
    $('p-submit').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> עדכן פריט';
    $('p-cancel').style.display = '';
    updateProductFormUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function deleteProduct(id) {
    if (!confirm('למחוק את הפריט? מסמכים קיימים לא יושפעו.')) return;
    appState.products = appState.products.filter(p => p.id !== id);
    saveState(); refreshAll();
}

function openAdjustModal(id) {
    const p = appState.products.find(x => x.id === id);
    if (!p) return;
    const log = [...p.log].reverse().slice(0, 8).map(l => `<div class="row-split"><span>${formatDate(l.date)} · ${esc(l.reason)}</span><span class="${l.delta >= 0 ? 'text-income' : 'text-expense'}">${l.delta > 0 ? '+' : ''}${l.delta}</span></div>`).join('') || '<div class="hint">אין תנועות</div>';
    openModal(`<h2 style="margin-bottom:.4rem">עדכון מלאי: ${esc(p.name)}</h2>
        <p class="hint" style="margin-bottom:1rem">מלאי נוכחי: ${p.stock}</p>
        <form id="adjust-form" data-id="${esc(p.id)}">
            <div class="form-group"><label>שינוי בכמות (חיובי להוספה, שלילי להפחתה)</label><input type="number" id="adj-delta" step="0.01" required></div>
            <div class="form-group"><label>סיבה</label><input type="text" id="adj-reason" maxlength="80" placeholder="לדוגמה: קליטת סחורה, ספירת מלאי"></div>
            <button class="btn btn-primary w-full" type="submit">עדכן</button>
        </form>
        <h3 style="margin:1.2rem 0 .4rem;font-size:1rem">תנועות אחרונות</h3>${log}`, true);
}

function submitAdjust(form) {
    const p = appState.products.find(x => x.id === form.dataset.id);
    if (!p) return;
    const delta = parseFloat($('adj-delta').value);
    if (!Number.isFinite(delta) || delta === 0) { toast('יש להזין שינוי בכמות', true); return; }
    p.stock = round2(p.stock + delta);
    p.log.push({ date: todayStr(), delta, reason: $('adj-reason').value.trim() || 'עדכון ידני' });
    if (p.log.length > 50) p.log.shift();
    saveState(); closeModal(); refreshAll(); toast('המלאי עודכן');
}

/* =========================================================
   CONTACTS
   ========================================================= */
function renderContacts() {
    $('contacts-list').innerHTML = appState.contacts.map(c => `<option value="${esc(c.name)}">`).join('');
    const tbody = $('contacts-body');
    if (!appState.contacts.length) { tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">אין אנשי קשר</div></td></tr>'; return; }
    const sorted = [...appState.contacts].sort((a, b) => a.name.localeCompare(b.name, 'he'));
    tbody.innerHTML = sorted.map(c => {
        const s = summarize(appState.transactions.filter(t => t.contact === c.name));
        return `<tr>
            <td>${esc(c.name)}${c.address ? `<div class="hint">${esc(c.address)}</div>` : ''}</td>
            <td>${esc(c.taxId) || '—'}</td><td>${esc(c.phone) || '—'}</td>
            <td class="text-income">${fmtMoney(s.incomeTotal)}</td><td class="text-expense">${fmtMoney(s.expenseTotal)}</td>
            <td><button class="btn-icon del" data-action="del-contact" data-name="${esc(c.name)}" title="מחיקה"><i class="fa-solid fa-trash"></i></button></td></tr>`;
    }).join('');
}

function submitContact(e) {
    e.preventDefault();
    const name = $('c-name').value.trim();
    if (!name) return;
    if (appState.contacts.some(c => c.name === name)) { toast('איש קשר בשם הזה כבר קיים', true); return; }
    appState.contacts.push({ name, taxId: $('c-id').value.trim(), phone: $('c-phone').value.trim(), address: $('c-address').value.trim() });
    if (!saveState()) return;
    e.target.reset();
    renderContacts();
    toast('איש הקשר נוסף');
}

function deleteContact(name) {
    const used = appState.transactions.some(t => t.contact === name);
    if (!confirm(used ? 'לאיש הקשר יש תנועות. המחיקה תסיר אותו מהרשימה בלבד והתנועות יישארו. להמשיך?' : 'למחוק את איש הקשר?')) return;
    appState.contacts = appState.contacts.filter(c => c.name !== name);
    saveState(); renderContacts();
}

/* =========================================================
   TAXES
   ========================================================= */
function bracketTax(annualTaxable) {
    let tax = 0, prev = 0;
    for (const [cap, rate] of TAX.brackets) {
        if (annualTaxable <= prev) break;
        tax += (Math.min(annualTaxable, cap) - prev) * rate;
        prev = cap;
    }
    return tax;
}

function niCalc(annualProfit) {
    const n = TAX.ni;
    let m = annualProfit / 12;
    if (m < n.minIncome) m = n.minIncome;
    m = Math.min(m, n.maxIncome);
    const low = Math.min(m, n.lowCeil), high = Math.max(0, m - n.lowCeil);
    return { ni: (low * n.niLow + high * n.niHigh) * 12, health: (low * n.hLow + high * n.hHigh) * 12 };
}

function taxCalc(annualProfit, annualTurnover = annualProfit) {
    const bt = appState.settings.businessType;
    if (bt === 'company') {
        const taxC = Math.max(0, annualProfit) * TAX.corpRate;
        return { ni: 0, health: 0, deduction: 0, taxable: Math.max(0, annualProfit), gross: taxC, credit: 0, tax: taxC, method: 'corporate' };
    }
    if (bt === 'amuta') {
        // Do not portray a nonprofit as an individual taxpayer; this module does not calculate nonprofit/payroll taxes.
        return { ni: 0, health: 0, deduction: 0, taxable: 0, gross: 0, credit: 0, tax: 0, method: 'unsupported-amuta' };
    }
    const { ni, health } = niCalc(annualProfit);
    const smallRequested = bt === 'small';
    const smallEligibleByTurnover = smallRequested && annualTurnover <= Math.max(0, num(appState.settings.exemptCeiling, 122833));
    const incomeBeforePersonalDeduction = smallEligibleByTurnover ? Math.max(0, annualTurnover * 0.70) : Math.max(0, annualProfit);
    // The simplified 30% notional deduction replaces ordinary business expense deduction; eligibility must be verified independently.
    const deduction = smallEligibleByTurnover ? 0 : ni * TAX.niDeductShare;
    const taxable = Math.max(0, incomeBeforePersonalDeduction - deduction);
    const gross = bracketTax(taxable);
    const credit = appState.settings.creditPoints * TAX.creditPointYear;
    const tax = Math.max(0, gross - credit);
    return { ni, health, deduction, taxable, gross, credit, tax, method: smallEligibleByTurnover ? 'small-business-30pct-estimate' : (smallRequested ? 'small-turnover-over-reference-ceiling' : 'individual') };
}

function renderTax() {
    const sel = $('tax-year');
    const nowY = parts(todayStr()).y;
    const years = [...new Set(appState.transactions.map(t => parts(txDate(t)).y).concat(nowY))].sort((a, b) => b - a);
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keep = sel.value && years.includes(Number(sel.value)) ? sel.value : String(demoY && years.includes(demoY) ? demoY : nowY);
    sel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = keep;
    const y = Number(keep);

    const list = appState.transactions.filter(t => parts(txDate(t)).y === y);
    const s = summarize(list);
    const months = y < nowY ? 12 : (y === nowY ? parts(todayStr()).m : 12);
    const f = 12 / months, share = months / 12;

    const incomeP = s.incomeNet * f, expP = s.expenseTaxable * f;
    const profitP = incomeP - expP;
    const est = taxCalc(profitP, incomeP);
    const total = est.tax + est.ni + est.health;

    const paid = appState.authorityPayments.filter(p => parts(p.date).y === y);
    const sumKind = k => round2(paid.filter(p => p.kind.startsWith(k)).reduce((a, p) => a + p.amount, 0));
    const paidIncome = sumKind(appState.settings.businessType === 'company' ? 'מס חברות' : 'מס הכנסה'), paidNi = sumKind('ביטוח לאומי'), paidAll = round2(paid.reduce((a, p) => a + p.amount, 0));

    const card = (label, val, icon, cls) => `<div class="card stat-card"><div class="stat-info"><h3>${label}</h3><p>${val}</p></div><div class="stat-icon ${cls}"><i class="fa-solid ${icon}"></i></div></div>`;
    $('tax-cards').innerHTML =
        card('רווח חייב (עד היום)', fmtMoney(s.incomeNet - s.expenseTaxable), 'fa-wallet', 'bg-blue') +
        card('מס הכנסה משוער לשנה', fmtMoney(est.tax), 'fa-landmark', 'bg-purple') +
        card('ביטוח לאומי ובריאות לשנה', fmtMoney(est.ni + est.health), 'fa-shield-heart', 'bg-amber') +
        card('סה״כ מיסים משוער לשנה', fmtMoney(total), 'fa-sigma', 'bg-red') +
        card('שולם לרשויות', fmtMoney(paidAll), 'fa-receipt', 'bg-green');

    const rows = [
        ['הכנסות (נטו)', incomeP, s.incomeNet],
        ['הוצאות מוכרות', expP, s.expenseTaxable],
        ['רווח לפני ניכויים', profitP, s.incomeNet - s.expenseTaxable],
        ['ניכוי 52% מדמי ביטוח לאומי', -est.deduction, -est.deduction * share],
        ['הכנסה חייבת במס', est.taxable, est.taxable * share],
        ['מס לפי מדרגות', est.gross, est.gross * share],
        [`נקודות זיכוי (${appState.settings.creditPoints})`, -est.credit, -est.credit * share],
        ['מס הכנסה משוער', est.tax, est.tax * share],
        ['ביטוח לאומי', est.ni, est.ni * share],
        ['מס בריאות', est.health, est.health * share],
        ['סה״כ מיסים והפרשות', total, total * share],
        ['נשאר אחרי מיסים', profitP - total, (profitP - total) * share]
    ];
    const strong = new Set([2, 4, 7, 10, 11]);
    $('tax-table').innerHTML = rows.map((r, i) => `<tr${strong.has(i) ? ' style="font-weight:700"' : ''}><td>${r[0]}</td><td>${fmtMoney(r[1])}</td><td>${fmtMoney(r[2])}</td></tr>`).join('') +
        `<tr><td>שיעור מס אפקטיבי</td><td colspan="2">${profitP > 0 ? Math.round(total / profitP * 1000) / 10 + '%' : '—'}</td></tr>`;
    if (appState.settings.businessType === 'amuta') {
        $('tax-cards').innerHTML = card('חבות מס לעמותה', 'לא חושב', 'fa-building-ngo', 'bg-purple') +
            card('מס שכר וניכויים', 'דורש בדיקה', 'fa-users', 'bg-amber') +
            card('דיווחים ייעודיים', 'לא מופקים', 'fa-file-circle-exclamation', 'bg-red');
        $('tax-table').innerHTML = '<tr><td colspan="3"><div class="empty-state">לא מוצג חישוב מס לעמותה. יש לבחון בנפרד חובות מלכ״ר, מס שכר, ניכויים, שכר ופעילות עסקית לפי סיווג העמותה.</div></td></tr>';
    } else if (appState.settings.businessType === 'company') {
        $('tax-cards').innerHTML = card('רווח חייב משוער', fmtMoney(Math.max(0, profitP)), 'fa-wallet', 'bg-blue') +
            card('מס חברות משוער לשנה', fmtMoney(est.tax), 'fa-landmark', 'bg-purple') +
            card('שיעור מס חברות בתוכנה', `${Math.round(TAX.corpRate * 1000) / 10}%`, 'fa-percent', 'bg-amber') +
            card('ניכויי שכר / ביטוח לאומי', 'לא חושבו', 'fa-users', 'bg-red') +
            card('שולם לרשויות', fmtMoney(paidAll), 'fa-receipt', 'bg-green');
        const profitToDateCompany = s.incomeNet - s.expenseTaxable;
        $('tax-table').innerHTML = [
            ['רווח חייב משוער', fmtMoney(Math.max(0, profitP)), fmtMoney(Math.max(0, profitToDateCompany))],
            ['שיעור מס חברות קבוע בהגדרות התוכנה', `${Math.round(TAX.corpRate * 1000) / 10}%`, `${Math.round(TAX.corpRate * 1000) / 10}%`],
            ['מס חברות משוער', fmtMoney(est.tax), fmtMoney(Math.max(0, profitToDateCompany) * TAX.corpRate)],
            ['ביטוח לאומי, מס שכר וניכויים', 'לא חושבו', 'לא חושבו'],
            ['שולם לרשויות – מס חברות', '—', fmtMoney(paidIncome)]
        ].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('');
    }
    $('tax-note').textContent = appState.settings.businessType === 'amuta'
        ? 'עמותה / מלכ״ר: לא חושב כאן מס אישי או מס עמותה. חובות ניכויים, שכר, מס שכר ופעילות עסקית דורשים הגדרה וייעוץ נפרדים; סכום 0 אינו אישור לפטור ממס.'
        : appState.settings.businessType === 'company'
            ? `מס חברות: אומדן בלבד לפי שיעור ${Math.round(TAX.corpRate * 1000) / 10}% שהוגדר בתוכנה. אין כאן חישוב של שכר, ניכויים, מס שכר או חבות אישית של בעלי מניות. מקדמות מס חברות ששולמו: ${fmtMoney(paidIncome)}.`
            : appState.settings.businessType === 'small'
                ? `אומדן בעל עסק זעיר: שימוש בהוצאה נורמטיבית של 30% מהמחזור נעשה רק כאשר המחזור השנתי המשוער אינו עולה על התקרה שהוגדרה (${fmtMoney(appState.settings.exemptCeiling)}). אין בכך אישור זכאות; יש לבדוק את תנאי המסלול, סוג העיסוק, עובדים, קשרי מעסיק ומעמד ברשות המסים.`
                : `החישוב מבוסס על מדרגות ושיעורי ${TAX.year}${y !== TAX.year ? ` (שנת ${y} עשויה להיות שונה)` : ''}. התחזית משלימה את הרווח שנרשם עד היום ל-12 חודשים (${months} חודשים נרשמו). אין כאן חישוב של הפרשות לפנסיה, קרן השתלמות וזיכויים אישיים אחרים. מקדמות ששולמו: מס הכנסה ${fmtMoney(paidIncome)}, ביטוח לאומי ${fmtMoney(paidNi)}.`;

    const box = $('exempt-box');
    if (isAmutaMalchar()) {
        box.style.display = 'block'; box.className = 'card';
        box.innerHTML = '<h2>עמותה / מלכ״ר</h2><p>תקרת עוסק פטור אינה רלוונטית לסיווג מלכ״ר. המסך אינו מחשב מס שכר, ניכויים או חבות מס אפשרית בגין פעילות עסקית; יש לנהל את הדיווחים לפי סיווג העמותה.</p>';
    } else if (isExempt() && appState.settings.businessType !== 'small') {
        const ceil = appState.settings.exemptCeiling;
        const pct = ceil > 0 ? Math.min(100, s.incomeTotal / ceil * 100) : 0;
        const color = pct >= 100 ? 'var(--danger-color)' : pct >= 80 ? 'var(--warning-color)' : 'var(--success-color)';
        box.style.display = '';
        box.innerHTML = `<h2>מחזור מול תקרת עוסק פטור (${y})</h2>
            <div class="progress"><div style="width:${pct}%;background:${color}"></div></div>
            <div class="row-split" style="border:none"><span>מחזור: ${fmtMoney(s.incomeTotal)}</span><span>תקרה: ${fmtMoney(ceil)} (${Math.round(pct)}%)</span></div>`;
    } else if (appState.settings.businessType === 'small') {
        const ceil = appState.settings.exemptCeiling, turnover = s.incomeTotal;
        const pct = ceil > 0 ? Math.min(100, turnover / ceil * 100) : 0;
        box.style.display = 'block'; box.className = 'card';
        box.innerHTML = `<h2>בעל עסק זעיר — בקרת מחזור</h2><p>מחזור שנרשם: ${fmtMoney(turnover)} · תקרת עזר: ${fmtMoney(ceil)}. יש לוודא את התקרה ותנאי הזכאות לשנת המס; זו אינה קביעה אוטומטית של זכאות.</p><div class="progress"><div style="width:${pct}%;background:${pct>=100?'var(--danger-color)':pct>=80?'var(--warning-color)':'var(--success-color)'}"></div></div>`;
    } else box.style.display = 'none';

    const tb = $('auth-body');
    const sortedPaid = [...paid].sort((a, b) => b.date.localeCompare(a.date));
    tb.innerHTML = sortedPaid.length ? sortedPaid.map(p => `<tr><td>${formatDate(p.date)}</td><td>${esc(p.kind)}</td><td>${fmtMoney(p.amount)}</td><td>${esc(p.note)}</td><td><button class="btn-icon del" data-action="del-auth" data-id="${esc(p.id)}" title="מחיקה"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('')
        : '<tr><td colspan="5"><div class="empty-state">לא נרשמו תשלומים בשנה זו</div></td></tr>';
    $('auth-foot').innerHTML = sortedPaid.length ? `<tr><td colspan="2">סה״כ</td><td colspan="3">${fmtMoney(paidAll)}</td></tr>` : '';
}

function submitAuthPayment(e) {
    e.preventDefault();
    const amount = round2(parseFloat($('a-amount').value));
    if (!(amount > 0)) { toast('יש להזין סכום', true); return; }
    appState.authorityPayments.push({ id: uid(), date: $('a-date').value, kind: $('a-kind').value, amount, note: $('a-note').value.trim() });
    if (!saveState()) return;
    e.target.reset();
    $('a-date').value = todayStr();
    renderTax();
    toast('התשלום נרשם');
}

/* =========================================================
   PERIODIC VAT REPORT + INCOME-TAX ADVANCE VOUCHER
   ========================================================= */
const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const BIMONTH_NAMES = ['ינואר–פברואר', 'מרץ–אפריל', 'מאי–יוני', 'יולי–אוגוסט', 'ספטמבר–אוקטובר', 'נובמבר–דצמבר'];
function periodDefs() {
    return appState.settings.vatFrequency === 'monthly'
        ? MONTH_NAMES.map((n, i) => ({ name: n, from: i + 1, to: i + 1 }))
        : BIMONTH_NAMES.map((n, i) => ({ name: n, from: i * 2 + 1, to: i * 2 + 2 }));
}
function periodStats(year, def) {
    const list = appState.transactions.filter(t => { const p = parts(txDate(t)); return p.y === year && p.m >= def.from && p.m <= def.to; });
    const r = { taxable: 0, exempt: 0, out: 0, fixed: 0, other: 0 };
    list.forEach(t => {
        const net = netOf(t), vat = vatOf(t);
        if (t.type === 'הוצאה') {
            const rec = vat * t.vatRec;
            if (t.category === 'נכסים קבועים') r.fixed += rec; else r.other += rec;
        } else {
            const sg = signOf(t);
            if (vat === 0) r.exempt += sg * net; else { r.taxable += sg * net; r.out += sg * vat; }
        }
    });
    Object.keys(r).forEach(k => r[k] = round2(r[k]));
    r.turnover = round2(r.taxable + r.exempt);
    r.due = round2(r.out - r.fixed - r.other);
    return r;
}
function renderPeriodic() {
    const nowP = parts(todayStr());
    const ys = $('pr-year'), ps = $('pr-period');
    const years = [...new Set(appState.transactions.map(t => parts(txDate(t)).y).concat(nowP.y))].sort((a, b) => b - a);
    const defs = periodDefs();
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keepY = ys.value && years.includes(Number(ys.value)) ? ys.value : String(demoY && years.includes(demoY) ? demoY : nowP.y);
    ys.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    ys.value = keepY;
    const defaultIdx = defs.findIndex(d => nowP.m >= d.from && nowP.m <= d.to);
    const prevIdx = ps.value !== '' && Number(ps.value) < defs.length ? ps.value : String(Math.max(0, defaultIdx));
    ps.innerHTML = defs.map((d, i) => `<option value="${i}">${d.name}</option>`).join('');
    ps.value = prevIdx;
    const year = Number(keepY), idx = Number(prevIdx), def = defs[idx];
    const r = periodStats(year, def);
    const label = `${def.name} ${year}`;
    $('pr-label').textContent = label; $('pr-label2').textContent = label;
    $('pr-taxable').textContent = fmtMoney(r.taxable);
    $('pr-exempt').textContent = fmtMoney(r.exempt);
    $('pr-out').textContent = fmtMoney(r.out);
    $('pr-fixed').textContent = fmtMoney(r.fixed);
    $('pr-other').textContent = fmtMoney(r.other);
    $('pr-due-l').textContent = r.due < 0 ? 'מע״מ להחזר' : 'מע״מ לתשלום';
    $('pr-due').textContent = fmtMoney(Math.abs(r.due));
    $('pr-due2').textContent = fmtMoney(Math.abs(r.due));
    $('pr-due-l2').textContent = r.due < 0 ? 'מע״מ להחזר (3 פחות 6)' : 'מע״מ לתשלום (3 פחות 6)';
    $('pr-v-turn').textContent = fmtMoney(r.turnover);
    $('pr-out2').textContent = fmtMoney(r.out);
    $('pr-v-inputs').textContent = fmtMoney(round2(r.fixed + r.other));

    // National insurance estimate for the period (annualized profit-to-date)
    const nowY = nowP.y;
    const yl = appState.transactions.filter(t => parts(txDate(t)).y === year && txDate(t) <= todayStr());
    const sy = summarize(yl);
    const mths = year < nowY ? 12 : year === nowY ? nowP.m : 12;
    const est = taxCalc((sy.incomeNet - sy.expenseTaxable) * 12 / Math.max(1, mths), sy.incomeNet * 12 / Math.max(1, mths));
    $('pr-ni').textContent = appState.settings.businessType === 'company' ? 'לא מחושב לתאגיד; יש לחשב בנפרד שכר וניכויי עובדים/בעלי שליטה' : appState.settings.businessType === 'amuta' ? 'לא חושב — יש לבדוק מס שכר, ניכויים וביטוח לאומי לפי פעילות העמותה' : fmtMoney((est.ni + est.health) / 12 * (def.to - def.from + 1));

    const rate = appState.settings.advanceRate || 0;
    const pd = appState.periodData[`${year}-${idx}`] || { wTax: 0, wBase: 0 };
    const adv = round2(r.turnover * rate / 100);
    if (document.activeElement !== $('pr-rate')) $('pr-rate').value = rate || '';
    if (document.activeElement !== $('pr-wtax')) $('pr-wtax').value = pd.wTax || '';
    if (document.activeElement !== $('pr-wbase')) $('pr-wbase').value = pd.wBase || '';
    $('pr-adv').textContent = fmtMoney(adv);
    $('pr-turnover').textContent = fmtMoney(r.turnover);
    const isAmuta = appState.settings.businessType === 'amuta';
    const advanceLabel = isAmuta ? 'דיווחי מס עמותה (לא מחושב)' : appState.settings.businessType === 'company' ? 'מקדמת מס חברות' : 'מקדמת מס הכנסה';
    const advLabelEl = document.querySelector('#periodic-screen .pr-kpi.adv .pr-kpi-l');
    if (advLabelEl) advLabelEl.textContent = advanceLabel;
    ['pr-rate','pr-wtax','pr-wbase'].forEach(id => { if ($(id)) $(id).disabled = isAmuta; });
    $('pr-adv').textContent = isAmuta ? 'לא מחושב' : fmtMoney(adv);
    $('pr-total').textContent = isAmuta ? 'לא מחושב' : fmtMoney(Math.max(0, round2(adv - pd.wTax)));
    $('pr-total2').textContent = isAmuta ? 'לא מחושב' : fmtMoney(Math.max(0, round2(adv - pd.wTax)));
    PR_LAST.vat = Math.abs(r.due); PR_LAST.adv = Math.max(0, round2(adv - pd.wTax));
    $('pr-note').textContent = (!hasVatReporting()
        ? (isAmutaMalchar() ? 'העמותה מסווגת כמלכ״ר. הסעיפים כאן אינם דוח מלכ״ר רשמי; פעילות עסקית עשויה לדרוש סיווג אחר. ' : 'לא מופעל דיווח מע״מ רגיל לפי הסיווג שנבחר. ')
        : 'עסקאות בשיעור מע״מ 0% מוצגות כעסקאות פטורות. תשומות על "נכסים קבועים" מזוהות לפי קטגוריית ההוצאה בשם זה. ') +
        'שיעור המקדמה נקבע במכתב מפקיד השומה. המס שנוכה במקור מופחת מהמקדמה. ביטוח לאומי הוא הערכה בלבד ואינו תחליף לדרישת תשלום רשמית.';
}
/* =========================================================
   PRINTABLE FORMS: VAT report + income-tax advance voucher
   ========================================================= */
function frmCtx() {
    const year = Number($('pr-year').value), idx = Number($('pr-period').value), def = periodDefs()[idx];
    const st = appState.settings, r = periodStats(year, def);
    const kindName = businessTypeLabel(st);
    const accent = /^#[0-9a-f]{6}$/i.test(st.docColor || '') ? st.docColor : '#1e3a8a';
    const head = (title, sub) => `<div class="frm-top"><div><h1>${title}</h1><div class="frm-sub">${sub}</div></div>
        <div style="text-align:left"><strong>${esc(st.businessName || 'שם העסק')}</strong><div class="frm-sub">${kindName} ${esc(st.businessId)}</div>${st.address ? `<div class="frm-sub">${esc(st.address)}</div>` : ''}</div></div>
        <div class="frm-meta"><div><span class="k">תקופת דיווח</span><span class="v">${def.name} ${year}</span></div><div><span class="k">מספר עוסק / ח.פ.</span><span class="v">${esc(st.businessId) || '—'}</span></div><div><span class="k">תאריך הפקה</span><span class="v">${formatDate(todayStr())}</span></div></div>`;
    return { year, idx, def, st, r, accent, head, demo: activeProfile().demo };
}
const frmBtns = `<div class="btn-row no-print"><button class="btn btn-primary" data-action="print-doc"><i class="fa-solid fa-print"></i> הדפסה / שמירה כ-PDF</button><button class="btn btn-secondary" data-action="close-modal">סגירה</button></div>`;
function vatFormHtml() {
    const c = frmCtx(), r = c.r;
    const inP = t => { const p = parts(txDate(t)); return p.y === c.year && p.m >= c.def.from && p.m <= c.def.to; };
    const list = appState.transactions.filter(inP);
    const rowsOut = list.filter(t => t.type !== 'הוצאה').sort((a, b) => txDate(a).localeCompare(txDate(b)));
    const rowsIn = list.filter(t => t.type === 'הוצאה' && vatOf(t) > 0).sort((a, b) => txDate(a).localeCompare(txDate(b)));
    const det = (arr, sign) => arr.length ? arr.map(t => `<tr><td>${formatDate(txDate(t))}</td><td>${esc(t.doc)}</td><td>${esc(t.contact)}</td><td class="n">${fmtMoney(sign * (t.type === 'זיכוי' ? -1 : 1) * netOf(t))}</td><td class="n">${fmtMoney(sign * (t.type === 'זיכוי' ? -1 : 1) * vatOf(t) * (t.type === 'הוצאה' ? t.vatRec : 1))}</td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:#777">אין רשומות</td></tr>';
    const inputsTotal = round2(r.fixed + r.other);
    return `<div class="frm" style="--doc-accent:${c.accent}">
        ${c.head('דוח מע״מ תקופתי', 'טופס עזר לדיווח – הדיווח הרשמי מתבצע באתר רשות המסים')}
        ${c.demo ? '<div style="color:#b91c1c;font-weight:700;margin-bottom:.6rem">טופס הדגמה – נתונים פיקטיביים</div>' : ''}
        <table>
            <thead><tr><th>שורה</th><th>תיאור</th><th>היקף (ללא מע״מ)</th><th>מע״מ</th></tr></thead>
            <tbody>
                <tr><td class="ln">1</td><td>עסקאות חייבות במע״מ</td><td class="n">${fmtMoney(r.taxable)}</td><td class="n">${fmtMoney(r.out)}</td></tr>
                <tr><td class="ln">2</td><td>עסקאות פטורות / בשיעור אפס</td><td class="n">${fmtMoney(r.exempt)}</td><td class="n">—</td></tr>
                <tr class="sum"><td class="ln">3</td><td>סה״כ עסקאות (מחזור)</td><td class="n">${fmtMoney(r.turnover)}</td><td class="n">${fmtMoney(r.out)}</td></tr>
                <tr><td class="ln">4</td><td>תשומות – ציוד ונכסים קבועים</td><td class="n">—</td><td class="n">${fmtMoney(r.fixed)}</td></tr>
                <tr><td class="ln">5</td><td>תשומות – אחרות</td><td class="n">—</td><td class="n">${fmtMoney(r.other)}</td></tr>
                <tr class="sum"><td class="ln">6</td><td>סה״כ מס תשומות</td><td class="n">—</td><td class="n">${fmtMoney(inputsTotal)}</td></tr>
                <tr class="final"><td class="ln">7</td><td>${r.due < 0 ? 'מע״מ להחזר (3 פחות 6)' : 'מע״מ לתשלום (3 פחות 6)'}</td><td class="n">—</td><td class="n">${fmtMoney(Math.abs(r.due))}</td></tr>
            </tbody>
        </table>
        <h3>פירוט עסקאות (מכירות וזיכויים)</h3>
        <table class="sm"><thead><tr><th>תאריך</th><th>מסמך</th><th>לקוח</th><th>ללא מע״מ</th><th>מע״מ</th></tr></thead><tbody>${det(rowsOut, 1)}</tbody></table>
        <h3>פירוט תשומות (הוצאות עם מע״מ מוכר)</h3>
        <table class="sm"><thead><tr><th>תאריך</th><th>מסמך</th><th>ספק</th><th>ללא מע״מ</th><th>מע״מ מוכר</th></tr></thead><tbody>${det(rowsIn, 1)}</tbody></table>
        <div class="frm-pay"><strong>תשלום / דיווח:</strong> באתר רשות המסים – שירות "דיווח ותשלום של דוחות מע״מ" (gov.il/he/service/reporting-or-payment-of-vat-reports).</div>
        <div class="frm-sign"><div>תאריך</div><div>שם החותם</div><div>חתימה</div></div>
        <div class="frm-foot">הופק באמצעות פינקסלי · חישוב עזר בלבד, אינו תחליף לדיווח הרשמי</div>
    </div>${frmBtns}`;
}
function advFormHtml() {
    const c = frmCtx(), r = c.r;
    if (c.st.businessType === 'amuta') return `<div class="frm" style="--doc-accent:${c.accent}">${c.head('מקדמות ודיווחי עמותה', 'לא ניתן לחשב כאן חבות מס לעמותה או למלכ״ר')}<p>יש לבדוק בנפרד את חובות הדיווח לפי סיווג העמותה, לרבות מס שכר, ניכויים, שכר, פעילות עסקית ודוחות כספיים. אין להסתמך על סכום אפס כפטור.</p>${c.demo ? '<div style="color:#b91c1c;font-weight:700">טופס הדגמה – נתונים פיקטיביים</div>' : ''}</div>${frmBtns}`;
    const rate = c.st.advanceRate || 0;
    const pd = appState.periodData[`${c.year}-${c.idx}`] || { wTax: 0, wBase: 0 };
    const adv = round2(r.turnover * rate / 100), total = Math.max(0, round2(adv - pd.wTax));
    return `<div class="frm" style="--doc-accent:${c.accent}">
        ${c.st.businessType === 'company' ? c.head('שובר מקדמות מס חברות', 'חישוב עזר לפי אחוז מהמחזור העסקי בתקופה') : c.st.businessType === 'amuta' ? c.head('מקדמות ודיווחי עמותה', 'הטופס אינו מחושב לעמותה / מלכ״ר') : c.head('שובר מקדמות מס הכנסה', 'מקדמה לפי אחוז מהמחזור העסקי בתקופה')}
        ${c.demo ? '<div style="color:#b91c1c;font-weight:700;margin-bottom:.6rem">טופס הדגמה – נתונים פיקטיביים</div>' : ''}
        <table>
            <thead><tr><th>שורה</th><th>תיאור</th><th>סכום / שיעור</th></tr></thead>
            <tbody>
                <tr><td class="ln">1</td><td>מחזור עסקי בתקופה (ללא מע״מ)</td><td class="n">${fmtMoney(r.turnover)}</td></tr>
                <tr><td class="ln">2</td><td>שיעור המקדמה (לפי הודעת פקיד השומה)</td><td class="n">${rate ? rate + '%' : '—'}</td></tr>
                <tr class="sum"><td class="ln">3</td><td>מקדמה מחושבת (1 × 2)</td><td class="n">${fmtMoney(adv)}</td></tr>
                <tr><td class="ln">4</td><td>הכנסות שממנן נוכה מס במקור בתקופה</td><td class="n">${fmtMoney(pd.wBase)}</td></tr>
                <tr><td class="ln">5</td><td>מס שנוכה במקור (מופחת מהמקדמה)</td><td class="n">${fmtMoney(pd.wTax)}</td></tr>
                <tr class="final"><td class="ln">6</td><td>סה״כ מקדמה לתשלום (3 פחות 5)</td><td class="n">${fmtMoney(total)}</td></tr>
            </tbody>
        </table>
        <div class="frm-pay"><strong>פרטי התשלום:</strong> מספר תיק / זהות: ${esc(c.st.businessId) || '________'} · סוג תשלום: מקדמות מס הכנסה · תקופה: ${c.def.name} ${c.year}<br>
        תשלום מקוון: gov.il/he/service/itc-payment-online-incometax</div>
        <div class="frm-sign"><div>תאריך</div><div>שם החותם</div><div>חתימה</div></div>
        <div class="frm-foot">הופק באמצעות פינקסלי · חישוב עזר בלבד, שיעור המקדמה ייקבע לפי הודעת פקיד השומה</div>
    </div>${frmBtns}`;
}

const PR_LAST = { vat: 0, adv: 0 };
function copyAmount(v, what) {
    const txt = round2(v).toFixed(2);
    const done = () => toast(`${what}: ${txt} ₪ הועתק`);
    try { navigator.clipboard.writeText(txt).then(done, () => toast('לא ניתן להעתיק. הסכום: ' + txt, true)); }
    catch (e) { toast('לא ניתן להעתיק. הסכום: ' + txt, true); }
}
function savePeriodInputs() {
    const key = `${$('pr-year').value}-${$('pr-period').value}`;
    appState.periodData[key] = { wTax: Math.max(0, round2(num($('pr-wtax').value, 0))), wBase: Math.max(0, round2(num($('pr-wbase').value, 0))) };
    appState.settings.advanceRate = Math.min(100, Math.max(0, num($('pr-rate').value, 0)));
    if (saveState()) renderPeriodic();
}

/* =========================================================
   FINANCIAL REPORTS: P&L and balance sheet (accrual basis)
   ========================================================= */
function monthsInYear(y, asOf) {
    const a = parts(asOf);
    return y < a.y ? 12 : (y === a.y ? a.m : 12);
}
function plFor(year, asOf) {
    const list = appState.transactions.filter(t => parts(txDate(t)).y === year && txDate(t) <= asOf);
    const r = { sales: 0, credits: 0, cogs: 0, cats: {}, taxableExp: 0 };
    list.forEach(t => {
        const net = netOf(t), vat = vatOf(t);
        if (t.type === 'הוצאה') {
            const cost = net + vat * (1 - t.vatRec);
            r.taxableExp += cost * t.taxRec;
            if (t.category === 'קניית סחורה') r.cogs += cost;
            else { const c = t.category || 'כללי'; r.cats[c] = (r.cats[c] || 0) + cost; }
        } else if (t.type === 'זיכוי') r.credits += net;
        else r.sales += net;
    });
    r.revenue = r.sales - r.credits;
    r.gross = r.revenue - r.cogs;
    r.opex = Object.values(r.cats).reduce((a, b) => a + b, 0);
    r.operating = r.gross - r.opex;
    r.taxableProfit = r.revenue - r.taxableExp;
    const months = Math.max(1, monthsInYear(year, asOf));
    r.prov = 0;
    if (r.taxableProfit > 0) {
        const tc = taxCalc(r.taxableProfit * 12 / months, r.revenue * 12 / months);
        r.prov = (tc.tax + tc.ni + tc.health) * months / 12;
    }
    r.net = r.operating - r.prov;
    Object.keys(r).forEach(k => { if (typeof r[k] === 'number') r[k] = round2(r[k]); });
    Object.keys(r.cats).forEach(k => r.cats[k] = round2(r.cats[k]));
    return r;
}
function balanceAt(asOf) {
    const opening = round2(num(appState.settings.openingCash, 0));
    let cash = opening, ar = 0, ap = 0, vatNet = 0, taxPaid = 0;
    appState.transactions.filter(t => txDate(t) <= asOf).forEach(t => {
        const pay = (t.payments || []).filter(p => p.date <= asOf).reduce((a, p) => a + p.amount, 0);
        if (t.type === 'הוצאה') { ap += t.total - pay; cash -= pay; vatNet -= vatOf(t) * t.vatRec; }
        else if (t.type === 'זיכוי') { ar -= t.total - pay; cash -= pay; vatNet -= vatOf(t); }
        else { ar += t.total - pay; cash += pay; vatNet += vatOf(t); }
    });
    appState.authorityPayments.filter(p => p.date <= asOf).forEach(p => {
        cash -= p.amount;
        if (p.kind.startsWith('מע')) vatNet -= p.amount; else taxPaid += p.amount;
    });
    const years = [...new Set(appState.transactions.filter(t => txDate(t) <= asOf).map(t => parts(txDate(t)).y))];
    let profit = 0, prov = 0;
    years.forEach(y => { const r = plFor(y, asOf); profit += r.operating; prov += r.prov; });
    const taxNet = prov - taxPaid;
    const inventory = appState.products.filter(p => p.kind === 'product').reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0);
    const b = { opening, cash, ar, ap, vatNet, taxNet, profit: round2(profit - prov), inventory: round2(inventory) };
    ['cash', 'ar', 'ap', 'vatNet', 'taxNet'].forEach(k => b[k] = round2(b[k]));
    b.assets = [];
    b.liabs = [];
    const side = (v, aLabel, lLabel) => { if (v > 0.004) b.assets.push([aLabel, v]); else if (v < -0.004) b.liabs.push([lLabel, -v]); };
    side(b.cash, 'מזומן ובנק', 'משיכת יתר / יתרת חובה בבנק');
    side(b.ar, 'לקוחות (חייבים)', 'יתרות זכות ללקוחות (זיכויים)');
    side(-b.vatNet, 'מע״מ לקבל / תשומות', 'מע״מ לשלם');
    side(-b.taxNet, 'מקדמות מס ששולמו ביתר', 'הפרשה למס הכנסה וביטוח לאומי (משוער)');
    if (b.ap > 0.004) b.liabs.push(['ספקים (זכאים)', b.ap]);
    b.totalA = round2(b.assets.reduce((a, x) => a + x[1], 0));
    b.totalL = round2(b.liabs.reduce((a, x) => a + x[1], 0));
    b.equity = round2(b.opening + b.profit);
    return b;
}
function renderReports() {
    const sel = $('rp-year');
    const nowY = parts(todayStr()).y;
    const years = [...new Set(appState.transactions.map(t => parts(txDate(t)).y).concat(nowY))].sort((a, b) => b - a);
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keep = sel.value && years.includes(Number(sel.value)) ? sel.value : String(demoY && years.includes(demoY) ? demoY : nowY);
    sel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = keep;
    const y = Number(keep);
    const asOf = y >= nowY ? todayStr() : `${y}-12-31`;
    const asOfPrev = `${y - 1}-12-31`;
    const cur = plFor(y, asOf), prev = plFor(y - 1, asOfPrev);
    $('pl-h1').textContent = y === nowY ? `${y} (עד היום)` : String(y);
    $('pl-h2').textContent = String(y - 1);
    const rows = [];
    const add = (label, a, b, style) => rows.push(`<tr${style ? ` style="${style}"` : ''}><td>${label}</td><td>${fmtMoney(a)}</td><td>${fmtMoney(b)}</td></tr>`);
    const bold = 'font-weight:700;background:rgba(127,127,127,.08)';
    add('מכירות והכנסות (נטו)', cur.sales, prev.sales);
    add('זיכויים ללקוחות', -cur.credits, -prev.credits);
    add('סה״כ הכנסות', cur.revenue, prev.revenue, bold);
    add('עלות המכר (קניית סחורה)', -cur.cogs, -prev.cogs);
    add('רווח גולמי', cur.gross, prev.gross, bold);
    const cats = [...new Set([...Object.keys(cur.cats), ...Object.keys(prev.cats)])].sort();
    cats.forEach(c => add('&nbsp;&nbsp;' + esc(c), -(cur.cats[c] || 0), -(prev.cats[c] || 0)));
    add('סה״כ הוצאות הפעלה', -cur.opex, -prev.opex, bold);
    add('רווח תפעולי (לפני מס)', cur.operating, prev.operating, bold);
    if (appState.settings.businessType === 'amuta') {
        rows.push('<tr><td>חבות מס / מלכ״ר</td><td colspan="2">לא חושבה</td></tr>');
        rows.push('<tr style="font-weight:700;background:rgba(127,127,127,.08)"><td>רווח לאחר מס</td><td colspan="2">לא חושב</td></tr>');
    } else {
        const taxLabel = appState.settings.businessType === 'company' ? 'מס חברות משוער' : appState.settings.businessType === 'small' ? 'מס הכנסה וביטוח לאומי (אומדן; זכאות לא נבדקה)' : 'הפרשה למס הכנסה וביטוח לאומי (משוער)';
        add(taxLabel, -cur.prov, -prev.prov);
        add('רווח נקי אחרי מס (משוער)', cur.net, prev.net, bold);
    }
    $('pl-body').innerHTML = rows.join('');
    $('pl-note').textContent = 'הדוח בבסיס מצטבר: הכנסות והוצאות נרשמות לפי תאריך המסמך ולא לפי מועד התשלום, וההוצאות כוללות את חלק המע״מ שאינו מוכר. ' + (!hasVatReporting() ? 'הסכומים מוצגים לפי סיווג המע״מ הנבחר; אין כאן דיווח מע״מ רשמי. ' : 'הסכומים מוצגים ללא מע״מ. ') + (appState.settings.businessType === 'amuta' ? 'עמותה: חבות מס, מס שכר ודוחות מלכ״ר לא חושבו. ' : appState.settings.businessType === 'company' ? 'חברה: הפרשת מס חברות היא אומדן בלבד; לא חושבו מסי שכר, ניכויים או חבות בעלי מניות. ' : appState.settings.businessType === 'small' ? 'בעל עסק זעיר: חישוב 30% מוצג כאומדן בלבד ובכפוף לתנאים; יש לוודא זכאות. ' : 'ההפרשה למס היא אומדן בלבד. ') + 'הדוח אינו תחליף לדיווח רשמי או לבדיקת רואה חשבון.';

    const b = balanceAt(asOf);
    $('bs-title').textContent = `מאזן ליום ${formatDate(asOf)}`;
    if (document.activeElement !== $('rp-opening')) $('rp-opening').value = b.opening || '';
    const head = t => `<tr><td colspan="2" style="font-weight:700;background:rgba(127,127,127,.12)">${t}</td></tr>`;
    const line = (l, v, st) => `<tr${st ? ` style="${st}"` : ''}><td>${l}</td><td>${fmtMoney(v)}</td></tr>`;
    let h = head('נכסים');
    h += b.assets.length ? b.assets.map(a => line(esc(a[0]), a[1])).join('') : line('—', 0);
    h += line('סה״כ נכסים', b.totalA, bold);
    h += head('התחייבויות');
    h += b.liabs.length ? b.liabs.map(a => line(esc(a[0]), a[1])).join('') : line('—', 0);
    h += line('סה״כ התחייבויות', b.totalL, bold);
    h += head('הון עצמי');
    h += line('הון פתיחה', b.opening);
    h += line('רווח מצטבר אחרי מס (משוער)', b.profit);
    h += line('סה״כ הון עצמי', b.equity, bold);
    h += line('סה״כ התחייבויות והון', round2(b.totalL + b.equity), bold);
    $('bs-body').innerHTML = h;
    const diff = round2(b.totalA - (b.totalL + b.equity));
    $('bs-note').textContent = `מאזן פשוט שנגזר מהתנועות, התשלומים והתשלומים לרשויות שנרשמו, ללא ציוד, פחת או הלוואות.${b.inventory > 0 ? ` שווי המלאי הנוכחי בעלות (${fmtMoney(b.inventory)}) אינו נכלל, כי הרכישה נרשמה כהוצאה.` : ''}${Math.abs(diff) > 0.05 ? ` שים לב: פער איזון ${fmtMoney(diff)}.` : ''}`;
}

/* =========================================================
   VAT REPORT
   ========================================================= */
/* לחיצה כפולה על שורה בדוח מע״מ פותחת את תנועות אותה תקופה */
function openTxForRange(from, to) {
    $('search-transactions').value = '';
    $('filter-type').value = '';
    $('filter-status').value = '';
    $('filter-from').value = from;
    $('filter-to').value = to;
    showScreen('transactions-screen');
    renderTransactions();
    toast('מוצגות התנועות לפי תאריך ערך (אם הוזן) או תאריך התנועה: ' + formatDate(from) + ' – ' + formatDate(to));
}
function vatRowDrill(e) {
    const tr = e.target.closest('tr[data-p]');
    if (!tr) return;
    const year = Number($('vat-year').value);
    if (!year) return;
    const pad = n => String(n).padStart(2, '0');
    let m1 = 1, m2 = 12;
    if (tr.dataset.p !== 'all') { const i = Number(tr.dataset.p); m1 = i * 2 + 1; m2 = i * 2 + 2; }
    const last = new Date(year, m2, 0).getDate();
    openTxForRange(`${year}-${pad(m1)}-01`, `${year}-${pad(m2)}-${pad(last)}`);
}
document.addEventListener('dblclick', e => { if (e.target.closest('#vat-body, #vat-foot')) vatRowDrill(e); });

function renderVatReport() {
    const sel = $('vat-year');
    const years = [...new Set(appState.transactions.map(t => parts(txDate(t)).y).concat(parts(todayStr()).y))].sort((a, b) => b - a);
    const demoY = activeProfile().demo ? Number(activeProfile().demoYear || appState.settings.demoYear || 2025) : 0;
    const keep = sel.value && years.includes(Number(sel.value)) ? sel.value : String(demoY && years.includes(demoY) ? demoY : years[0]);
    sel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    sel.value = keep;
    const year = Number(keep);

    const names = ['ינואר–פברואר', 'מרץ–אפריל', 'מאי–יוני', 'יולי–אוגוסט', 'ספטמבר–אוקטובר', 'נובמבר–דצמבר'];
    const rows = names.map((name, i) => {
        const list = appState.transactions.filter(t => { const p = parts(txDate(t)); return p.y === year && Math.ceil(p.m / 2) === i + 1; });
        return { name, ...summarize(list) };
    });

    $('vat-note').textContent = !hasVatReporting()
        ? (isAmutaMalchar() ? 'העמותה מוגדרת כרגע כמלכ״ר. הדוח הזה אינו דוח מלכ״ר; לא חושב כאן מע״מ רגיל. פעילות עסקית עשויה לדרוש סיווג אחר.'
            : appState.settings.businessType === 'small' ? 'בעל עסק זעיר עם סיווג מע״מ כעוסק פטור: אין דיווח מע״מ רגיל, בכפוף לסיווג בפועל.'
            : 'העסק מוגדר כעוסק פטור, ולכן אין דיווח מע״מ רגיל. הפטור אינו פוטר מדיווחי מס הכנסה וביטוח לאומי.')
        : 'הדוח מחושב לפי תקופות הדיווח. עסקאות כוללות זיכויים (בניכוי). תשומות מחושבות לפי אחוז המע״מ המוכר שהוגדר בכל הוצאה.';

    $('vat-body').innerHTML = rows.map((r, i) => {
        const due = round2(r.incomeVat - r.expenseVat);
        return `<tr class="drill-row" data-p="${i}" title="לחיצה כפולה לפתיחת התנועות של התקופה"><td>${r.name}</td><td>${fmtMoney(r.incomeNet)}</td><td>${fmtMoney(r.incomeVat)}</td><td>${fmtMoney(r.expenseNet)}</td><td>${fmtMoney(r.expenseVat)}</td>
            <td class="${due >= 0 ? 'text-expense' : 'text-income'}">${fmtMoney(due)}</td></tr>`;
    }).join('');
    const tot = rows.reduce((a, r) => ({ iN: a.iN + r.incomeNet, iV: a.iV + r.incomeVat, eN: a.eN + r.expenseNet, eV: a.eV + r.expenseVat }), { iN: 0, iV: 0, eN: 0, eV: 0 });
    $('vat-foot').innerHTML = `<tr class="drill-row" data-p="all" title="לחיצה כפולה לפתיחת תנועות השנה"><td>סה״כ ${year}</td><td>${fmtMoney(tot.iN)}</td><td>${fmtMoney(tot.iV)}</td><td>${fmtMoney(tot.eN)}</td><td>${fmtMoney(tot.eV)}</td><td>${fmtMoney(tot.iV - tot.eV)}</td></tr>`;
}

/* =========================================================
   SETTINGS & BACKUP
   ========================================================= */
function renderBusinessModeBanner(st = appState.settings) {
    const banner = $('business-mode-banner');
    if (banner) { banner.style.display = 'block'; banner.innerHTML = `<i class="fa-solid fa-sliders"></i> <strong>מצב עסק פעיל: ${esc(businessTypeLabel(st))}.</strong> ${esc(businessTypeNotice(st))}`; }
}
function updateBusinessTypeSettings() {
    const type = $('s-type') ? $('s-type').value : appState.settings.businessType;
    const small = type === 'small', amuta = type === 'amuta';
    if ($('s-small-vat-box')) $('s-small-vat-box').style.display = small ? '' : 'none';
    if ($('s-amuta-vat-box')) $('s-amuta-vat-box').style.display = amuta ? '' : 'none';
    const view = { ...appState.settings, businessType: type,
        smallVatStatus: $('s-small-vat') ? $('s-small-vat').value : appState.settings.smallVatStatus,
        amutaVatMode: $('s-amuta-vat') ? $('s-amuta-vat').value : appState.settings.amutaVatMode };
    const dealer = vatModeFor(view) === 'dealer';
    if ($('s-vat-config-row')) $('s-vat-config-row').style.display = dealer ? '' : 'none';
    if ($('s-vat-note')) $('s-vat-note').textContent = dealer
        ? 'שיעור המע״מ ותדירות הדיווח משמשים לחישובי עסקאות ותשומות. יש לוודא את הכללים התקפים לפי מועד העסקה.'
        : 'לא מופעל חישוב מע״מ רגיל לפי הסיווג הנבחר. שיעור המע״מ נשמר כדי לאפשר חזרה לסיווג חייב בלי להזינו מחדש.';
    if ($('s-points-group')) $('s-points-group').style.display = ['company','amuta'].includes(type) ? 'none' : '';
    const showCeil = type === 'exempt' || small;
    const cg = $('s-ceiling') && $('s-ceiling').closest('.form-group'); if (cg) cg.style.display = showCeil ? '' : 'none';
    if ($('s-ceiling-note')) $('s-ceiling-note').style.display = showCeil ? '' : 'none';
    const idl = document.querySelector('label[for="s-id"]');
    if (idl) idl.textContent = type === 'company' ? 'ח.פ. (מספר חברה)' : type === 'amuta' ? 'מספר עמותה / תאגיד' : (dealer ? 'מספר עוסק מורשה / ת.ז.' : 'מספר עוסק פטור / ת.ז.');
    if ($('s-ceiling-note')) $('s-ceiling-note').textContent = small
        ? 'במסלול בעל עסק זעיר חלים תקרת מחזור ותנאי זכאות שמתעדכנים. התקרה כאן היא נתון עזר בלבד; יש לוודא זכאות ותנאים לשנת המס.'
        : 'תקרת העוסק הפטור לשנת 2026: 122,833 ₪. יש לעדכן מדי שנה; יש עיסוקים המחייבים עוסק מורשה גם מתחת לתקרה.';
    renderBusinessModeBanner(view);
}
let pendingLogo; // undefined = unchanged, '' = remove, string = new data URL

function renderLogoPreview() {
    const src = pendingLogo !== undefined ? pendingLogo : appState.settings.logo;
    $('s-logo-preview').innerHTML = src ? `<img src="${esc(src)}" alt="לוגו" style="max-height:64px;max-width:160px;border:1px solid var(--border-color);border-radius:8px;padding:4px;background:#fff">` : '<span class="hint">לא הועלה לוגו</span>';
}

function previewDocDesign() {
    const base = appState.settings;
    const ov = {
        ...base,
        businessName: $('s-name').value.trim() || base.businessName, businessId: $('s-id').value.trim(),
        address: $('s-address').value.trim(), phone: $('s-phone').value.trim(), email: $('s-email').value.trim(),
        bankDetails: $('s-bank').value.trim(), businessType: $('s-type').value,
        smallVatStatus: $('s-small-vat').value, amutaVatMode: $('s-amuta-vat').value,
        docColor: $('s-color').value, docStamp: $('s-stamp').checked, logo: pendingLogo !== undefined ? pendingLogo : base.logo
    };
    const exempt = vatModeFor(ov) !== 'dealer';
    const kind = exempt ? 'deal' : 'invoice';
    const items = [{ desc: 'שירות לדוגמה', qty: 2, price: 500, productId: '' }, { desc: 'מוצר לדוגמה', qty: 1, price: 250, productId: '' }];
    const t = calcDocTotals(items, base.vatRate, !exempt);
    openModal(docHtml({
        id: 'sample', kind, number: nextDocNumber(kind), date: todayStr(), contact: 'לקוח לדוגמה',
        contactInfo: { taxId: '515000000', address: 'רחוב הדוגמה 1, תל אביב', phone: '050-0000000' },
        items, vatRate: exempt ? 0 : base.vatRate, net: t.net, vat: t.vat, total: t.total,
        notes: 'תודה על העבודה המשותפת', allocation: exempt ? '' : '123456789', method: '', terms: 30,
        dueDate: addDays(todayStr(), 30), txId: '', refText: '', status: ''
    }, ov));
}

function loadSettingsForm() {
    const s = appState.settings;
    $('s-color').value = s.docColor;
    $('s-stamp').checked = s.docStamp !== false;
    Object.keys(DOC_KINDS).forEach(k => {
        const el = $('s-start-' + k);
        const used = appState.documents.some(d => d.kind === k);
        el.value = s.docStarts[k] || '';
        el.disabled = used;
        el.title = used ? 'כבר הופקו מסמכים מסוג זה' : '';
    });
    pendingLogo = undefined;
    renderLogoPreview();
    $('s-name').value = s.businessName; $('s-id').value = s.businessId; $('s-address').value = s.address;
    $('s-phone').value = s.phone; $('s-email').value = s.email; $('s-bank').value = s.bankDetails;
    $('s-type').value = s.businessType; $('s-vat').value = round2(s.vatRate * 100); $('s-freq').value = s.vatFrequency;
    $('s-small-vat').value = ['exempt','authorized'].includes(s.smallVatStatus) ? s.smallVatStatus : 'exempt';
    $('s-amuta-vat').value = ['malchar','authorized'].includes(s.amutaVatMode) ? s.amutaVatMode : 'malchar';
    updateBusinessTypeSettings();
    $('s-ceiling').value = s.exemptCeiling; $('s-points').value = s.creditPoints;
    $('s-terms').value = s.paymentTerms; $('s-docstart').value = s.docStart;
    $('brand-business').textContent = s.businessName + (s.businessId ? ` · ${s.businessId}` : '') + (activeProfile().demo ? ' · הדגמה' : '');
}

function submitSettings(e) {
    e.preventDefault();
    const vat = parseFloat($('s-vat').value);
    if (!(vat >= 0 && vat <= 50)) { toast('שיעור מע״מ לא תקין', true); return; }
    const docStarts = {};
    Object.keys(DOC_KINDS).forEach(k => {
        const el = $('s-start-' + k);
        const v = el.disabled ? appState.settings.docStarts[k] : Math.round(num(el.value, 0));
        if (v >= 1) docStarts[k] = v;
    });
    const prevSettings = appState.settings;
    appState.settings = {
        businessName: $('s-name').value.trim(), businessId: $('s-id').value.trim(), address: $('s-address').value.trim(),
        phone: $('s-phone').value.trim(), email: $('s-email').value.trim(), bankDetails: $('s-bank').value.trim(),
        businessType: $('s-type').value, vatRate: round2(vat) / 100, vatFrequency: $('s-freq').value,
        amutaVatMode: $('s-amuta-vat').value === 'authorized' ? 'authorized' : 'malchar',
        smallVatStatus: $('s-small-vat').value === 'authorized' ? 'authorized' : 'exempt',
        exemptCeiling: Math.max(0, num($('s-ceiling').value, 122833)), creditPoints: Math.max(0, num($('s-points').value, 2.25)),
        paymentTerms: Math.max(0, Math.round(num($('s-terms').value, 30))), docStart: Math.max(1, Math.round(num($('s-docstart').value, 1))),
        docColor: $('s-color').value, docStamp: $('s-stamp').checked, openingCash: appState.settings.openingCash, advanceRate: appState.settings.advanceRate, logo: pendingLogo !== undefined ? pendingLogo : appState.settings.logo, docStarts
    };
    const modeChanged = prevSettings.businessType !== appState.settings.businessType || vatModeFor(prevSettings) !== vatModeFor(appState.settings);
    if (modeChanged && (appState.documents.length || appState.transactions.length) &&
        !confirm('שינוי סוג העסק או סיווג המע״מ משנה את סוגי המסמכים, הדוחות והחישובים מכאן והלאה. תנועות ומסמכים קיימים נשמרים כפי שהופקו ואינם מחושבים מחדש. להמשיך?')) {
        appState.settings = prevSettings; loadSettingsForm(); return;
    }
    if (!saveState()) return;
    loadSettingsForm();
    refreshAll();
    toast('ההגדרות נשמרו');
    const bidDigits = String(appState.settings.businessId || '').replace(/\D/g, '');
    if (bidDigits && (bidDigits.length !== 9 || !validIsraeliId(bidDigits))) toast('שים לב: מספר העסק אינו עובר בדיקת ספרת ביקורת (9 ספרות). יש לוודא אותו מול רשות המסים.', true);
}

function exportJSON() {
    appState.lastBackup = new Date().toISOString();
    jrAdd('גיבוי', 'מערכת', 'ייצוא גיבוי JSON', '');
    saveState();
    downloadBlob(JSON.stringify(appState, null, 2), 'application/json', `backup_${todayStr()}.json`);
    updateBackupBanner();
    toast('הגיבוי הורד');
}

function importJSON(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const parsed = JSON.parse(e.target.result);
            if (!parsed || !Array.isArray(parsed.transactions)) { toast('קובץ לא תקין', true); return; }
            const next = migrate(parsed);
            if (!confirm(`הייבוא יחליף את כל הנתונים הנוכחיים (${next.transactions.length} תנועות, ${next.documents.length} מסמכים בקובץ). להמשיך?`)) return;
            const keepJ = appState.journal;
            if (!next.journal.length) next.journal = keepJ;
            appState = next;
            jrReset();
            jrAdd('ייבוא', 'מערכת', 'ייבוא נתונים מקובץ גיבוי', `${next.transactions.length} תנועות, ${next.documents.length} מסמכים`);
            saveState();
            loadSettingsForm();
            refreshAll();
            toast('הנתונים יובאו בהצלחה');
        } catch (err) { toast('שגיאה בייבוא הקובץ', true); }
    };
    reader.readAsText(file);
}

function clearAllData() {
    if (!confirm('למחוק את כל הנתונים? הפעולה אינה הפיכה. מומלץ לייצא גיבוי קודם.')) return;
    if (!confirm('בטוחים? כל התנועות, המסמכים והמלאי יימחקו.')) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    const keepJ = appState.journal;
    appState = defaultState();
    appState.journal = keepJ;
    jrReset();
    jrAdd('מחיקה', 'מערכת', 'מחיקת כל הנתונים', '');
    saveState();
    loadSettingsForm();
    resetTxForm(); resetDocForm(); resetProductForm();
    refreshAll();
    toast('כל הנתונים נמחקו');
}

function updateBackupBanner() {
    const last = appState.lastBackup ? new Date(appState.lastBackup) : null;
    const stale = !last || (Date.now() - last.getTime()) > 30 * 24 * 3600 * 1000;
    $('backup-banner').style.display = (appState.transactions.length + appState.documents.length) > 0 && stale ? 'block' : 'none';
}

/* =========================================================
   NAVIGATION & WIRING
   ========================================================= */
function applyBusinessTypeUI() {
    const st = appState.settings, type = st.businessType, dealer = hasVatReporting();
    const amuta = type === 'amuta', company = type === 'company';
    const hidden = [];
    const showItem = (target, on) => {
        const li = document.querySelector(`.sidebar-item[data-target="${target}"]`);
        if (li) li.style.display = on ? '' : 'none';
        if (!on) hidden.push(target);
    };
    showItem('vat-screen', dealer);
    showItem('taxconn-screen', dealer);
    const showPeriodic = dealer || !amuta;
    showItem('periodic-screen', showPeriodic);
    const label = dealer ? (amuta ? 'מע״מ תקופתי' : 'מע״מ ושובר מקדמות') : (company ? 'מקדמות מס חברות' : 'שובר מקדמות מס');
    const li = document.querySelector('.sidebar-item[data-target="periodic-screen"] a');
    if (li) { const tn = [...li.childNodes].filter(n => n.nodeType === 3); if (tn.length) tn[tn.length - 1].textContent = ' ' + label; }
    const h = document.querySelector('#periodic-screen h1'); if (h) h.textContent = label;
    const kpiVat = document.querySelector('#periodic-screen .pr-kpi:not(.adv)'), kpiAdv = document.querySelector('#periodic-screen .pr-kpi.adv');
    if (kpiVat) kpiVat.style.display = dealer ? '' : 'none';
    if (kpiAdv) kpiAdv.style.display = amuta ? 'none' : '';
    const sheets = document.querySelectorAll('#periodic-screen .pr-sheets > section');
    if (sheets[0]) sheets[0].style.display = dealer ? '' : 'none';
    if (sheets[1]) sheets[1].style.display = amuta ? 'none' : '';
    document.querySelectorAll('#periodic-screen .pr-summary, #periodic-screen .pr-sheets').forEach(el => { el.style.gridTemplateColumns = (dealer && !amuta) ? '' : '1fr'; });
    const card = sel => { const b = document.querySelector(sel); return b ? b.closest('.ex-card') : null; };
    const setCard = (rpt, on) => { const c = card(`[data-rpt="${rpt}"]`); if (c) c.style.display = on ? '' : 'none'; };
    setCard('vat', dealer); setCard('adv', !amuta); setCard('f1301', !company && !amuta);
    // authority payment kinds follow the business type
    const ak = $('a-kind');
    if (ak) {
        const prev = ak.value;
        const kinds = company ? ['מס חברות - מקדמה'] : amuta ? [] : ['מס הכנסה - מקדמה', 'ביטוח לאומי'];
        if (dealer) kinds.push('מע״מ');
        kinds.push('אחר');
        ak.innerHTML = kinds.map(k => `<option>${k}</option>`).join('');
        if (kinds.includes(prev)) ak.value = prev;
    }
    const active = document.querySelector('.screen.active');
    if (active && hidden.includes(active.id)) showScreen('dashboard-screen');
}
function refreshAll() {
    updateBusinessTypeSettings();
    applyBusinessTypeUI();
    renderBusinessModeBanner(appState.settings);
    setupVatSelect();
    setupDocForm();
    updateTxFormUI();
    renderTransactions();
    renderDocuments();
    renderCollections();
    renderInventory();
    renderContacts();
    renderTax();
    renderVatReport();
    renderReports();
    renderPeriodic();
    renderJournal();
    ajRenderAll();
    ufRefreshUI();
    exRefreshUI();
    rptRefreshUI();
    updateProfileUI();
    updateDashboard();
    updateBackupBanner();
}

/* =========================================================
   CALENDAR + TASKS
   ========================================================= */
const CL = { y: 0, m: 0, sel: '', filter: 'open' };
const pad2 = n => String(n).padStart(2, '0');
function clEvents(y, m) {
    const ev = {}, add = (d, cls, text) => (ev[d] = ev[d] || []).push({ cls, text });
    const inMonth = d => d && d.slice(0, 7) === `${y}-${pad2(m)}`;
    // VAT / advances deadlines: the 15th of the month after each period
    periodDefs().forEach(def => {
        let dy = y, dm = def.to + 1; if (dm > 12) { dm = 1; dy++; }
        const d = `${dy}-${pad2(dm)}-15`;
        if (inMonth(d)) { if (hasVatReporting()) add(d, 'tax', `דוח מע״מ ${def.name}`); if (appState.settings.businessType !== 'amuta') add(d, 'tax', appState.settings.businessType === 'company' ? 'מקדמות מס חברות' : 'מקדמות מס הכנסה'); }
    });
    // the previous-year last period falls in January
    const lastDef = periodDefs().slice(-1)[0], dj = `${y}-01-15`;
    if (m === 1 && lastDef) { if (hasVatReporting()) add(dj, 'tax', `דוח מע״מ ${lastDef.name} ${y - 1}`); if (appState.settings.businessType !== 'amuta') add(dj, 'tax', appState.settings.businessType === 'company' ? 'מקדמות מס חברות' : 'מקדמות מס הכנסה'); }
    appState.transactions.forEach(t => {
        if (t.type === 'זיכוי' || !isOpen(t)) return;
        const d = t.dueDate || t.date; if (!inMonth(d)) return;
        add(d, t.type === 'הכנסה' ? 'due' : 'pay', `${t.type === 'הכנסה' ? 'לקבל' : 'לשלם'}: ${t.contact || '—'} ${fmtMoney(balanceOf(t))}`);
    });
    appState.tasks.forEach(t => { if (inMonth(t.date)) add(t.date, 'task' + (t.done ? ' done' : ''), t.title); });
    return ev;
}
function renderCalendar() {
    const now = parts(todayStr());
    if (!CL.y) { CL.y = now.y; CL.m = now.m; }
    if (!CL.sel) CL.sel = todayStr();
    $('cl-title').textContent = `${MONTHS[CL.m - 1]} ${CL.y}`;
    const ev = clEvents(CL.y, CL.m), first = new Date(CL.y, CL.m - 1, 1), start = first.getDay(), dim = new Date(CL.y, CL.m, 0).getDate(), pdim = new Date(CL.y, CL.m - 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < 42; i++) {
        const dn = i - start + 1; let ds, out = false, label;
        if (dn < 1) { out = true; label = pdim + dn; ds = ''; } else if (dn > dim) { out = true; label = dn - dim; ds = ''; } else { label = dn; ds = `${CL.y}-${pad2(CL.m)}-${pad2(dn)}`; }
        if (i >= 35 && out && dn > dim) { cells += ''; continue; }
        const es = ds ? (ev[ds] || []) : [];
        cells += `<div class="cl-day${out ? ' out' : ''}${ds === todayStr() ? ' today' : ''}${ds && ds === CL.sel ? ' sel' : ''}" ${ds ? `data-d="${ds}"` : ''}><b>${label}</b>${es.slice(0, 3).map(e => `<span class="cl-ev ${e.cls}">${esc(e.text)}</span>`).join('')}${es.length > 3 ? `<span class="cl-ev" style="color:#6b7280">+${es.length - 3} נוספים</span>` : ''}</div>`;
    }
    $('cl-days').innerHTML = cells;
    const sel = CL.sel, selEv = sel.slice(0, 7) === `${CL.y}-${pad2(CL.m)}` ? (ev[sel] || []) : clEvents(parts(sel).y, parts(sel).m)[sel] || [];
    $('cl-detail').innerHTML = `<h3 style="margin:.2rem 0 .5rem">${formatDate(sel)}</h3>` + (selEv.length ? selEv.map(e => `<span class="cl-ev ${e.cls}" style="white-space:normal;padding:.2rem .5rem;font-size:.85rem">${esc(e.text)}</span>`).join('') : '<div class="hint">אין אירועים ביום זה. לחצו על "הוספת משימה" כדי לתזמן משימה.</div>');
    $('cl-date-in').value = sel;
    renderTasks();
}
function renderTasks() {
    const today = todayStr(), f = CL.filter;
    document.querySelectorAll('[data-clf]').forEach(b => b.classList.toggle('btn-primary', b.dataset.clf === f));
    const list = appState.tasks.filter(t => f === 'all' || (f === 'done') === t.done).sort((a, b) => a.done - b.done || a.date.localeCompare(b.date));
    const pl = { h: 'גבוהה', m: 'רגילה', l: 'נמוכה' };
    $('cl-tasks').innerHTML = list.length ? list.map(t => `<div class="cl-task${t.done ? ' done' : ''}"><input type="checkbox" data-tdone="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="הושלם"><div class="tt">${esc(t.title)}<small class="${!t.done && t.date < today ? 'late' : ''}">${formatDate(t.date)}${!t.done && t.date < today ? ' · באיחור' : ''} · <span class="cl-pri-${t.pri}">${pl[t.pri]}</span>${t.notes ? ' · ' + esc(t.notes) : ''}</small></div><button class="btn-icon" data-tdel="${esc(t.id)}" title="מחיקה"><i class="fa-solid fa-trash"></i></button></div>`).join('') : '<div class="hint" style="padding:.6rem 0">אין משימות להצגה</div>';
}
function clShift(d) { CL.m += d; if (CL.m < 1) { CL.m = 12; CL.y--; } if (CL.m > 12) { CL.m = 1; CL.y++; } renderCalendar(); }
/* =========================================================
   DOCUMENT SCANNING (camera / scanner folder / files) + OCR
   ========================================================= */
const SCAN = { items: [], worker: null, running: false, stream: null, seen: null };
const SC_TESS = 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.0/tesseract.min.js';
const SC_PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const SC_PDFW = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const SC_CAT = [[/דלק|פז|סונול|דור\s*אלון|דלק|תחנת|חניה|חנייה|כביש|אחוזות/i, 'רכב ודלק'], [/סלקום|פרטנר|פלאפון|בזק|הוט|yes|אינטרנט|סלולר|טלפון|גולן/i, 'תקשורת'], [/משרד|ציוד|מחשב|דיו|נייר|office|ksp|ivory|באג/i, 'משרד וציוד'], [/פרסום|שיווק|גוגל|פייסבוק|google|facebook|meta/i, 'שיווק ופרסום'], [/שכירות|ארנונה|חשמל|מים|ועד בית|אחזקה/i, 'שכירות ואחזקה'], [/ביטוח|הראל|מגדל|כלל|הפניקס|מנורה/i, 'ביטוח'], [/רואה חשבון|עורך דין|ייעוץ|שירותים מקצועיים|יועץ/i, 'שירותים מקצועיים'], [/מסעדה|קפה|מלון|אירוח|טיסה|רכבת|מונית|אל על/i, 'נסיעות ואירוח']];
function scNum(str) {
    const m = String(str).replace(/[₪\s]/g, '').match(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g) || [];
    return m.map(x => parseFloat(x.replace(/,/g, ''))).filter(n => isFinite(n));
}
function scParse(text, own) {
    own = own || {};
    const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const out = { type: 'הוצאה', date: '', doc: '', contact: '', taxId: '', total: 0, vat: 0, net: 0, category: 'כללי', alloc: '', found: {} };
    // tax id (9 digits, checksum) – skip our own business id
    const ids = [];
    lines.forEach(l => { (l.match(/(?<!\d)\d{9}(?!\d)/g) || []).forEach(id => { if (validIsraeliId(id) && id !== String(own.businessId || '')) ids.push({ id, pri: /ח["״.']?\s*פ|ע["״.']?\s*מ|עוסק|תיק|vat/i.test(l) ? 0 : 1 }); }); });
    ids.sort((a, b) => a.pri - b.pri); if (ids.length) { out.taxId = ids[0].id; out.found.taxId = 1; }
    // allocation number
    const al = String(text).match(/הקצאה[^\d]{0,20}(\d{9})/); if (al) { out.alloc = al[1]; out.found.alloc = 1; }
    // total
    const tot = []; const kw = /(סה["״']?כ(?:\s*לתשלום)?(?:\s*כולל\s*מע["״']?מ)?|סך\s*הכל|סכום\s*לתשלום|לתשלום|total|amount\s*due|grand\s*total|כולל\s*מע["״']?מ)/i;
    lines.forEach((l, i) => { if (kw.test(l) && !/לפני\s*מע["״']?מ|before\s*vat|subtotal/i.test(l)) { let n = scNum(l); if (!n.length && lines[i + 1]) n = scNum(lines[i + 1]); n.forEach(x => tot.push(x)); } });
    const allNums = lines.flatMap(l => /\d{9}|טל|פקס|תאריך/.test(l) ? [] : scNum(l)).filter(n => n > 0 && n < 5e6);
    if (tot.length) { out.total = Math.max(...tot); out.found.total = 1; } else if (allNums.length) { out.total = Math.max(...allNums); }
    // vat
    const rates = [DEFAULT_VAT, 0.17, 0.18, 0.16].filter((v, i, a) => a.indexOf(v) === i);
    const exp = rates.map(r => round2(out.total - out.total / (1 + r)));
    const vc = []; lines.forEach(l => { if (/מע["״']?מ|vat/i.test(l) && !/עוסק|מספר|ע\.?\s*מ|\d{9}/.test(l)) scNum(l).forEach(x => { if (x > 0 && x < out.total) vc.push(x); }); });
    let best = null; vc.forEach(c => exp.forEach(e => { if (e > 0 && Math.abs(c - e) <= Math.max(0.05, e * 0.04) && (!best || Math.abs(c - e) < best.d)) best = { v: c, d: Math.abs(c - e) }; }));
    if (best) { out.vat = round2(best.v); out.found.vat = 1; } else if (out.total && !/פטור/.test(text)) { out.vat = exp[0]; }
    out.net = round2(out.total - out.vat);
    // date
    const dates = []; lines.forEach(l => { let m; const re = /(?<!\d)(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?!\d)/g; while ((m = re.exec(l))) { let d = +m[1], mo = +m[2], y = +m[3]; if (y < 100) y += 2000; if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 2000 && y <= 2100) dates.push({ iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, pri: /תאריך|date/i.test(l) ? 0 : 1 }); } });
    dates.sort((a, b) => a.pri - b.pri); if (dates.length) { out.date = dates[0].iso; out.found.date = 1; }
    // document number
    const dn = String(text).match(/(?:חשבונית(?:\s*מס)?(?:\s*[\/\-]?\s*קבלה)?|קבלה|אסמכתא|חשבונית|מס['׳]|מספר|no\.?|invoice\s*#?|#)\s*[:#]?\s*(\d{3,12})(?!\d)/i);
    if (dn && dn[1] !== out.taxId && dn[1] !== out.alloc) { out.doc = dn[1]; out.found.doc = 1; }
    // supplier name: first sensible top line
    for (const l of lines.slice(0, 8)) {
        if (l.length < 3 || l.length > 60) continue;
        if (/חשבונית|קבלה|מקור|עותק|תאריך|טלפון|טל[׳.']|פקס|כתובת|דוא|www|http|@|\d{5,}/i.test(l)) continue;
        if (!(l.match(/[א-תA-Za-z]/g) || []).length || (l.match(/[א-תA-Za-z]/g) || []).length < 3) continue;
        out.contact = l.replace(/^[^א-תA-Za-z0-9]+|[^א-תA-Za-z0-9.״"'\-\s&]+$/g, '').trim(); if (out.contact) { out.found.contact = 1; break; }
    }
    // category
    for (const [re, cat] of SC_CAT) if (re.test(text)) { out.category = cat; break; }
    // our own invoice scanned (income)?
    const bn = String(own.businessName || '').trim();
    if ((own.businessId && String(text).includes(String(own.businessId)) && lines.slice(0, 6).join(' ').includes(String(own.businessId))) || (bn && bn.length > 2 && lines.slice(0, 5).join(' ').includes(bn))) out.type = 'הכנסה';
    return out;
}
function scLoadScript(src) {
    return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) { res(); return; } const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('טעינת רכיב נכשלה – בדקו חיבור לאינטרנט')); document.head.appendChild(s); });
}
function scLoadSeen() {
    if (SCAN.seen) return SCAN.seen; try { SCAN.seen = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY + '__scanseen') || '[]')); } catch (e) { SCAN.seen = new Set(); } return SCAN.seen;
}
function scSaveSeen() { try { localStorage.setItem(STORAGE_KEY + '__scanseen', JSON.stringify([...SCAN.seen].slice(-2000))); } catch (e) {} }
async function scToCanvas(file) {
    const maxW = 2200;
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        await scLoadScript(SC_PDFJS); window.pdfjsLib.GlobalWorkerOptions.workerSrc = SC_PDFW;
        const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        const canvases = [];
        for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
            const pg = await pdf.getPage(i), v0 = pg.getViewport({ scale: 1 }), sc = Math.min(2.5, maxW / v0.width), vp = pg.getViewport({ scale: sc });
            const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
            await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; canvases.push(c);
        }
        return canvases;
    }
    let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = await createImageBitmap(file); }
    const k = Math.min(1, maxW / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); return [c];
}
function scEnhance(c) {
    const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), a = d.data; let lo = 255, hi = 0;
    for (let i = 0; i < a.length; i += 4) { const g = (a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114) | 0; a[i] = a[i + 1] = a[i + 2] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
    const lo2 = lo + (hi - lo) * 0.05, hi2 = hi - (hi - lo) * 0.05, r = Math.max(1, hi2 - lo2);
    for (let i = 0; i < a.length; i += 4) { const v = Math.max(0, Math.min(255, ((a[i] - lo2) / r) * 255)); a[i] = a[i + 1] = a[i + 2] = v; }
    x.putImageData(d, 0, 0); return c;
}
function scThumb(c) { const t = document.createElement('canvas'), k = Math.min(1, 320 / c.width); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', 0.6); }
async function scWorker(onProg) {
    await scLoadScript(SC_TESS);
    if (!SCAN.worker) SCAN.worker = await window.Tesseract.createWorker('heb+eng', 1, { logger: m => { if (SCAN.onProg && m.status === 'recognizing text') SCAN.onProg(m.progress); } });
    SCAN.onProg = onProg; return SCAN.worker;
}
async function scProcess(it) {
    try {
        it.status = 'prep'; scRender();
        const cans = await scToCanvas(it.file); it.thumb = scThumb(cans[0]);
        it.status = 'ocr'; scRender();
        const w = await scWorker(p => { it.progress = p; scProgress(it); });
        let text = ''; for (const c of cans) { const r = await w.recognize(scEnhance(c)); text += '\n' + r.data.text; }
        it.text = text; it.f = scParse(text, appState.settings);
        if (!it.f.date) it.f.date = todayStr();
        if (!it.f.doc) it.f.doc = '';
        it.f.status = it.f.type === 'הכנסה' ? 'unpaid' : 'paid'; it.f.method = 'כרטיס אשראי'; it.f.notes = '';
        it.status = 'done';
    } catch (e) { it.status = 'error'; it.err = e.message || 'שגיאה בזיהוי'; }
    scRender();
}
async function scRun() {
    if (SCAN.running) return; SCAN.running = true;
    try { for (const it of SCAN.items) if (it.status === 'queued') await scProcess(it); } finally { SCAN.running = false; }
}
function scEnqueue(files, seenKeys) {
    const list = [...files].filter(f => /^image\//.test(f.type) || f.type === 'application/pdf' || /\.(jpe?g|png|webp|pdf)$/i.test(f.name));
    if (!list.length) { toast('לא נבחרו תמונות או קבצי PDF', true); return; }
    list.forEach(f => SCAN.items.push({ id: uid(), file: f, name: f.name || 'צילום', status: 'queued', progress: 0, key: seenKeys ? `${f.name}|${f.size}|${f.lastModified}` : '' }));
    scRender(); scRun();
}
function scProgress(it) { const el = document.querySelector(`[data-scbar="${it.id}"]`); if (el) el.style.width = Math.round((it.progress || 0) * 100) + '%'; }
function scField(it, key, label, type, extra) {
    const v = it.f[key] ?? '', miss = (key === 'total' && !(v > 0)) || (['doc', 'contact'].includes(key) && !v) ? ' miss' : '';
    return `<div class="${miss.trim()}"><label>${label}</label><input type="${type || 'text'}" ${type === 'number' ? 'step="0.01" min="0"' : ''} data-sc="${esc(it.id)}" data-k="${key}" value="${esc(String(v))}" ${extra || ''}></div>`;
}
function scRender() {
    const box = $('sc-list'); if (!box) return;
    $('sc-actions').style.display = SCAN.items.length ? '' : 'none';
    box.innerHTML = SCAN.items.map(it => {
        const head = `<div class="sc-item card"><div>${it.thumb ? `<img src="${it.thumb}" alt="">` : '<div style="height:100px;background:#f3f4f6;border-radius:8px"></div>'}<div class="hint" style="margin-top:.3rem;word-break:break-all">${esc(it.name)}</div></div><div>`;
        if (it.status === 'queued' || it.status === 'prep') return head + `<div class="sc-st">ממתין לעיבוד…</div></div></div>`;
        if (it.status === 'ocr') return head + `<div class="sc-st">מזהה טקסט…</div><div class="sc-bar"><div data-scbar="${it.id}" style="width:${Math.round((it.progress || 0) * 100)}%"></div></div></div></div>`;
        if (it.status === 'error') return head + `<div class="sc-st err">${esc(it.err)}</div><button class="btn btn-secondary btn-sm" data-scact="retry" data-id="${it.id}">ניסיון חוזר</button> <button class="btn btn-secondary btn-sm" data-scact="rm" data-id="${it.id}">הסרה</button></div></div>`;
        if (it.status === 'added') return head + `<div class="sc-st ok"><i class="fa-solid fa-circle-check"></i> נוסף ליומן התנועות</div></div></div>`;
        const f = it.f, miss = [!f.found.total && 'סכום', !f.found.date && 'תאריך', !f.found.contact && 'ספק', !f.found.doc && 'מספר מסמך'].filter(Boolean);
        return head + `<div class="sc-st">${miss.length ? `<span style="color:#b45309">לא זוהו בוודאות: ${miss.join(', ')} – יש להשלים / לתקן</span>` : '<span class="ok">הפרטים זוהו – בדקו לפני ההוספה</span>'}</div>
        <div class="sc-f">
        <div><label>סוג</label><select data-sc="${it.id}" data-k="type"><option${f.type === 'הוצאה' ? ' selected' : ''}>הוצאה</option><option${f.type === 'הכנסה' ? ' selected' : ''}>הכנסה</option><option${f.type === 'זיכוי' ? ' selected' : ''}>זיכוי</option></select></div>
        ${scField(it, 'date', 'תאריך', 'date')}${scField(it, 'contact', 'ספק / לקוח')}${scField(it, 'doc', 'מספר מסמך')}${scField(it, 'taxId', 'ח.פ / ע.מ')}
        ${scField(it, 'total', 'סה״כ כולל מע״מ', 'number')}${scField(it, 'vat', 'מע״מ', 'number')}
        <div><label>קטגוריה</label><select data-sc="${it.id}" data-k="category">${CATEGORIES.map(c => `<option${f.category === c ? ' selected' : ''}>${c}</option>`).join('')}</select></div>
        ${scField(it, 'alloc', 'מספר הקצאה')}
        <div><label>סטטוס</label><select data-sc="${it.id}" data-k="status"><option value="paid"${f.status === 'paid' ? ' selected' : ''}>שולם</option><option value="unpaid"${f.status === 'unpaid' ? ' selected' : ''}>לא שולם</option></select></div>
        ${scField(it, 'notes', 'הערות')}
        </div>
        <div class="btn-row" style="margin-top:.7rem"><button class="btn btn-primary btn-sm" data-scact="add" data-id="${it.id}"><i class="fa-solid fa-plus"></i> הוספה ליומן התנועות</button>
        <button class="btn btn-secondary btn-sm" data-scact="text" data-id="${it.id}">הטקסט שזוהה</button><button class="btn btn-secondary btn-sm" data-scact="rm" data-id="${it.id}">הסרה</button></div></div></div>`;
    }).join('');
}
function scAdd(it, silent) {
    const f = it.f, total = round2(num(f.total, 0));
    if (!(total > 0)) { if (!silent) toast('יש להזין סכום', true); return false; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) { if (!silent) toast('תאריך לא תקין', true); return false; }
    const contact = String(f.contact || '').trim() || 'ספק לא מזוהה';
    const doc = String(f.doc || '').trim() || `סריקה-${uid().slice(-5)}`;
    const type = ['הכנסה', 'הוצאה', 'זיכוי'].includes(f.type) ? f.type : 'הוצאה';
    if (appState.transactions.some(t => t.doc === doc && t.contact === contact && t.type === type) && !confirm(`קיימת כבר תנועה עם אסמכתא ${doc} ל-${contact}. להוסיף בכל זאת?`)) return false;
    const exempt = isExempt();
    const vat = exempt ? 0 : Math.min(total, Math.max(0, round2(num(f.vat, 0)))), net = round2(total - vat);
    const rate = vat > 0 && net > 0 ? ([0.16, 0.17, 0.18].reduce((a, r) => Math.abs(vat / net - r) < Math.abs(vat / net - a) ? r : a, DEFAULT_VAT)) : (exempt ? 0 : 0);
    const isExp = type === 'הוצאה', status = type === 'זיכוי' ? '' : f.status;
    const payments = status === 'paid' ? [{ date: f.date, amount: total, method: f.method || 'כרטיס אשראי' }] : [];
    const notes = [String(f.notes || '').trim(), `נסרק: ${it.name}`].filter(Boolean).join(' · ');
    appState.transactions.push({ id: uid(), docId: '', type, date: f.date, doc, contact, total, vat, net, vatRate: rate, notes, category: isExp ? (f.category || 'כללי') : '',
        dueDate: (type !== 'זיכוי' && status === 'unpaid') ? addDays(f.date, appState.settings.paymentTerms) : '', allocation: isExp ? String(f.alloc || '').trim() : '', vatRec: 1, taxRec: 1, payments });
    ensureContact(contact, f.taxId ? { taxId: f.taxId } : undefined);
    if (!saveState()) { appState.transactions.pop(); return false; }
    it.status = 'added'; if (it.key) { scLoadSeen().add(it.key); scSaveSeen(); }
    return true;
}
function scInitUI() {
    const pick = (inp, seen) => inp.addEventListener('change', () => { scEnqueue(inp.files, seen); inp.value = ''; });
    pick($('sc-in-phone')); pick($('sc-in-files'));
    $('sc-btn-phone').addEventListener('click', () => $('sc-in-phone').click());
    $('sc-btn-files').addEventListener('click', () => $('sc-in-files').click());
    $('sc-btn-folder').addEventListener('click', async () => {
        if (!window.showDirectoryPicker) { toast('בחירת תיקייה נתמכת בכרום / אדג׳ במחשב. אפשר לבחור קבצים ידנית.', true); $('sc-in-files').click(); return; }
        try {
            const dir = await window.showDirectoryPicker({ mode: 'read' }), seen = scLoadSeen(), files = [];
            for await (const e of dir.values()) if (e.kind === 'file' && /\.(jpe?g|png|webp|pdf)$/i.test(e.name)) { const f = await e.getFile(); if (!seen.has(`${f.name}|${f.size}|${f.lastModified}`)) files.push(f); }
            files.sort((a, b) => b.lastModified - a.lastModified);
            if (!files.length) { toast('לא נמצאו קבצים חדשים בתיקייה'); return; }
            scEnqueue(files.slice(0, 30), true); toast(`נמצאו ${files.length} קבצים חדשים${files.length > 30 ? ' (נטענו 30 האחרונים)' : ''}`);
        } catch (e) { if (e.name !== 'AbortError') toast('לא ניתן לגשת לתיקייה', true); }
    });
    $('sc-btn-cam').addEventListener('click', async () => {
        try { SCAN.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); $('sc-video').srcObject = SCAN.stream; $('sc-cam').style.display = 'block'; }
        catch (e) { toast('לא ניתן לפתוח מצלמה (בדקו הרשאות; נדרש https או קובץ מקומי)', true); }
    });
    const stop = () => { if (SCAN.stream) SCAN.stream.getTracks().forEach(t => t.stop()); SCAN.stream = null; $('sc-cam').style.display = 'none'; };
    $('sc-cam-close').addEventListener('click', stop);
    $('sc-shot').addEventListener('click', () => {
        const v = $('sc-video'); if (!v.videoWidth) return; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
        c.toBlob(b => { const f = new File([b], `צילום-${Date.now()}.jpg`, { type: 'image/jpeg' }); scEnqueue([f]); }, 'image/jpeg', 0.92);
    });
    const dz = $('sc-drop');
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => scEnqueue(e.dataTransfer.files));
    $('sc-list').addEventListener('input', e => { const t = e.target; if (!t.dataset.sc) return; const it = SCAN.items.find(x => x.id === t.dataset.sc); if (!it) return; it.f[t.dataset.k] = t.type === 'number' ? t.value : t.value; if (t.dataset.k === 'type') { it.f.status = t.value === 'הכנסה' ? 'unpaid' : 'paid'; scRender(); } if (t.dataset.k === 'total') { const tot = num(t.value, 0); it.f.vat = isExempt() ? 0 : round2(tot - tot / (1 + DEFAULT_VAT)); const el = document.querySelector(`[data-sc="${it.id}"][data-k="vat"]`); if (el) el.value = it.f.vat; } });
    $('sc-list').addEventListener('click', e => {
        const b = e.target.closest('[data-scact]'); if (!b) return; const it = SCAN.items.find(x => x.id === b.dataset.id); if (!it) return;
        if (b.dataset.scact === 'rm') { SCAN.items = SCAN.items.filter(x => x !== it); scRender(); }
        else if (b.dataset.scact === 'retry') { it.status = 'queued'; scRender(); scRun(); }
        else if (b.dataset.scact === 'text') openModal(`<h2>הטקסט שזוהה</h2><pre style="white-space:pre-wrap;direction:rtl;max-height:60vh;overflow:auto">${esc(it.text || '')}</pre>`, true);
        else if (b.dataset.scact === 'add') { if (scAdd(it)) { scRender(); refreshAll(); toast('המסמך נוסף ליומן התנועות'); } }
    });
    $('sc-add-all').addEventListener('click', () => {
        let n = 0, skipped = 0; SCAN.items.filter(i => i.status === 'done').forEach(it => { if (it.f.found.total && it.f.found.date && scAdd(it, true)) n++; else skipped++; });
        scRender(); refreshAll(); toast(`נוספו ${n} מסמכים${skipped ? `; ${skipped} דורשים השלמת פרטים` : ''}`, !n && !!skipped);
    });
    $('sc-clear').addEventListener('click', () => { SCAN.items = SCAN.items.filter(i => i.status === 'queued' || i.status === 'ocr' || i.status === 'prep'); scRender(); });
}
/* =========================================================
   TAX AUTHORITY CONNECTION (allocation numbers - manual flow)
   ========================================================= */
function validIsraeliId(v) {
    v = String(v || '').replace(/\D/g, ''); if (v.length < 5 || v.length > 9) return false; v = v.padStart(9, '0');
    let sum = 0; for (let i = 0; i < 9; i++) { let n = Number(v[i]) * (i % 2 === 0 ? 1 : 2); if (n > 9) n -= 9; sum += n; }
    return sum % 10 === 0;
}
function renderTaxConn() {
    const st = appState.settings, exempt = vatModeFor(st) !== 'dealer', thr = allocThreshold(todayStr());
    $('tc-noalloc').checked = appState.taxConn.noAlloc; $('tc-noid').checked = appState.taxConn.noId;
    const box = $('tc-status');
    box.className = 'tc-st ' + (exempt ? 'ok' : 'warn');
    box.innerHTML = exempt
        ? '<i class="fa-solid fa-circle-check"></i> עוסק פטור אינו מנפיק חשבוניות מס, ולכן מספר הקצאה אינו נדרש.'
        : `<i class="fa-solid fa-triangle-exclamation"></i> מצב ידני – התוכנה אינה מחוברת ישירות לרשות המסים. סף מספר הקצאה כיום: ${thr.toLocaleString('he-IL')} ₪ לפני מע״מ.`;
    const missing = appState.documents.filter(d => ['invoice', 'invoice_receipt'].includes(d.kind) && !d.allocation && d.net > allocThreshold(d.date) && d.date >= '2024-01-01').length;
    const items = [
        [validIsraeliId(st.businessId), st.businessId ? (validIsraeliId(st.businessId) ? 'מספר העוסק / ח.פ תקין' : 'מספר העוסק / ח.פ נראה לא תקין – בדקו בהגדרות') : 'לא הוזן מספר עוסק / ח.פ בהגדרות'],
        [!!st.businessName, st.businessName ? 'שם העסק הוגדר' : 'לא הוגדר שם עסק'],
        [!missing, missing ? `${missing} חשבוניות מעל הסף ללא מספר הקצאה – ניתן להוסיף מרשימת המסמכים` : 'לכל החשבוניות מעל הסף יש מספר הקצאה']
    ];
    $('tc-checks').innerHTML = items.map(([ok, t]) => `<li><i class="fa-solid ${ok ? 'fa-circle-check y' : 'fa-circle-xmark n'}"></i> ${esc(t)}</li>`).join('');
}
function saveTaxConn() {
    appState.taxConn = { noAlloc: $('tc-noalloc').checked, noId: $('tc-noid').checked };
    if (saveState()) toast('ההגדרות נשמרו');
}
function showScreen(id) {
    document.querySelectorAll('.sidebar-item').forEach(i => i.classList.toggle('active', i.dataset.target === id));
    document.querySelectorAll('.screen').forEach(s => {
        s.classList.toggle('active', s.id === id);
        s.classList.toggle('print-target', s.id === id);
    });
    if (id === 'dashboard-screen') renderChart();
    if (id === 'taxconn-screen') renderTaxConn();
    if (id === 'calendar-screen') renderCalendar();
    if (id === 'journal-screen') { ajRenderAll(); renderJournal(); }
}

scInitUI();
$('tc-noalloc').addEventListener('change', saveTaxConn); $('tc-noid').addEventListener('change', saveTaxConn);
$('cl-prev').addEventListener('click', () => clShift(-1)); $('cl-next').addEventListener('click', () => clShift(1));
$('cl-today').addEventListener('click', () => { const n = parts(todayStr()); CL.y = n.y; CL.m = n.m; CL.sel = todayStr(); renderCalendar(); });
$('cl-days').addEventListener('click', e => { const c = e.target.closest('[data-d]'); if (c) { CL.sel = c.dataset.d; renderCalendar(); } });
document.querySelectorAll('[data-clf]').forEach(b => b.addEventListener('click', () => { CL.filter = b.dataset.clf; renderTasks(); }));
$('cl-form').addEventListener('submit', e => {
    e.preventDefault(); const title = $('cl-title-in').value.trim(), date = $('cl-date-in').value; if (!title || !date) return;
    appState.tasks.push({ id: uid(), title, date, pri: $('cl-pri-in').value, notes: $('cl-notes-in').value.trim(), done: false });
    if (saveState()) { $('cl-title-in').value = ''; $('cl-notes-in').value = ''; CL.sel = date; const p = parts(date); CL.y = p.y; CL.m = p.m; renderCalendar(); }
});
$('cl-tasks').addEventListener('click', e => {
    const del = e.target.closest('[data-tdel]'), dn = e.target.closest('[data-tdone]');
    if (del) { appState.tasks = appState.tasks.filter(t => t.id !== del.dataset.tdel); saveState(); renderCalendar(); }
    else if (dn) { const t = appState.tasks.find(x => x.id === dn.dataset.tdone); if (t) { t.done = dn.checked; saveState(); renderCalendar(); } }
});
document.querySelectorAll('.sidebar-item').forEach(item => item.addEventListener('click', () => showScreen(item.dataset.target)));

/* transactions */
$('transaction-form').addEventListener('submit', submitTransaction);
$('tx-cancel').addEventListener('click', resetTxForm);
['tx-amount', 'tx-vat-rate', 'tx-alloc', 'tx-date'].forEach(id => $(id).addEventListener('input', updatePreview));
['tx-type', 'tx-status'].forEach(id => $(id).addEventListener('change', updateTxFormUI));
['search-transactions', 'filter-type', 'filter-status', 'filter-from', 'filter-to'].forEach(id => $(id).addEventListener('input', renderTransactions));
document.querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', () => {
    const key = th.dataset.sort;
    sortState = { key, dir: sortState.key === key && sortState.dir === 'desc' ? 'asc' : 'desc' };
    renderTransactions();
}));
$('transactions-body').addEventListener('dblclick', e => {
    if (e.target.closest('button, a, input, select')) return;
    const tr = e.target.closest('tr[data-id]');
    if (tr) startEdit(tr.dataset.id);
});
$('transactions-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'edit') startEdit(btn.dataset.id);
    if (btn.dataset.action === 'delete') deleteTransaction(btn.dataset.id);
    if (btn.dataset.action === 'lock') setTxLock(btn.dataset.id, true);
    if (btn.dataset.action === 'unlock') setTxLock(btn.dataset.id, false);
});

/* documents */
$('doc-form').addEventListener('submit', submitDoc);
$('doc-reset').addEventListener('click', resetDocForm);
$('doc-kind').addEventListener('change', () => { delete $('doc-pay').dataset.touched; updateDocFormUI(); });
$('doc-link').addEventListener('change', () => { delete $('doc-pay').dataset.touched; updateDocFormUI(); });
$('doc-pay').addEventListener('input', () => { $('doc-pay').dataset.touched = '1'; updateDocTotals(); });
['doc-vat-rate', 'doc-date'].forEach(id => $(id).addEventListener('input', updateDocTotals));
$('doc-add-item').addEventListener('click', () => addItemRow());
$('doc-items').addEventListener('input', e => {
    if (e.target.classList.contains('it-desc')) {
        const row = e.target.closest('.item-row');
        const p = appState.products.find(x => x.name === e.target.value);
        if (p) { row.dataset.pid = p.id; row.querySelector('.it-price').value = p.price; }
        else delete row.dataset.pid;
    }
    updateDocTotals();
});
$('doc-items').addEventListener('click', e => {
    if (e.target.closest('.it-del')) {
        e.target.closest('.item-row').remove();
        if (!$('doc-items').children.length) addItemRow();
        updateDocTotals();
    }
});
['doc-search', 'doc-filter-kind'].forEach(id => $(id).addEventListener('input', renderDocuments));
$('docs-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'view-doc') viewDoc(id);
    if (btn.dataset.action === 'convert-quote') convertQuote(id);
    if (btn.dataset.action === 'credit-doc') creditFromDoc(id);
    if (btn.dataset.action === 'alloc-doc') openAllocModal(id);
});

/* collections */
$('col-kind').addEventListener('change', renderCollections);
$('collections-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === 'pay') openPaymentModal(id);
    if (btn.dataset.action === 'remind-copy') remind(id, false);
    if (btn.dataset.action === 'remind-wa') remind(id, true);
    if (btn.dataset.action === 'edit-tx') startEdit(id);
});

/* inventory */
$('product-form').addEventListener('submit', submitProduct);
$('p-kind').addEventListener('change', updateProductFormUI);
$('p-cancel').addEventListener('click', resetProductForm);
$('p-search').addEventListener('input', renderInventory);
$('products-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'adjust') openAdjustModal(btn.dataset.id);
    if (btn.dataset.action === 'edit-product') editProduct(btn.dataset.id);
    if (btn.dataset.action === 'del-product') deleteProduct(btn.dataset.id);
});

/* contacts, tax, settings */
$('contacts-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action="del-contact"]');
    if (btn) deleteContact(btn.dataset.name);
});
$('contact-form').addEventListener('submit', submitContact);
$('auth-form').addEventListener('submit', submitAuthPayment);
$('auth-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action="del-auth"]');
    if (!btn || !confirm('למחוק את התשלום?')) return;
    appState.authorityPayments = appState.authorityPayments.filter(p => p.id !== btn.dataset.id);
    saveState(); renderTax();
});
$('tax-year').addEventListener('change', renderTax);
$('settings-form').addEventListener('submit', submitSettings);
$('s-type').addEventListener('change', updateBusinessTypeSettings);
$('s-small-vat').addEventListener('change', updateBusinessTypeSettings);
$('s-amuta-vat').addEventListener('change', updateBusinessTypeSettings);
$('dash-period').addEventListener('change', updateDashboard);
$('vat-year').addEventListener('change', renderVatReport);
$('btn-export-csv').addEventListener('click', exportCSV);
$('btn-export-json').addEventListener('click', exportJSON);
$('btn-import-json').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', importJSON);
$('btn-clear').addEventListener('click', clearAllData);
$('btn-print').addEventListener('click', () => window.print());
document.addEventListener('click', e => {
    const cv = e.target.closest && e.target.closest('[data-f13csv]');
    if (cv) { const y = Number($('rpt-year').value) || parts(todayStr()).y; const rows = f13Collect(y).filter(r => r.val); downloadBlob('\ufeff' + ['קוד שדה,סעיף,עמודה,תיאור,סכום', ...rows.map(r => [r.code, r.sec, r.col === 'a' ? 'בן הזוג הרשום' : 'בן/בת הזוג', r.text, r.val].map(csvCell).join(','))].join('\r\n'), 'text/csv;charset=utf-8', `form1301-${y}.csv`); return; }
    const b = e.target.closest && e.target.closest('[data-f13save]'); if (!b) return;
    const y = $('rpt-year').value, o = { c: {}, t: {} };
    document.querySelectorAll('#modal-body [data-f13t]').forEach(i => { const v = String(i.value || '').trim(); if (v) o.t[i.dataset.f13t] = v.slice(0, 300); });
    document.querySelectorAll('#modal-body [data-f13]').forEach(i => { const v = Math.max(0, round2(num(i.value, 0))); if (v) o.c[i.dataset.f13] = v; });
    appState.f1301[y] = o; if (!saveState()) return;
    try { openModal(rpt1301()); } catch (er) { toast(er.message, true); }
});
document.querySelectorAll('[data-rpt]').forEach(b => b.addEventListener('click', () => { try { openModal(RPT_MAP[b.dataset.rpt]()); } catch (e) { toast(e.message || 'שגיאה בהפקת הדוח', true); } }));
document.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => exRun(b.dataset.ex)));
Object.keys(EX_ACCT_DEFAULT).forEach(k => $('ex-acct-' + k).addEventListener('change', exSaveAcct));
$('np-create').addEventListener('click', createFromForm);
$('np-demo').addEventListener('click', createDemo);
$('profiles-list').addEventListener('click', e => {
    const b = e.target.closest('button[data-pf]');
    if (!b) return;
    if (b.dataset.pf === 'switch') switchProfile(b.dataset.id);
    if (b.dataset.pf === 'delete') deleteProfile(b.dataset.id);
    if (b.dataset.pf === 'reset-demo') resetDemo();
});
$('uf-year').addEventListener('input', ufRefreshUI);
$('uf-zip').addEventListener('click', () => ufExport('zip'));
$('uf-ini').addEventListener('click', () => ufExport('ini'));
$('uf-bkmv').addEventListener('click', () => ufExport('bkmv'));
$('pr-year').addEventListener('input', renderPeriodic);
$('pr-period').addEventListener('input', renderPeriodic);
$('pr-print').addEventListener('click', () => window.print());
$('pr-form-vat').addEventListener('click', () => openModal(vatFormHtml()));
$('pr-form-adv').addEventListener('click', () => openModal(advFormHtml()));
$('pr-copy-vat').addEventListener('click', () => copyAmount(PR_LAST.vat, 'סכום מע״מ'));
$('pr-copy-adv').addEventListener('click', () => copyAmount(PR_LAST.adv, 'סכום מקדמה'));
['pr-rate', 'pr-wtax', 'pr-wbase'].forEach(id => $(id).addEventListener('change', savePeriodInputs));
$('rp-year').addEventListener('input', renderReports);
$('rp-print').addEventListener('click', () => window.print());
$('rp-opening').addEventListener('change', () => { appState.settings.openingCash = round2(num($('rp-opening').value, 0)); if (saveState()) renderReports(); });
['j-search', 'j-entity', 'j-action', 'j-from', 'j-to'].forEach(id => $(id).addEventListener('input', renderJournal));
$('j-reset').addEventListener('click', () => { ['j-search','j-entity','j-action','j-from','j-to'].forEach(id => { $(id).value = ''; }); renderJournal(); });
$('j-print').addEventListener('click', () => window.print());
$('j-csv').addEventListener('click', exportJournalCSV);

// Accounting journal UI events
$('aj-year').value = String(activeProfile().demoYear || appState.settings.demoYear || parts(todayStr()).y);
ajRenderAll();
$('aj-new').addEventListener('click', () => ajOpenEntry());
$('aj-import').addEventListener('click', () => $('aj-import-file').click());
$('settings-aj-import').addEventListener('click', () => $('aj-import-file').click());
$('aj-import-file').addEventListener('change', async () => { const f=$('aj-import-file').files && $('aj-import-file').files[0]; if(f) await ajImportFile(f); $('aj-import-file').value=''; });
$('aj-accounts').addEventListener('click', ajOpenAccounts);
$('aj-export').addEventListener('click', ajExportCurrentCSV);
$('aj-print').addEventListener('click', () => window.print());
$('aj-trial-csv').addEventListener('click', ajExportTrialCSV);
$('aj-ledger-csv').addEventListener('click', ajExportLedgerCSV);
$('aj-year').addEventListener('change', () => { let y=Math.max(2000,Math.min(2100,Math.round(num($('aj-year').value,parts(todayStr()).y))));$('aj-year').value=String(y);ajRenderAll(); });
['aj-search','aj-from','aj-to','aj-account-filter','aj-status-filter'].forEach(id => $(id).addEventListener(id==='aj-search'?'input':'change', ajRenderJournal));
['aj-ledger-account','aj-ledger-from','aj-ledger-to'].forEach(id => $(id).addEventListener('change', ajRenderLedger));
$('aj-reset').addEventListener('click', () => { ['aj-search','aj-from','aj-to'].forEach(id=>$(id).value='');$('aj-account-filter').value='';$('aj-status-filter').value='';ajRenderJournal(); });
document.querySelectorAll('[data-aj-tab]').forEach(b=>b.addEventListener('click',()=>ajSetTab(b.dataset.ajTab)));
$('aj-body').addEventListener('click', e => {
    const edit=e.target.closest('[data-aj-edit]'), dup=e.target.closest('[data-aj-duplicate]'), del=e.target.closest('[data-aj-delete]'), rev=e.target.closest('[data-aj-reverse]');
    if(edit){const en=appState.accountingEntries.find(x=>x.id===edit.dataset.ajEdit);if(en)ajOpenEntry(en);}
    else if(dup){const en=appState.accountingEntries.find(x=>x.id===dup.dataset.ajDuplicate);if(en)ajOpenEntry(en,true);}
    else if(del)ajDeleteEntry(del.dataset.ajDelete);
    else if(rev)ajReverseEntry(rev.dataset.ajReverse);
});
$('aj-body').addEventListener('dblclick', e => { const row=e.target.closest('tr'); if(!row)return;const btn=row.querySelector('[data-aj-edit]');if(btn)btn.click(); });
$('modal-body').addEventListener('click', e => {
    const btn=e.target.closest('button[data-aj-modal]'); if(!btn)return;
    const action=btn.dataset.ajModal;
    if(action==='cancel'){closeModal();$('modal-card').classList.remove('aj-wide');}
    else if(action==='add-line'){const body=$('aj-lines-body');const idx=body.querySelectorAll('tr').length;body.insertAdjacentHTML('beforeend',ajLineHtml({accountCode:'',memo:'',debit:0,credit:0},idx));ajUpdateModalTotals();}
    else if(action==='remove-line'){const tr=btn.closest('tr'),body=$('aj-lines-body');if(body.querySelectorAll('tr').length>2&&tr)tr.remove();Array.from(body.querySelectorAll('tr')).forEach((r,i)=>{r.querySelector('.aj-line-num').textContent=i+1;r.dataset.ajLine=i;r.querySelector('[data-aj-modal="remove-line"]').disabled=i<2;});ajUpdateModalTotals();}
    else if(action==='draft')ajSubmitEntry(false);
    else if(action==='post')ajSubmitEntry(true);
    else if(action==='account-reset')ajResetAccountForm();
});
$('modal-body').addEventListener('input', e => { if(e.target.matches('.aj-line-debit,.aj-line-credit')) ajUpdateModalTotals(); });
$('modal-body').addEventListener('change', e => { if(e.target.matches('.aj-line-account')) ajUpdateModalTotals(); });
$('modal-body').addEventListener('submit', e => { if(e.target.id==='aj-account-form'){e.preventDefault();ajSaveAccount(e.target);} });
$('modal-body').addEventListener('click', e => {
    const edit=e.target.closest('[data-aj-acc-edit]'),del=e.target.closest('[data-aj-acc-delete]');
    if(edit)ajEditAccount(edit.dataset.ajAccEdit);else if(del)ajDeleteAccount(del.dataset.ajAccDelete);
});

/* document design */
$('s-logo').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast('יש לבחור קובץ PNG, JPG או WEBP', true); e.target.value = ''; return; }
    if (f.size > 300 * 1024) { toast('הקובץ גדול מ-300KB', true); e.target.value = ''; return; }
    const r = new FileReader();
    r.onload = () => { pendingLogo = r.result; renderLogoPreview(); };
    r.readAsDataURL(f);
});
$('s-logo-remove').addEventListener('click', () => { pendingLogo = ''; $('s-logo').value = ''; renderLogoPreview(); });
$('s-preview-doc').addEventListener('click', previewDocDesign);

/* modal */
$('modal-close').addEventListener('click', closeModal);
$('modal').addEventListener('click', e => { if (e.target === $('modal')) closeModal(); });
$('modal-body').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'print-doc') printDoc();
    if (btn.dataset.action === 'close-modal') closeModal();
    if (btn.dataset.action === 'alloc-doc') openAllocModal(btn.dataset.id);
});
$('modal-body').addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'alloc-form') submitAlloc(e.target);
    if (e.target.id === 'pay-form') submitPayment(e.target);
    if (e.target.id === 'adjust-form') submitAdjust(e.target);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
window.addEventListener('afterprint', () => document.body.classList.remove('print-doc'));

/* =========================================================
   OTA UPDATES (מסך הגדרות)
   ========================================================= */
function initUpdates() {
    const ota = window.PinkaslyOTA;
    if (!ota) { $('ota-card').style.display = 'none'; return; }
    $('ota-version').textContent = ota.version;
    $('ota-offline').style.display = ota.offline ? '' : 'none';
    $('ota-check').addEventListener('click', checkForUpdates);
    $('ota-snapshot').addEventListener('click', downloadPreUpdateBackup);
    if (ota.offline) toast('המערכת פועלת במצב לא מקוון');
    if (ota.notice) toast(ota.notice, true);
}
async function checkForUpdates() {
    const btn = $('ota-check'), out = $('ota-result');
    btn.disabled = true; out.textContent = 'בודק...';
    try {
        const r = await window.PinkaslyOTA.check();
        $('ota-offline').style.display = r.status === 'offline' ? '' : 'none';
        if (r.status === 'offline') out.textContent = 'לא ניתן להתחבר לשרת העדכונים. נסו שוב כשיש חיבור לאינטרנט.';
        else if (r.status === 'latest') { out.textContent = 'המערכת מעודכנת לגרסה האחרונה'; toast(out.textContent); }
        else if (r.status === 'bad') out.textContent = `גרסה ${r.manifest.latestVersion} נכשלה בעלייה ולכן לא הותקנה. נשארתם בגרסה הקודמת.`;
        else { out.textContent = `זמינה גרסה ${r.manifest.latestVersion}`; showUpdateModal(r.manifest); }
    } finally { btn.disabled = false; }
}
function showUpdateModal(m) {
    const force = m.forceUpdate === true;
    openModal(`<h2>גרסה חדשה: ${esc(m.latestVersion)}</h2>
        <p class="hint">${esc(m.releaseDate || '')}</p>
        <p style="white-space:pre-line;margin:.8rem 0">${esc(m.changelog || '')}</p>
        ${force ? '<p><strong>זהו עדכון חובה.</strong></p>' : ''}
        <div class="btn-row"><button class="btn btn-primary" type="button" id="ota-apply">עדכן כעת</button></div>`, true);
    $('modal').dataset.locked = force ? '1' : '';
    $('modal-close').style.display = force ? 'none' : '';
    $('ota-apply').addEventListener('click', () => {
        if (!saveState()) return;
        window.PinkaslyOTA.apply();
    });
}
async function downloadPreUpdateBackup() {
    const snap = await window.PinkaslyOTA.latestSnapshot();
    const data = snap && snap.data[STORAGE_KEY];
    if (!data) { toast('עדיין לא נשמר גיבוי לפני עדכון עבור העסק הזה', true); return; }
    downloadBlob(data, 'application/json', `pinkasly_before_update_${snap.toVersion}.json`);
}

/* =========================================================
   INIT
   ========================================================= */
loadData();
if (activeProfile().demo) $('dash-period').value = 'demo-year';
fillSelect('tx-category', CATEGORIES);
fillSelect('tx-method', PAY_METHODS);
loadSettingsForm();
$('tx-date').value = todayStr();
$('doc-date').value = todayStr();
$('a-date').value = todayStr();
$('current-date').textContent = new Date().toLocaleDateString('he-IL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
document.querySelector('.screen.active').classList.add('print-target');
updateProductFormUI();
refreshAll();
$('btn-pick-folder').addEventListener('click', pickBackupFolder);
$('btn-backup-now').addEventListener('click', async () => { const ok = await runAutoBackup(true); toast(ok ? 'הגיבוי נשמר בתיקייה' : 'הגיבוי נכשל', !ok); });
$('btn-unlink-folder').addEventListener('click', unlinkBackupFolder);
initAutoBackup();
initBusinessLauncher();
initUpdates();
window.__PINKASLY_BOOTED__ = true; // חייב להישאר השורה האחרונה: ה-Loader מזהה לפיה עלייה תקינה
