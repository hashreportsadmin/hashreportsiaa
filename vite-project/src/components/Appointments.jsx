import React from 'react';
import { dbCreateObject, dbListObjects, dbListObjectsByField, dbMarkViewed, dbUpdateObject } from '../utils/db';
import { playSound } from '../utils/sounds';
import { decodeEntities } from '../utils/formatters';

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = s => s.split('-').reverse().join('/');
const ampm = t => Number(t.slice(0, 2)) < 12 ? 'AM' : 'PM';
const STYLE = {
    Pending: 'bg-amber-100 text-amber-700 border-amber-300',
    Approved: 'bg-[var(--primary-light)] text-[var(--primary-color)] border-[var(--primary-color)]',
    Settled: 'bg-green-100 text-green-700 border-green-300',
    Expired: 'bg-red-100 text-red-700 border-red-300'
};
// A request still Pending once its meeting time has passed is Expired
const statusOf = d => d.status === 'Pending' && new Date(`${d.date}T${d.time}`) <= new Date() ? 'Expired' : d.status;
// 28th December 2026
const longDate = d => {
    const n = d.getDate();
    const th = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return `${n}${th} ${d.toLocaleString('en-GB', { month: 'long' })} ${d.getFullYear()}`;
};
// Keeps its content on one line: the font shrinks only as far as needed to show every word
const Fit = ({ children }) => {
    const ref = React.useRef(null);
    React.useLayoutEffect(() => {
        const el = ref.current;
        const fit = () => {
            el.style.fontSize = '';
            const need = el.firstChild.offsetWidth, room = el.clientWidth;
            if (need > room && room) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * room / need * 0.98}px`;
        };
        fit();
        const watch = new ResizeObserver(fit);
        watch.observe(el);
        document.fonts?.ready.then(fit);
        return () => watch.disconnect();
    });
    return <div ref={ref} className="text-[9.5px] leading-4 whitespace-nowrap overflow-hidden"><span className="inline-block">{children}</span></div>;
};
const When = ({ label, at }) => {
    const t = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
    return (
        <Fit>
            <span className="font-bold text-gray-400">{label}: </span>
            <span className="font-bold text-gray-900">{longDate(at)} </span>
            <span className="text-gray-600">at </span>
            <span className="font-bold text-gray-900">{t}{ampm(t).toLowerCase()}</span>
        </Fit>
    );
};
// Time left until the meeting, as hours, minutes and seconds (65:09:07); stays on a red 00:00:00 once it has passed
const Countdown = ({ end, now }) => {
    const left = Math.max(0, Math.ceil((end - now) / 1000));
    return (
        <div role="timer" aria-label="Time remaining" className={`flex items-center justify-center gap-0.5 px-1 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums whitespace-nowrap ${left ? 'bg-white text-[var(--primary-color)] border border-[var(--primary-color)]' : 'bg-white text-red-600 border border-red-500'}`}>
            <div className="icon-timer"></div>
            {pad(Math.floor(left / 3600))}:{pad(Math.floor(left / 60) % 60)}:{pad(left % 60)}
        </div>
    );
};
// Booked by the admin and still waiting for the student to approve it
const awaitsStudent = d => d.bookedBy === 'admin' && statusOf(d) === 'Pending';
const isPast = (date, time) => !!(date && time) && new Date(`${date}T${time}`) <= new Date();
// Solid fills for the student's cards; the admin table keeps the outlined STYLE
const SOLID = {
    Approved: 'bg-[var(--primary-color)] text-white border-[var(--primary-color)]',
    Settled: 'bg-green-600 text-white border-green-600'
};
const Badge = ({ s, small }) => <span className={`${small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'} rounded-full border font-bold ${(small && SOLID[s]) || STYLE[s]}`}>{s}</span>;

const ROW = 40;
// Native scrolling does the movement. The wheel only writes scrollTop when the
// value is changed from outside (opening, AM/PM), never while the user rolls,
// so it doesn't fight the finger or the momentum.
const Wheel = ({ count, value, onChange, label }) => {
    const ref = React.useRef(null);
    const at = React.useRef(null); // number currently under the highlight

    React.useLayoutEffect(() => {
        if (at.current === value) return;
        at.current = value;
        ref.current.scrollTop = value * ROW;
    }, [value]);

    const scrollToRow = i => ref.current.scrollTo({ top: i * ROW, behavior: 'smooth' });

    // A mouse wheel notch would jump several numbers, so move one at a time.
    React.useEffect(() => {
        const el = ref.current;
        let target = 0, travelled = 0, last = 0;
        const onWheel = e => {
            e.preventDefault();
            if (e.timeStamp - last > 200) { target = at.current; travelled = 0; }
            last = e.timeStamp;
            travelled += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
            if (Math.abs(travelled) < 30) return;
            target = Math.max(0, Math.min(count - 1, target + Math.sign(travelled)));
            travelled = 0;
            scrollToRow(target);
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [count]);

    const handleScroll = e => {
        const i = Math.max(0, Math.min(count - 1, Math.round(e.target.scrollTop / ROW)));
        if (i === at.current) return;
        // one click for every number that passed
        const passed = Math.min(8, Math.abs(i - at.current));
        for (let n = 0; n < passed; n++) setTimeout(() => playSound('tick'), n * 18);
        at.current = i;
        onChange(i);
    };

    return (
        <div className="relative w-16">
            <div className="absolute inset-x-0 top-10 h-10 rounded-lg bg-[var(--primary-color)]"></div>
            <div ref={ref} aria-label={label} onScroll={handleScroll} className="relative h-[120px] overflow-y-auto overscroll-contain snap-y snap-mandatory py-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {Array.from({ length: count }, (_, i) => (
                    <button key={i} data-silent onClick={() => scrollToRow(i)} className={`block w-full h-10 snap-center tabular-nums text-xl font-bold select-none transition-[color,transform] duration-150 ${i === value ? 'text-white scale-100' : 'text-gray-400 scale-75'}`}>{pad(i)}</button>
                ))}
            </div>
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
        <div className="rounded-2xl border border-[var(--primary-light)] overflow-hidden shadow-lg">
            <div className="bg-[var(--primary-color)] text-white flex items-center justify-between px-3 py-2">
                <button disabled={isFirst} onClick={() => setMonth(new Date(y, m - 1, 1))} aria-label="Previous month" className="w-8 h-8 rounded-lg bg-white/10 disabled:opacity-25">‹</button>
                <span className="font-bold text-sm">{month.toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</span>
                <button onClick={() => setMonth(new Date(y, m + 1, 1))} aria-label="Next month" className="w-8 h-8 rounded-lg bg-white/10">›</button>
            </div>
            <div className="grid grid-cols-7 gap-1 p-2 text-center text-xs">
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <span key={d} className="font-bold text-[var(--primary-color)] py-1">{d}</span>)}
                {Array.from({ length: blanks }, (_, i) => <span key={'b' + i} />)}
                {Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
                    const d = iso(new Date(y, m, i + 1));
                    return <button key={d} disabled={d < iso(today)} onClick={() => onPick(d)} className={`h-8 rounded-full font-semibold disabled:text-gray-300 ${d === value ? 'bg-[var(--primary-color)] text-white shadow-md' : d === iso(today) ? 'ring-2 ring-[var(--primary-color)] text-[var(--primary-color)]' : 'text-gray-700 enabled:hover:bg-[var(--primary-light)]'}`}>{i + 1}</button>;
                })}
            </div>
        </div>
    );
};

// The Date and Time fields of both booking popups
const DateTimeFields = ({ date, time, setDate, setTime, open, setOpen }) => {
    const [h, min] = (time || '09:00').split(':').map(Number);
    const field = (key, icon, text, placeholder) => (
        <button disabled={key === 'time' && !date} onClick={() => { setOpen(open === key ? '' : key); if (key === 'time' && !time) setTime('09:00'); }} className={`w-full flex items-center gap-3 p-3.5 rounded-xl border-2 text-left disabled:opacity-40 disabled:cursor-not-allowed ${open === key ? 'border-[var(--primary-color)] bg-[var(--primary-light)]' : 'border-gray-200'}`}>
            <div className={`${icon} text-xl text-[var(--primary-color)]`}></div>
            <span className={text ? 'font-bold text-gray-900' : 'text-gray-400'}>{text || placeholder}</span>
        </button>
    );
    return <>
        {field('date', 'icon-calendar', date && dmy(date), 'DD/MM/YYYY')}
        {open === 'date' && <Calendar value={date} onPick={d => { setDate(d); setOpen(''); }} />}
        {field('time', 'icon-clock', time && `${time} ${ampm(time)}`, 'Choose time')}
        {open === 'time' && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--primary-light)] shadow-lg p-3">
                <Wheel label="Hour" count={24} value={h} onChange={v => setTime(t => `${pad(v)}:${t.slice(3)}`)} />
                <b className="text-2xl text-[var(--primary-color)]">:</b>
                <Wheel label="Minute" count={60} value={min} onChange={v => setTime(t => `${t.slice(0, 2)}:${pad(v)}`)} />
                <div className="flex flex-col gap-2 ml-3">
                    {['AM', 'PM'].map(p => <button key={p} onClick={() => setTime(`${pad(h % 12 + (p === 'PM' ? 12 : 0))}:${pad(min)}`)} className={`px-4 py-2 rounded-lg text-sm font-bold ${(h < 12 ? 'AM' : 'PM') === p ? 'bg-[var(--primary-color)] text-white' : 'bg-gray-100 text-gray-500'}`}>{p}</button>)}
                </div>
            </div>
        )}
        {isPast(date, time) && <p className="text-sm font-semibold text-red-600">That time has passed. Choose a later time.</p>}
    </>;
};

const Success = ({ text }) => (
    <div className="fixed inset-0 z-[170] bg-black/50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[16rem] px-6 py-7 flex flex-col items-center text-center animate-fade-in-up">
            <svg className="success-circle w-20 h-20 mb-4" viewBox="0 0 80 80" aria-hidden="true">
                <circle cx="40" cy="40" r="38" fill="#22c55e" />
                <path className="success-tick" d="M24 41 L35 52 L57 29" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="text-sm font-bold text-gray-900">{text}</p>
        </div>
    </div>
);

export const BookingModal = ({ user, onClose, onBookBlocked }) => {
    // onBookBlocked is set when the student has no order in progress
    const [tab, setTab] = React.useState(onBookBlocked ? 'mine' : 'book');
    const [list, setList] = React.useState(null);
    const [date, setDate] = React.useState('');
    const [time, setTime] = React.useState('');
    const [open, setOpen] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [done, setDone] = React.useState(false);
    const [error, setError] = React.useState('');
    const [now, setNow] = React.useState(Date.now());

    // Ticks the countdowns (and flips Pending to Expired) while the list is showing
    React.useEffect(() => {
        if (tab !== 'mine') return;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [tab]);

    const [approving, setApproving] = React.useState('');
    const fetchMine = () => dbListObjectsByField('appointment', 'regNumber', user.regNumber, 100, true);
    React.useEffect(() => {
        fetchMine().then(r => {
            setList(r.items);
            if (r.items.some(a => a.objectData.status !== 'Settled')) setTab('mine');
        }).catch(() => { setList([]); setError('Could not load your appointments. Check your connection and reopen.'); });
        // Picks up a meeting the admin books while this popup is open
        const timer = setInterval(() => fetchMine().then(r => setList(r.items)).catch(() => {}), 20000);
        return () => clearInterval(timer);
    }, []);

    // One way only: once Approved there is no button left to press
    const approve = async a => {
        if (approving || !awaitsStudent(a.objectData)) return;
        setApproving(a.objectId); setError('');
        try {
            const u = await dbUpdateObject('appointment', a.objectId, { ...a.objectData, status: 'Approved', userApprovedAt: new Date().toISOString() });
            setList(l => l.map(x => x.objectId === a.objectId ? u : x));
        } catch (e) { playSound('error'); setError('Your approval was not saved. Please try again.'); }
        setApproving('');
    };
    // Meetings waiting for approval are listed first
    const ordered = list && [...list].sort((a, b) => awaitsStudent(b.objectData) - awaitsStudent(a.objectData));

    const ready = date && time && !isPast(date, time) && !busy && list;

    const book = async () => {
        if (!ready || isPast(date, time)) return;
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

    return (
        <div className="fixed inset-0 z-[160] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 animate-fade-in">
            <div role="dialog" aria-modal="true" className={`bg-white w-full max-w-sm rounded-2xl shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden animate-fade-in-up ${tab === 'book' && open ? 'min-h-[min(28rem,85dvh)]' : 'h-[28rem]'}`}>
                <div className="bg-[var(--primary-color)] p-4 shrink-0">
                    <div className="flex justify-between items-center mb-3 text-white">
                        <h2 className="flex items-center gap-2 text-lg font-extrabold"><div className="icon-calendar"></div>Appointments</h2>
                        <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg bg-white/10"><div className="icon-x"></div></button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 bg-white/10 rounded-xl p-1">
                        {[['book', 'Book Appointment'], ['mine', 'My Appointments']].map(([k, l]) => (
                            <button key={k} onClick={() => k === 'book' && onBookBlocked ? onBookBlocked() : setTab(k)} className={`py-2 rounded-lg text-xs font-bold ${tab === k ? 'bg-white text-[var(--primary-color)] shadow' : 'text-white/80'}`}>{l}</button>
                        ))}
                    </div>
                </div>
                <div className={`${tab === 'mine' ? 'p-2.5' : 'p-4'} flex-auto min-h-0 overflow-y-auto overscroll-contain space-y-3`}>
                    {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                    {tab === 'book' ? <>
                        <DateTimeFields date={date} time={time} setDate={setDate} setTime={setTime} open={open} setOpen={setOpen} />
                        <button onClick={book} disabled={!ready} className="w-full py-3.5 rounded-xl font-extrabold text-white bg-[var(--primary-color)] shadow-lg disabled:bg-gray-300 disabled:shadow-none">{busy ? 'BOOKING…' : 'BOOK NOW'}</button>
                    </> : !list ? <div className="icon-loader animate-spin text-2xl text-[var(--primary-color)] mx-auto w-fit py-6"></div>
                        : !list.length ? !error && <p className="text-center text-gray-500 text-sm py-8">No appointments yet. Book one in the first tab.</p>
                        : ordered.map(a => {
                            const d = a.objectData, status = statusOf(d);
                            const venue = d.venue ? decodeEntities(d.venue) : status === 'Approved' || status === 'Settled' ? 'Not specified' : 'Not Approved';
                            const meetAt = new Date(`${d.date}T${d.time}`);
                            return (
                                <div key={a.objectId} className="flex items-center gap-1.5 p-2 rounded-2xl border border-gray-200 shadow-sm">
                                    <div className={`w-7 h-7 shrink-0 rounded-lg border flex items-center justify-center ${STYLE[status]}`}>
                                        <div className="icon-calendar text-sm"></div>
                                    </div>
                                    <div className="flex-1 min-w-0 space-y-1">
                                        <When label="Booked On" at={new Date(a.createdAt)} />
                                        <When label="To Meet On" at={meetAt} />
                                        <div className={`flex items-center gap-0.5 -ml-0.5 pl-0.5 pr-1 py-0.5 rounded-md ${d.venue ? 'bg-[var(--primary-light)]' : 'bg-gray-100'}`}>
                                            <div className={`icon-map-pin shrink-0 text-[9px] ${d.venue ? 'text-rose-500' : 'text-gray-400'}`}></div>
                                            <div className="flex-1 min-w-0">
                                                <Fit>
                                                    <span className="font-bold text-gray-400">Venue At: </span>
                                                    <span className={`font-bold ${d.venue ? 'text-[var(--primary-color)]' : 'text-gray-500'}`}>{venue}</span>
                                                </Fit>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="shrink-0 min-w-[4.25rem] flex flex-col items-stretch gap-1.5 text-center">
                                        <Countdown end={meetAt} now={now} />
                                        {awaitsStudent(d)
                                            ? <button onClick={() => approve(a)} disabled={approving === a.objectId} className="approve-pulse px-2 py-1.5 rounded-full bg-[var(--primary-color)] text-white text-[11px] font-extrabold disabled:opacity-60">{approving === a.objectId ? 'Saving…' : 'Approve'}</button>
                                            : <Badge s={status} small />}
                                    </div>
                                </div>
                            );
                        })}
                </div>
            </div>
            {done && <Success text="Your appointment was booked successfully" />}
        </div>
    );
};

// The + beside the Appointments title; grows into a labelled button on hover or keyboard focus
export const AdminBookButton = ({ onClick }) => (
    <button onClick={onClick} aria-label="Book appointment" className="group flex items-center h-8 min-w-[2rem] justify-center rounded-full bg-[var(--primary-color)] text-white shadow-md hover:shadow-lg hover:bg-[var(--primary-dark)] transition-all duration-300">
        <div className="icon-plus text-base shrink-0 mx-2 transition-transform duration-300 group-hover:rotate-90 group-focus-visible:rotate-90"></div>
        <span className="max-w-0 opacity-0 overflow-hidden whitespace-nowrap text-[11px] font-extrabold transition-all duration-300 ease-out group-hover:max-w-[12rem] group-hover:opacity-100 group-hover:pr-3 group-focus-visible:max-w-[12rem] group-focus-visible:opacity-100 group-focus-visible:pr-3">BOOK APPOINTMENT</span>
    </button>
);

const AdminBookingModal = ({ students, onClose, onBooked }) => {
    const [student, setStudent] = React.useState(null);
    const [search, setSearch] = React.useState('');
    const [date, setDate] = React.useState('');
    const [time, setTime] = React.useState('');
    const [venue, setVenue] = React.useState('');
    const [open, setOpen] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [done, setDone] = React.useState(false);
    const [error, setError] = React.useState('');
    const ready = student && date && time && venue.trim() && !isPast(date, time) && !busy;
    const q = search.trim().toLowerCase();
    const matches = students.filter(u => `${decodeEntities(u.objectData.fullName)} ${u.objectData.regNumber}`.toLowerCase().includes(q)).slice(0, 30);

    const book = async () => {
        if (!ready || isPast(date, time)) return;
        setBusy(true); setError('');
        try {
            const s = student.objectData;
            const saved = await dbCreateObject('appointment', { regNumber: s.regNumber, fullName: s.fullName, phone: s.phone || s.phoneNumber || '', date, time, venue: venue.trim(), status: 'Pending', bookedBy: 'admin' });
            // The admin's own booking must not show up as a new-item badge
            dbMarkViewed([saved.objectId]).catch(() => {});
            onBooked(saved);
            setDone(true); playSound('success');
            setTimeout(onClose, 2400);
        } catch (e) {
            playSound('error'); setBusy(false); setError('Booking was not saved. Please try again.');
        }
    };
    const input = 'w-full p-3.5 rounded-xl border-2 border-gray-200 outline-none focus:border-[var(--primary-color)]';

    return (
        <div className="fixed inset-0 z-[160] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 animate-fade-in">
            <div role="dialog" aria-modal="true" aria-label="Book appointment" className="bg-white w-full max-w-sm rounded-2xl shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden whitespace-normal animate-fade-in-up">
                <div className="bg-[var(--primary-color)] text-white p-4 shrink-0 flex justify-between items-center">
                    <h2 className="flex items-center gap-2 text-lg font-extrabold"><div className="icon-calendar"></div>Book Appointment</h2>
                    <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg bg-white/10"><div className="icon-x"></div></button>
                </div>
                <div className="p-4 space-y-3 flex-auto min-h-0 overflow-y-auto overscroll-contain">
                    {student ? (
                        <button onClick={() => { setStudent(null); setSearch(''); }} title="Change student" className="w-full flex items-center gap-3 p-3.5 rounded-xl border-2 border-gray-200 text-left">
                            <div className="icon-user text-xl text-[var(--primary-color)]"></div>
                            <span className="flex-1 min-w-0 font-bold text-gray-900">{decodeEntities(student.objectData.fullName)}<span className="block text-xs font-normal text-gray-500">{student.objectData.regNumber}</span></span>
                            <span className="text-xs font-bold text-[var(--primary-color)]">Change</span>
                        </button>
                    ) : (
                        <div>
                            <input autoFocus aria-label="Student" value={search} onChange={e => setSearch(e.target.value)} placeholder="Student name or reg number" className={input} />
                            <div className="mt-1 max-h-40 overflow-y-auto rounded-xl border border-gray-200">
                                {matches.map(u => (
                                    <button key={u.objectId} onClick={() => setStudent(u)} className="block w-full text-left px-3 py-2 border-b border-gray-100 hover:bg-[var(--primary-light)]">
                                        <span className="font-bold text-gray-900">{decodeEntities(u.objectData.fullName)}</span>
                                        <span className="block text-xs text-gray-500">{u.objectData.regNumber}</span>
                                    </button>
                                ))}
                                {!matches.length && <p className="p-3 text-sm text-gray-500">No student found.</p>}
                            </div>
                        </div>
                    )}
                    <DateTimeFields date={date} time={time} setDate={setDate} setTime={setTime} open={open} setOpen={setOpen} />
                    <input aria-label="Venue" maxLength={80} value={venue} onChange={e => setVenue(e.target.value)} onFocus={() => setOpen('')} onKeyDown={e => e.key === 'Enter' && book()} placeholder="Venue" className={input} />
                    {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                    <button onClick={book} disabled={!ready} className="w-full py-3.5 rounded-xl font-extrabold text-white bg-[var(--primary-color)] shadow-lg disabled:bg-gray-300 disabled:shadow-none">{busy ? 'BOOKING…' : 'BOOK NOW'}</button>
                </div>
            </div>
            {done && <Success text="Appointment booked. Waiting for the student to approve it." />}
        </div>
    );
};

export const AdminAppointments = ({ query, students = [], booking, onCloseBooking }) => {
    const [rows, setRows] = React.useState(null);
    const [error, setError] = React.useState('');
    const [busy, setBusy] = React.useState('');
    const [approving, setApproving] = React.useState(null);
    const [venue, setVenue] = React.useState('');
    const load = () => dbListObjects('appointment', 1000, true).then(r => { setRows(r.items); setError(''); }).catch(() => setError('Could not load appointments.'));
    React.useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, []);
    const setStatus = async (a, status, extra) => {
        setBusy(a.objectId); setError('');
        let saved = false;
        try {
            const u = await dbUpdateObject('appointment', a.objectId, { ...a.objectData, ...extra, status });
            saved = true;
            setRows(r => r.map(x => x.objectId === a.objectId ? u : x));
        } catch (e) { playSound('error'); setError('Status was not saved. Please try again.'); }
        setBusy('');
        return saved;
    };
    const approve = async () => {
        if (!venue.trim() || busy) return;
        if (statusOf(approving.objectData) === 'Expired') {
            playSound('error'); setApproving(null); setError('That appointment has expired and can no longer be approved.');
            return;
        }
        if (await setStatus(approving, 'Approved', { venue: venue.trim() })) setApproving(null);
    };
    const shown = (rows || []).filter(a => Object.values(a.objectData).join(' ').toLowerCase().includes((query || '').toLowerCase()));
    const btn = on => `px-3 py-1.5 rounded-lg text-[11px] font-bold mr-2 disabled:cursor-not-allowed ${on ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700 disabled:opacity-40'}`;
    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 mt-4 flex-1 min-h-0 overflow-auto">
            {error && <p className="p-3 text-sm text-red-600">{error}</p>}
            <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-gray-50 sticky top-0"><tr>{['Name', 'Reg Number', 'Phone', 'Date', 'Time', 'Venue', 'Status', 'Action'].map(c => <th key={c} className="px-4 py-3">{c}</th>)}</tr></thead>
                <tbody>
                    {shown.map(a => { const d = a.objectData; return (
                        <tr key={a.objectId} className="border-t border-gray-100">
                            <td className="px-4 py-3 font-semibold">{decodeEntities(d.fullName)}</td>
                            <td className="px-4 py-3">{d.regNumber}</td>
                            <td className="px-4 py-3">{d.phone || '-'}</td>
                            <td className="px-4 py-3">{dmy(d.date)}</td>
                            <td className="px-4 py-3">{d.time} {ampm(d.time)}</td>
                            <td className="px-4 py-3">{d.venue ? decodeEntities(d.venue) : '-'}</td>
                            <td className="px-4 py-3">
                                {awaitsStudent(d)
                                    ? <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${STYLE.Pending}`}>Awaiting student</span>
                                    : <Badge s={statusOf(d)} />}
                                {d.userApprovedAt && <span className="block mt-1 text-[10px] font-bold text-green-700">✓ Approved by student</span>}
                            </td>
                            <td className="px-4 py-3">
                                <button disabled={statusOf(d) !== 'Pending' || d.bookedBy === 'admin' || busy === a.objectId} title={awaitsStudent(d) ? 'The student approves this one' : undefined} onClick={() => { setApproving(a); setVenue(''); setError(''); }} className={btn(d.status === 'Approved' || d.status === 'Settled')}>APPROVE</button>
                                <button disabled={d.status !== 'Approved' || busy === a.objectId} onClick={() => setStatus(a, 'Settled')} className={btn(d.status === 'Settled')}>SETTLE</button>
                            </td>
                        </tr>
                    ); })}
                </tbody>
            </table>
            {!shown.length && !error && <p className="p-8 text-center text-gray-500 text-sm">{rows ? 'No appointments found.' : 'Loading…'}</p>}
            {booking && <AdminBookingModal students={students} onClose={onCloseBooking} onBooked={saved => setRows(r => [saved, ...(r || [])])} />}
            {approving && (
                <div className="fixed inset-0 z-[160] bg-black/60 flex items-center justify-center p-4 animate-fade-in">
                    <div role="dialog" aria-modal="true" className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-fade-in-up">
                        <h2 className="flex items-center gap-2 bg-[var(--primary-color)] text-white font-extrabold p-4"><div className="icon-calendar"></div>Approve Appointment</h2>
                        <div className="p-4 space-y-3 whitespace-normal">
                            <p className="text-sm text-gray-600">{decodeEntities(approving.objectData.fullName)}, {dmy(approving.objectData.date)} {approving.objectData.time}</p>
                            <label className="block text-sm font-bold text-gray-900">Venue
                                <input autoFocus maxLength={80} value={venue} onChange={e => setVenue(e.target.value)} onKeyDown={e => e.key === 'Enter' && approve()} placeholder="Write the venue" className="mt-1 w-full p-3 rounded-xl border-2 border-gray-200 font-normal outline-none focus:border-[var(--primary-color)]" />
                            </label>
                            {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                            <div className="flex justify-end gap-2">
                                <button onClick={() => { setApproving(null); setError(''); }} className="px-4 py-2 rounded-lg text-sm font-bold bg-gray-100 text-gray-700">Cancel</button>
                                <button onClick={approve} disabled={!venue.trim() || !!busy} className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-[var(--primary-color)] disabled:bg-gray-300">{busy ? 'Approving…' : 'Approve'}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
