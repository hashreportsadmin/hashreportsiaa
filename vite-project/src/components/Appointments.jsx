import React from 'react';
import { dbCreateObject, dbListObjects, dbListObjectsByField, dbUpdateObject } from '../utils/db';
import { playSound } from '../utils/sounds';
import { decodeEntities } from '../utils/formatters';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = s => s.split('-').reverse().join('/');
const ampm = t => Number(t.slice(0, 2)) < 12 ? 'AM' : 'PM';
const STYLE = {
    Pending: 'bg-amber-100 text-amber-700 border-amber-300',
    Approved: 'bg-blue-100 text-blue-700 border-blue-300',
    Settled: 'bg-green-100 text-green-700 border-green-300'
};
const Badge = ({ s }) => <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${STYLE[s]}`}>{s}</span>;

const Wheel = ({ count, value, onChange, label }) => {
    const ref = React.useRef(null);
    React.useEffect(() => {
        if (Math.round(ref.current.scrollTop / 40) !== value) ref.current.scrollTop = value * 40;
    }, [value]);
    return (
        <div ref={ref} aria-label={label} onScroll={e => {
            const i = Math.min(count - 1, Math.round(e.target.scrollTop / 40));
            if (i !== value) onChange(i);
        }} className="h-[120px] w-16 overflow-y-auto snap-y snap-mandatory py-10 [scrollbar-width:none]">
            {Array.from({ length: count }, (_, i) => (
                <button key={i} onClick={() => onChange(i)} className={`block w-full h-10 snap-center rounded-lg tabular-nums ${i === value ? 'bg-blue-600 text-white text-xl font-extrabold' : 'text-gray-400'}`}>{pad(i)}</button>
            ))}
        </div>
    );
};

const Calendar = ({ value, onPick }) => {
    const today = new Date();
    const [month, setMonth] = React.useState(new Date(today.getFullYear(), today.getMonth(), 1));
    const y = month.getFullYear(), m = month.getMonth();
    const isFirst = y === today.getFullYear() && m === today.getMonth();
    const blanks = (month.getDay() + 6) % 7;
    return (
        <div className="rounded-2xl border border-blue-100 overflow-hidden shadow-lg">
            <div className="bg-[#0B132B] text-white flex items-center justify-between px-3 py-2">
                <button disabled={isFirst} onClick={() => setMonth(new Date(y, m - 1, 1))} aria-label="Previous month" className="w-8 h-8 rounded-lg bg-white/10 disabled:opacity-25">‹</button>
                <span className="font-bold text-sm">{month.toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</span>
                <button onClick={() => setMonth(new Date(y, m + 1, 1))} aria-label="Next month" className="w-8 h-8 rounded-lg bg-white/10">›</button>
            </div>
            <div className="grid grid-cols-7 gap-1 p-2 text-center text-xs">
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <span key={d} className="font-bold text-blue-600 py-1">{d}</span>)}
                {Array.from({ length: blanks }, (_, i) => <span key={'b' + i} />)}
                {Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
                    const d = iso(new Date(y, m, i + 1));
                    return <button key={d} disabled={d < iso(today)} onClick={() => onPick(d)} className={`h-8 rounded-full font-semibold disabled:text-gray-300 ${d === value ? 'bg-blue-600 text-white shadow-md' : d === iso(today) ? 'ring-2 ring-blue-500 text-blue-700' : 'text-gray-700 enabled:hover:bg-blue-50'}`}>{i + 1}</button>;
                })}
            </div>
        </div>
    );
};

export const BookingModal = ({ user, onClose }) => {
    const [tab, setTab] = React.useState('book');
    const [list, setList] = React.useState(null);
    const [date, setDate] = React.useState('');
    const [time, setTime] = React.useState('');
    const [open, setOpen] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [done, setDone] = React.useState(false);
    const [error, setError] = React.useState('');

    React.useEffect(() => {
        dbListObjectsByField('appointment', 'regNumber', user.regNumber, 100, true).then(r => {
            setList(r.items);
            if (r.items.some(a => a.objectData.status !== 'Settled')) setTab('mine');
        }).catch(() => { setList([]); setError('Could not load your appointments. Check your connection and reopen.'); });
    }, []);

    const [h, min] = (time || '09:00').split(':').map(Number);
    const past = date && time && new Date(`${date}T${time}`) <= new Date();
    const ready = date && time && !past && !busy && list;

    const book = async () => {
        if (!ready || new Date(`${date}T${time}`) <= new Date()) return;
        setBusy(true); setError('');
        try {
            const saved = await dbCreateObject('appointment', { regNumber: user.regNumber, fullName: user.fullName, phone: user.phone || user.phoneNumber || '', date, time, status: 'Pending' });
            setList(l => [saved, ...l]);
            setDone(true); playSound('success');
            setTimeout(() => { setDone(false); setTab('mine'); setDate(''); setTime(''); setOpen(''); setBusy(false); }, 2400);
        } catch (e) {
            playSound('error'); setBusy(false); setError('Booking was not saved. Please try again.');
        }
    };

    const field = (key, icon, text, placeholder) => (
        <button onClick={() => { setOpen(open === key ? '' : key); if (key === 'time' && !time) setTime('09:00'); }} className={`w-full flex items-center gap-3 p-3.5 rounded-xl border-2 text-left ${open === key ? 'border-blue-600 bg-blue-50' : 'border-gray-200'}`}>
            <div className={`${icon} text-xl text-blue-600`}></div>
            <span className={text ? 'font-bold text-gray-900' : 'text-gray-400'}>{text || placeholder}</span>
        </button>
    );

    return (
        <div className="fixed inset-0 z-[160] bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in">
            <div role="dialog" aria-modal="true" className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden animate-fade-in-up">
                <div className="bg-gradient-to-br from-[#0B132B] to-blue-700 p-4">
                    <div className="flex justify-between items-center mb-3 text-white">
                        <h2 className="text-lg font-extrabold">Appointments</h2>
                        <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg bg-white/10"><div className="icon-x"></div></button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 bg-white/10 rounded-xl p-1">
                        {[['book', 'Book Appointment'], ['mine', 'My Appointments']].map(([k, l]) => (
                            <button key={k} onClick={() => setTab(k)} className={`py-2 rounded-lg text-xs font-bold ${tab === k ? 'bg-white text-blue-700 shadow' : 'text-white/80'}`}>{l}</button>
                        ))}
                    </div>
                </div>
                <div className="p-4 overflow-y-auto space-y-3">
                    {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                    {tab === 'book' ? <>
                        {field('date', 'icon-calendar', date && dmy(date), 'DD/MM/YYYY')}
                        {open === 'date' && <Calendar value={date} onPick={d => { setDate(d); setOpen(''); }} />}
                        {field('time', 'icon-clock', time && `${time} ${ampm(time)}`, 'Choose time')}
                        {open === 'time' && (
                            <div className="flex items-center justify-center gap-2 rounded-2xl border border-blue-100 shadow-lg p-3">
                                <Wheel label="Hour" count={24} value={h} onChange={v => setTime(`${pad(v)}:${pad(min)}`)} />
                                <b className="text-2xl text-blue-600">:</b>
                                <Wheel label="Minute" count={60} value={min} onChange={v => setTime(`${pad(h)}:${pad(v)}`)} />
                                <div className="flex flex-col gap-2 ml-3">
                                    {['AM', 'PM'].map(p => <button key={p} onClick={() => setTime(`${pad(h % 12 + (p === 'PM' ? 12 : 0))}:${pad(min)}`)} className={`px-4 py-2 rounded-lg text-sm font-bold ${(h < 12 ? 'AM' : 'PM') === p ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500'}`}>{p}</button>)}
                                </div>
                            </div>
                        )}
                        {past && <p className="text-sm font-semibold text-red-600">That time has passed. Choose a later time.</p>}
                        <button onClick={book} disabled={!ready} className="w-full py-3.5 rounded-xl font-extrabold text-white bg-blue-600 shadow-lg shadow-blue-600/30 disabled:bg-gray-300 disabled:shadow-none">{busy ? 'BOOKING…' : 'BOOK NOW'}</button>
                    </> : !list ? <div className="icon-loader animate-spin text-2xl text-blue-600 mx-auto w-fit py-6"></div>
                        : !list.length ? <p className="text-center text-gray-500 text-sm py-8">No appointments yet. Book one in the first tab.</p>
                        : list.map(a => (
                            <div key={a.objectId} className={`flex items-center gap-3 p-3 rounded-2xl border ${STYLE[a.objectData.status]} bg-opacity-30`}>
                                <div className="w-14 h-14 rounded-xl bg-white flex flex-col items-center justify-center shadow-sm">
                                    <b className="text-xl leading-none text-gray-900">{a.objectData.date.slice(8)}</b>
                                    <span className="text-[10px] font-bold text-blue-600">{new Date(a.objectData.date + 'T00:00').toLocaleString('en-GB', { month: 'short' })}</span>
                                </div>
                                <div className="flex-1">
                                    <p className="font-bold text-sm text-gray-900">{dmy(a.objectData.date)}</p>
                                    <p className="text-xs text-gray-600">{a.objectData.time} {ampm(a.objectData.time)}</p>
                                </div>
                                <Badge s={a.objectData.status} />
                            </div>
                        ))}
                </div>
            </div>
            {done && (
                <div className="fixed inset-0 z-[170] bg-black/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[16rem] px-6 py-7 flex flex-col items-center text-center animate-fade-in-up">
                        <svg className="success-circle w-20 h-20 mb-4" viewBox="0 0 80 80" aria-hidden="true">
                            <circle cx="40" cy="40" r="38" fill="#22c55e" />
                            <path className="success-tick" d="M24 41 L35 52 L57 29" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <p className="text-sm font-bold text-gray-900">Your appointment was booked successfully</p>
                    </div>
                </div>
            )}
        </div>
    );
};

export const AdminAppointments = ({ query }) => {
    const [rows, setRows] = React.useState(null);
    const [error, setError] = React.useState('');
    const [busy, setBusy] = React.useState('');
    const load = () => dbListObjects('appointment', 1000, true).then(r => { setRows(r.items); setError(''); }).catch(() => setError('Could not load appointments.'));
    React.useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
    const setStatus = async (a, status) => {
        setBusy(a.objectId);
        try {
            const u = await dbUpdateObject('appointment', a.objectId, { ...a.objectData, status });
            setRows(r => r.map(x => x.objectId === a.objectId ? u : x));
        } catch (e) { playSound('error'); setError('Status was not saved. Please try again.'); }
        setBusy('');
    };
    const shown = (rows || []).filter(a => Object.values(a.objectData).join(' ').toLowerCase().includes((query || '').toLowerCase()));
    const btn = on => `px-3 py-1.5 rounded-lg text-[11px] font-bold mr-2 disabled:cursor-not-allowed ${on ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700 disabled:opacity-40'}`;
    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 mt-4 flex-1 min-h-0 overflow-auto">
            {error && <p className="p-3 text-sm text-red-600">{error}</p>}
            <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-gray-50 sticky top-0"><tr>{['Name', 'Reg Number', 'Phone', 'Date', 'Time', 'Status', 'Action'].map(c => <th key={c} className="px-4 py-3">{c}</th>)}</tr></thead>
                <tbody>
                    {shown.map(a => { const d = a.objectData; return (
                        <tr key={a.objectId} className="border-t border-gray-100">
                            <td className="px-4 py-3 font-semibold">{decodeEntities(d.fullName)}</td>
                            <td className="px-4 py-3">{d.regNumber}</td>
                            <td className="px-4 py-3">{d.phone || '-'}</td>
                            <td className="px-4 py-3">{dmy(d.date)}</td>
                            <td className="px-4 py-3">{d.time} {ampm(d.time)}</td>
                            <td className="px-4 py-3"><Badge s={d.status} /></td>
                            <td className="px-4 py-3">
                                <button disabled={d.status !== 'Pending' || busy === a.objectId} onClick={() => setStatus(a, 'Approved')} className={btn(d.status !== 'Pending')}>APPROVE</button>
                                <button disabled={d.status !== 'Approved' || busy === a.objectId} onClick={() => setStatus(a, 'Settled')} className={btn(d.status === 'Settled')}>SETTLE</button>
                            </td>
                        </tr>
                    ); })}
                </tbody>
            </table>
            {!shown.length && !error && <p className="p-8 text-center text-gray-500 text-sm">{rows ? 'No appointments found.' : 'Loading…'}</p>}
        </div>
    );
};
