'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { CampusExplorer } from '@/components/campus-explorer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { billReserve, splitShares, type PlannerItem } from '@/lib/student-planner';
import { CalendarClock, Users, Plus, Check, Download, Trash2 } from 'lucide-react';
import * as XLSX from 'xlsx';
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n / 100);
type Data = { transactions: { amountPaise: number; type: string; category: string; occurredOn: string; description?: string; paymentMethod?: string; account?: string }[]; goals: { name: string; targetPaise: number; currentPaise: number; deadline: string }[]; accounts: { name: string; type: string; balancePaise: number }[]; budgets: { monthlyLimitPaise: number }[] };
const dateNow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export function StudentUpgrades({ data, userKey, onRefresh, onNavigate, view }: { data: Data; userKey: string; onRefresh: () => Promise<void>; onNavigate: (v: any) => void; view: string }) {
    const [items, setItems] = useState<PlannerItem[]>([]), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [today, setToday] = useState(dateNow);
    const load = async () => { try { const r = await fetch('/api/planner', { cache: 'no-store' }); if (!r.ok) throw new Error('Planner unavailable. Retry to include bills in your allowance.'); setItems(await r.json()); setLoaded(true); setError(''); } catch (e) { setLoaded(false); setError((e as Error).message); } };
    useEffect(() => { if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => { }); void load(); const timer = setInterval(() => setToday(dateNow()), 60000); return () => clearInterval(timer); }, [userKey]);
    const mutate = async (payload: Record<string, unknown>) => { setBusy(true); setError(''); try { const r = await fetch('/api/planner', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }); const result = await r.json() as { error?: string }; if (!r.ok) throw new Error(result.error || 'Unable to save.'); await load(); await onRefresh(); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); } };
    const current = data.transactions.filter(t => t.occurredOn.startsWith(today.slice(0, 7)) && t.occurredOn <= today);
    const expense = current.filter(t => t.type === 'expense').reduce((s, t) => s + t.amountPaise, 0);
    const saved = current.filter(t => t.type === 'savings').reduce((s, t) => s + t.amountPaise, 0);
    const income = current.filter(t => t.type === 'income').reduce((s, t) => s + t.amountPaise, 0);
    const lastDay = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate(), days = lastDay - Number(today.slice(-2)) + 1;
    const reserved = billReserve(items, today);
    const goalPlan = data.goals.reduce((s, g) => { const months = Math.max(1, (Number(g.deadline.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(g.deadline.slice(5, 7)) - Number(today.slice(5, 7)) + 1); return s + Math.ceil(Math.max(0, g.targetPaise - g.currentPaise) / months); }, 0);
    const budget = data.budgets.reduce((s, b) => s + b.monthlyLimitPaise, 0);
    const available = Math.max(0, Math.min(income - expense - saved, budget ? budget - expense : Infinity) - reserved - goalPlan);
    const due = items.filter(x => x.kind === 'bill').sort((a, b) => a.due.localeCompare(b.due));
    const previous = new Date(today + 'T12:00:00Z'); previous.setUTCDate(1); previous.setUTCMonth(previous.getUTCMonth() - 1); const previousMonth = previous.toISOString().slice(0, 7);
    const previousWindow = data.transactions.filter(t => t.type === 'expense' && t.occurredOn.startsWith(previousMonth) && Number(t.occurredOn.slice(-2)) <= Number(today.slice(-2)));
    const cat = [...new Set([...current.filter(t => t.type === 'expense'), ...previousWindow].map(t => t.category))];
    const insights = cat.map(category => { const now = current.filter(t => t.type === 'expense' && t.category === category).reduce((s, t) => s + t.amountPaise, 0); const before = previousWindow.filter(t => t.category === category).reduce((s, t) => s + t.amountPaise, 0); return { category, delta: now - before, before }; }).filter(x => x.delta !== 0 || x.before > 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);
    if (!['overview', 'toolkit', 'reports', 'settings'].includes(view)) return null;
    return <section className="student-upgrades" aria-label="Student daily planner">
        {error && <div role="alert" className="upgrade-error">{error} <Button variant="outline" onClick={() => void load()}>Retry</Button></div>}
        {view === 'overview' && <>
            <div className="daily-grid"><div className="upgrade-card daily-allowance"><p className="spatial-kicker">SAFE TO SPEND TODAY</p><h2>{loaded ? money(Math.floor(available / days)) : '—'}<small> / day</small></h2><p>{days} days left this month · based on logged income</p><details><summary>How your allowance is calculated</summary><p>Income minus expenses and savings, capped by your remaining budget. Then reserve {money(reserved)} for unpaid bills through month-end and {money(goalPlan)} toward unfinished savings goals. Divide the remainder by {days} days. Unlogged income and account balances are excluded.</p></details><ExcelSyncButton data={data} /></div><QuickExpense accounts={data.accounts} userKey={userKey} onRefresh={onRefresh} /></div>
            <CampusExplorer onNavigate={onNavigate} />
            {due.length > 0 && <div className="bill-reminder"><CalendarClock /><span>{due.filter(b => b.due <= today).length || due.length} {due.some(b => b.due <= today) ? 'bill(s) due or overdue' : 'upcoming bill(s)'} · Next: {due[0].name}, {money(due[0].amountPaise)} on {due[0].due}</span><Button variant="outline" onClick={() => onNavigate('toolkit')}>Review bills</Button></div>}
        </>}
        {(view === 'overview' || view === 'reports') && <div className="upgrade-card"><h2>Changes in your spending</h2><p>Compared with the same dates last month.</p><div className="insight-chips">{insights.length ? insights.map(x => <div key={x.category}><strong>{x.category}</strong><span>{x.before === 0 ? `${money(x.delta)} spent; no previous spending recorded` : `${money(Math.abs(x.delta))} ${x.delta >= 0 ? 'more' : 'less'} than last month`}</span></div>) : <p>Add expenses to see category comparisons.</p>}</div></div>}
        {view === 'toolkit' && <div className="daily-grid">
            <div className="upgrade-card"><h2><CalendarClock /> Recurring bills</h2><p>Reminders appear here and on Overview. Mark paid only after paying; this records an expense.</p><form className="upgrade-form" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; const values = Object.fromEntries(new FormData(form)); if (await mutate({ action: 'create', kind: 'bill', ...values })) form.reset(); }}>
                <label>Bill name<Input name="name" required maxLength={120} placeholder="Hostel rent or Spotify" /></label><label>Amount (₹)<Input name="amount" required type="number" min="0.01" step="0.01" /></label><label>Next due<Input name="due" required type="date" defaultValue={today} /></label><label>Repeats<NativeSelect name="frequency"><NativeSelectOption value="monthly">Monthly</NativeSelectOption><NativeSelectOption value="weekly">Weekly</NativeSelectOption><NativeSelectOption value="yearly">Yearly</NativeSelectOption></NativeSelect></label><label>Category<Input name="category" list="category-options" defaultValue="Subscriptions" required /></label><label>Account<Input name="account" list="account-options" defaultValue="Bank account" required /></label><Button disabled={busy || !loaded}><Plus />Save recurring bill</Button></form>
                <div className="planner-list">{due.length ? due.map(b => <article key={b.id}><div><strong>{b.name} · {money(b.amountPaise)}</strong><p>{b.due <= today ? 'Due / overdue' : 'Next due'} {b.due} · {b.frequency}</p></div><div className="planner-actions"><Button disabled={busy} onClick={() => void mutate({ action: 'pay', id: b.id, due: b.due })}><Check />Mark paid</Button><Button variant="ghost" disabled={busy} aria-label={'Remove ' + b.name} onClick={() => { if (confirm('Remove this recurring schedule? Existing expenses stay saved.')) void mutate({ action: 'delete', id: b.id }); }}><Trash2 /></Button></div></article>) : <p>No recurring bills yet.</p>}</div></div>
            <div className="upgrade-card"><h2><Users /> Roommate balances</h2><p>A private record of shared costs. Shares are split equally; this does not send money or add personal expenses.</p><form className="upgrade-form" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; if (await mutate({ action: 'create', kind: 'split', ...Object.fromEntries(new FormData(form)) })) form.reset(); }}><label>Shared expense<Input name="name" required placeholder="Groceries" /></label><label>Total (₹)<Input name="amount" required type="number" min="0.01" step="0.01" /></label><label>People, separated by commas<Input name="people" required placeholder="Me, Aarav, Riya" /></label><label>Paid by (one of those names)<Input name="payer" required placeholder="Me" /></label><Button disabled={busy || !loaded}><Plus />Save split</Button></form><div className="planner-list">{items.filter(x => x.kind === 'split').map(item => <article key={item.id} className="split-record"><strong>{item.name} · {money(item.amountPaise)}</strong>{splitShares(item).filter(x => x.person !== item.payer).map(share => <div className="share-row" key={share.person}><span>{share.person} owes {item.payer} <strong>{money(share.amountPaise)}</strong></span><Button variant="outline" disabled={busy || share.paid} onClick={() => void mutate({ action: 'settle', id: item.id, person: share.person })}>{share.paid ? 'Settled' : 'Mark settled'}</Button></div>)}<Button variant="ghost" disabled={busy} onClick={() => { if (confirm('Delete this shared expense record?')) void mutate({ action: 'delete', id: item.id }); }}>Remove split</Button></article>)}{!items.some(x => x.kind === 'split') && <p>No shared expenses yet.</p>}</div></div>
        </div>}
        {view === 'settings' && <InstallApp />}
    </section>;
}

function normalizeDraft(raw: unknown) {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    return {
        description: String(obj.description ?? ''),
        amount: String(obj.amount ?? ''),
        category: String(obj.category ?? '') || 'Food',
        account: String(obj.account ?? '') || 'UPI wallet',
    };
}

function QuickExpense({ accounts, userKey, onRefresh }: { accounts: Data['accounts']; userKey: string; onRefresh: () => Promise<void> }) {
    const [offlineDraft, setOfflineDraft] = useState(false);
    const [draft, setDraft] = useState({ description: '', amount: '', category: 'Food', account: 'UPI wallet' }), [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
    const key = 'campus-expense-draft:' + userKey;
    useEffect(() => { try { setOfflineDraft(Boolean(localStorage.getItem('campus-offline-draft'))); const saved = localStorage.getItem(key); const parsed = saved ? normalizeDraft(JSON.parse(saved)) : null; if (parsed) setDraft(parsed); } catch { } }, [key]);
    const update = (field: string, value: string) => { const next = { ...draft, [field]: value }; setDraft(next); try { localStorage.setItem(key, JSON.stringify(next)); setStatus('Draft saved on this device.'); } catch { setStatus('Device storage unavailable. Keep this page open to retain your draft.'); } };
    const submit = async (e: FormEvent) => { e.preventDefault(); if (!navigator.onLine) { setStatus('You are offline. Your draft stays on this device; submit it when connected.'); return; } setBusy(true); try { const r = await fetch('/api/finance', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'transaction', ...draft, type: 'expense', occurredOn: dateNow(), paymentMethod: draft.account === 'Cash' ? 'Cash' : 'UPI' }) }); const result = await r.json() as { error?: string }; if (!r.ok) throw new Error(result.error || 'Could not save.'); setDraft({ ...draft, description: '', amount: '' }); try { localStorage.removeItem(key); } catch { } await onRefresh(); setStatus('Expense saved.'); window.dispatchEvent(new Event('campus-celebrate')); } catch (e) { setStatus((e as Error).message + ' Your draft is still here.'); } finally { setBusy(false); } };
    return <div className="upgrade-card"><h2>Quick expense</h2>{offlineDraft && <Button variant="outline" onClick={() => { try { const pending = normalizeDraft(JSON.parse(localStorage.getItem('campus-offline-draft') || 'null')); if (pending) { setDraft(pending); localStorage.setItem(key, JSON.stringify(pending)); localStorage.removeItem('campus-offline-draft'); setOfflineDraft(false); setStatus('Offline draft recovered. Review and submit to this workspace.'); } } catch { setStatus('Could not recover this draft.'); } }}>Recover offline draft</Button>}<form className="upgrade-form" onSubmit={submit}><label>What was it?<Input required value={draft.description} onChange={e => update('description', e.target.value)} placeholder="Canteen lunch" /></label><label>Amount (₹)<Input required type="number" min="0.01" step="0.01" value={draft.amount} onChange={e => update('amount', e.target.value)} /></label><label>Category<Input required list="category-options" value={draft.category} onChange={e => update('category', e.target.value)} /></label><label>Account<Input required list="quick-accounts" value={draft.account} onChange={e => update('account', e.target.value)} /></label><datalist id="quick-accounts">{accounts.map(a => <option key={a.name}>{a.name}</option>)}</datalist><Button disabled={busy}><Plus />{busy ? 'Saving…' : 'Add expense'}</Button></form><p role="status">{status || 'A draft stays on this device if your connection drops.'}</p></div>;
}
function InstallApp() {
    const [install, setInstall] = useState<any>(null), [status, setStatus] = useState('Use your browser menu → Install app or Add to Home Screen.');
    useEffect(() => { const handler = (e: Event) => { e.preventDefault(); setInstall(e); }; window.addEventListener('beforeinstallprompt', handler); return () => window.removeEventListener('beforeinstallprompt', handler); }, []);
    return <div className="upgrade-card"><h2>Campus Cash on your phone</h2><p>{status}</p>{install && <Button onClick={async () => { await install.prompt(); const choice = await install.userChoice; setStatus(choice.outcome === 'accepted' ? 'Installation requested.' : 'You can install later from your browser menu.'); setInstall(null); }}><Download />Install Campus Cash</Button>}<p>Offline mode lets you keep an expense draft. Reconnect and sign in to save it to your workspace.</p></div>;
}

function ExcelSyncButton({ data }: { data: Data }) {
 const [status, setStatus] = useState('');
 const download = async () => { setStatus('Filling workbook…'); try { const response = await fetch('/College_Student_Budget_and_Finance_Dashboard.xlsx'); if (!response.ok) throw new Error('Template unavailable.'); const book = XLSX.read(await response.arrayBuffer(), { type: 'array', cellStyles: true }); const sheet = book.Sheets['QUICK ENTRY']; if (!sheet) throw new Error('Template QUICK ENTRY sheet is missing.');
  for (let row = 8; row <= 1007; row++) for (const col of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I', 'L', 'O']) delete sheet[`${col}${row}`];
  data.transactions.slice(0, 1000).forEach((item, index) => { const row = 8 + index; const values: Record<string, string | number> = { A: 'Yes', B: item.occurredOn, C: item.type === 'income' ? 'Income' : item.type === 'savings' ? 'Savings Transfer' : 'Expense', D: item.description ?? '', E: item.amountPaise / 100, F: item.paymentMethod ?? '', G: item.category, I: item.category, L: item.account ?? '', O: 'Paid' }; Object.entries(values).forEach(([col, value]) => { sheet[`${col}${row}`] = { t: typeof value === 'number' ? 'n' : 's', v: value }; }); });
  XLSX.writeFile(book, 'Campus-Cash-Finance-Dashboard.xlsx'); setStatus(`${Math.min(data.transactions.length, 1000)} saved transactions exported.`); } catch (error) { setStatus(error instanceof Error ? error.message : 'Workbook export failed.'); } };
 return <div className="mt-4 flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => void download()}><Download />Fill Excel workbook</Button><span className="text-xs text-[#b3cbbf]">Downloads the attached template with your saved transactions.</span>{status && <span role="status" className="text-xs text-[#eac491]">{status}</span>}</div>;
}
