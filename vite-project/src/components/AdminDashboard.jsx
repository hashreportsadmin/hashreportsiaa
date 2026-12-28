import React from 'react';
import Chart from 'chart.js/auto';
import { Popup } from './SharedUI';
import { AdminAppointments, AdminBookButton } from './Appointments';
import { useAdminBadges } from '../utils/useUnviewed';
import { Welcome } from './Welcome';
import { calculateOrderProgress, dbCreateObject, dbDeleteObject, dbDeleteUploadedImage, dbListObjects, dbUpdateObject, dbUploadFile, dbUploadImage, researchStepsData, RESEARCH_TITLE_STEP, RESEARCH_SUPERVISOR_STEP, isResearchSubDone, isResearchSettled, parseOrderProgress } from '../utils/db';
import { playSound } from '../utils/sounds';
import { ToastContainer, TOAST_DURATION_MS } from './Toast';
import { makeOrderNumber, orderNumberSeq, normalizeOrderNumber, isResearchOrder, formatTZS, getOrderAmount, decodeEntities, formatResearchTitle } from '../utils/formatters';

// --- Admin panel permanent cache ------------------------------------------
// Every collection the admin panel uses is cached in localStorage. That
// means switching between nav tabs (Dashboard, Pending Orders, Logbooks,
// etc.) never re-fetches from the database - they all just read from the
// same already-loaded, already-cached state. The cache also survives
// signing out and closing the browser: on the next visit the panel renders
// straight from the cached copy instead of waiting on a database call. A
// single lightweight background sync (not tied to tab navigation) keeps
// checking the database and updates the cache + screen the instant
// something actually changes; when nothing has changed it doesn't touch
// state at all, so it behaves exactly like a pure cache read.
const ADMIN_CACHE_KEYS = {
    users: 'admin_cache_users',
    passwordRequests: 'admin_cache_password_requests',
    fieldOrders: 'admin_cache_field_orders',
    researchOrders: 'admin_cache_research_orders',
    logbooks: 'admin_cache_logbooks'
};

const readAdminCache = (key) => {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
};

const writeAdminCache = (key, value) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
};

// A drop-in replacement for React.useState that transparently persists
// every update to localStorage under `cacheKey`, and seeds its initial
// value from that cache. Every existing setUsers/setFieldOrders/etc. call
// site keeps working unchanged - it now just also writes through to the
// permanent cache automatically.
const useCachedState = (cacheKey, initialValue) => {
    const [state, setState] = React.useState(() => {
        const cached = readAdminCache(cacheKey);
        return cached !== null ? cached : initialValue;
    });
    const setCachedState = React.useCallback((updater) => {
        setState(prev => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            writeAdminCache(cacheKey, next);
            return next;
        });
    }, [cacheKey]);
    return [state, setCachedState];
};

const getAdminStepIcon = (title) => {
    if(title === 'Research Title') return 'type';
    if(title === 'My Supervisor') return 'user-check';
    if(title === 'Certification') return 'badge-check';
    if(title === 'Abstract') return 'file-text';
    if(title.includes('Logbook')) return 'book';
    if(title.includes('Supervisors')) return 'users';
    if(title.includes('Cover Page')) return 'image';
    if(title.includes('Declaration')) return 'file-check';
    if(title.includes('Acknowledgement')) return 'thumbs-up';
    if(title.includes('Summary')) return 'file-text';
    if(title.includes('Table')) return 'list';
    if(title.includes('Abbreviations')) return 'type';
    if(title.includes('Figures')) return 'image';
    if(title.includes('Chapter')) return 'folder-open';
    if(title.includes('References')) return 'link';
    if(title.includes('Appendices')) return 'paperclip';
    if(title.includes('Uploading Your Complete Report')) return 'upload-cloud';
    return 'file';
};

const adminDashboardStepsData = [
    { title: "Uploading Logbook", subSteps: ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"] },
    { title: "My Supervisors", subSteps: ["Internal FIELD Supervisor", "External UDOM Supervisor"] },
    { title: "Cover Page", subSteps: ["Logo", "University Details", "Field Details", "Student Details"] },
    { title: "Declaration", subSteps: ["Introduction", "Main Body", "Signature Part"] },
    { title: "Acknowledgement", subSteps: ["Organization", "Internal FIELD Supervisor", "External UDOM Supervisor", "Overall"] },
    { title: "Executive Summary", subSteps: ["Introduction", "Main Body", "Conclusion"] },
    { title: "Table of Contents", subSteps: ["Chapter One: Introduction", "Chapter Two: Description and Analysis", "Chapter Three: Problem Identification", "Chapter Four: Discussion", "Chapter Five: Conclusion and Recommendations", "References", "Appendices"] },
    { title: "List of Abbreviations", subSteps: ["Abbreviations"] },
    { title: "List of Figures", subSteps: ["Organizational Structure"] },
    { title: "Chapter One: Introduction", subSteps: ["Back ground of the Organization", "Vision Statement", "Mission statement", "Organizational Slogan/Motto", "Organizational core Values", "Organizational Objectives", "Organizational core Activities and Services", "Organizational clients", "Organization Structure & Departments"] },
    { title: "Chapter Two: Description and Analysis", subSteps: ["Sections and Departments", "In office and Out Office Activities", "Individual and Group Activities"] },
    { title: "Chapter Three: Problem Identification", subSteps: ["Organizational Problems/ Challenges", "Personal Problems/ Challenges", "Personal Efforts to Address"] },
    { title: "Chapter Four: Discussion", subSteps: ["Relevance of Field and Class", "New Skills Acquired"] },
    { title: "Chapter Five: Conclusion and Recommendations", subSteps: ["Conclusion", "Recommendations to Organization", "Recommendations to UDOM"] },
    { title: "References", subSteps: ["Primary References", "Secondary References", "Tertiary References"] },
    { title: "Appendices", subSteps: ["Informed Consent"] },
    { title: "Uploading Your Complete Report", subSteps: ["Complete Field Report"] }
];

// IAA students have their own, shorter chapter structure (3 chapters
// instead of 5) and their own List of Figures / List of Tables / List of
// Abbreviations order - see the matching array in OrderProgress.jsx,
// which this must stay in sync with so the admin checklist always
// matches exactly what the student sees on their own tracking screen.
const iaaAdminDashboardStepsData = [
    { title: "Uploading Logbook", subSteps: ["Page 1", "Page 2", "Page 3", "Page 4", "Page 5", "Page 6"] },
    { title: "My Supervisors", subSteps: ["Internal FIELD Supervisor", "External UDOM Supervisor"] },
    { title: "Cover Page", subSteps: ["Logo", "University Details", "Field Details", "Student Details"] },
    { title: "Declaration", subSteps: ["Introduction", "Main Body", "Signature Part"] },
    { title: "Acknowledgement", subSteps: ["Organization", "Internal FIELD Supervisor", "External UDOM Supervisor", "Overall"] },
    { title: "Executive Summary", subSteps: ["Introduction", "Main Body", "Conclusion"] },
    { title: "Table of Contents", subSteps: ["Chapter One: Introduction", "Chapter Two: Main Body", "Chapter Three: Conclusion and Recommendations", "References", "Appendices"] },
    { title: "List of Figures", subSteps: ["Organizational Structure"] },
    { title: "List of Tables", subSteps: ["Tables"] },
    { title: "List of Abbreviations", subSteps: ["Abbreviations"] },
    { title: "Chapter One: Introduction", subSteps: ["Back ground of the Organization", "Vision Statement", "Mission statement", "Organizational Slogan/Motto", "Organizational core Values", "Organizational Objectives", "Organizational core Activities and Services", "Organizational clients", "Organization Structure and Departments", "Project Description"] },
    { title: "Chapter Two: Main Body", subSteps: ["Description and Analysis", "Problem Identification", "Discussion"] },
    { title: "Chapter Three: Conclusion and Recommendations", subSteps: ["Strengths of the project", "Weaknesses of the project", "Benefits of the project", "Recommendations to Organization", "Recommendations to IAA"] },
    { title: "References", subSteps: ["Primary References", "Secondary References", "Tertiary References"] },
    { title: "Appendices", subSteps: ["Informed Consent"] },
    { title: "Uploading Your Complete Report", subSteps: ["Complete Field Report"] }
];

const AdminDashboard = ({ onLogout }) => {
    const adminAuthority = localStorage.getItem('adminAuthority') || "Chief Executive Officer";
    const [activeTab, setActiveTab] = React.useState('Dashboard');
    const [searchQuery, setSearchQuery] = React.useState('');
    const [adminBooking, setAdminBooking] = React.useState(false);
    // Client-side pagination for the large browsable tables (Registered
    // Users, Field Report Orders, Logbooks). This doesn't reduce database
    // egress by itself (the full cached list is already loaded once per
    // login for search/stats to work instantly), but it keeps the DOM from
    // rendering hundreds of rows at once as the tables grow.
    const PAGE_SIZE = 25;
    const [currentPage, setCurrentPage] = React.useState({});
    const getPage = (key) => currentPage[key] || 1;
    const paginate = (items, key) => {
        const page = getPage(key);
        const start = (page - 1) * PAGE_SIZE;
        return items.slice(start, start + PAGE_SIZE);
    };
    const PaginationBar = ({ items, pageKey }) => {
        const page = getPage(pageKey);
        const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
        if (items.length <= PAGE_SIZE) return null;
        return (
            <div className="flex items-center justify-between px-3 py-2.5 border-t border-gray-100 text-[11px] text-gray-500 bg-gray-50/50">
                <span>Page {page} of {totalPages} ({items.length} total)</span>
                <div className="flex gap-2">
                    <button
                        disabled={page <= 1}
                        onClick={() => setCurrentPage(p => ({ ...p, [pageKey]: page - 1 }))}
                        className="px-2.5 py-1 rounded border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-white font-medium"
                    >
                        Prev
                    </button>
                    <button
                        disabled={page >= totalPages}
                        onClick={() => setCurrentPage(p => ({ ...p, [pageKey]: Math.min(totalPages, page + 1) }))}
                        className="px-2.5 py-1 rounded border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-white font-medium"
                    >
                        Next
                    </button>
                </div>
            </div>
        );
    };
    const [users, setUsers] = useCachedState(ADMIN_CACHE_KEYS.users, []);
    const [allPaidOrders, setAllPaidOrders] = React.useState(() => {
        const cachedOrders = readAdminCache(ADMIN_CACHE_KEYS.fieldOrders) || [];
        return cachedOrders
            .filter(o => o.objectData.status === 'PAID')
            .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    });
    const [passwordRequests, setPasswordRequests] = useCachedState(ADMIN_CACHE_KEYS.passwordRequests, []);
    const [fieldOrders, setFieldOrders] = useCachedState(ADMIN_CACHE_KEYS.fieldOrders, []);
    // Research Report orders live in the same Supabase table as Field Report
    // orders (told apart by reportType) but are kept in their own list so
    // none of the Field Report tabs, counts or charts are affected by them.
    const [researchOrders, setResearchOrders] = useCachedState(ADMIN_CACHE_KEYS.researchOrders, []);
    const [selectedResearchOrderForDetails, setSelectedResearchOrderForDetails] = React.useState(null);
    const [editingTitleOrder, setEditingTitleOrder] = React.useState(null);
    const [editTitleValue, setEditTitleValue] = React.useState('');
    const [isSavingTitle, setIsSavingTitle] = React.useState(false);
    const editTitleRef = React.useRef(null);

    // ---- Self-closing notifications (top right) + sounds ------------
    const [toasts, setToasts] = React.useState([]);
    // Dashboard stat card breakdown popup: 'pending' | 'settled' | 'revenue' | null
    const [statBreakdown, setStatBreakdown] = React.useState(null);
    const notify = (type, message) => {
        const id = `${Date.now()}-${Math.random()}`;
        playSound(type);
        setToasts(prev => [...prev.slice(-3), { id, type, message }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), TOAST_DURATION_MS);
    };
    const dismissToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

    // A matching sound for every button pressed in an action column or in a popup.
    
    // Pending / Settled / Cancelled orders and the tracking popup work on
    // Field Report and Research Report orders alike.
    const allOrders = [...fieldOrders, ...researchOrders];
    const applyOrderData = (orderId, objectData) => {
        setFieldOrders(prev => prev.map(o => o.objectId === orderId ? { ...o, objectData } : o));
        setResearchOrders(prev => prev.map(o => o.objectId === orderId ? { ...o, objectData } : o));
    };
    const [logbooks, setLogbooks] = useCachedState(ADMIN_CACHE_KEYS.logbooks, []);
    const [showPopup, setShowPopup] = React.useState(false);
    const [userToDelete, setUserToDelete] = React.useState(null);
    const [visiblePasswords, setVisiblePasswords] = React.useState({});
    const [processingRequests, setProcessingRequests] = React.useState({});
    
    // Tracking Popup State
    const [trackingOrder, setTrackingOrder] = React.useState(null);
    const [expandedStep, setExpandedStep] = React.useState(null);
    
    // Admin Logbook viewing
    const [viewingLogbook, setViewingLogbook] = React.useState(null);
    const [isViewerImageLoading, setIsViewerImageLoading] = React.useState(false);
    const [isDownloadingLogbook, setIsDownloadingLogbook] = React.useState(false);
    React.useEffect(() => {
        if (viewingLogbook) setIsViewerImageLoading(true);
    }, [viewingLogbook]);

    // A plain <a download> only actually forces a download for same-origin
    // or data: URLs - browsers silently ignore that attribute for
    // cross-origin URLs (like a Supabase Storage link) and just navigate to
    // it instead, which is why DOWNLOAD used to open a new page rather than
    // saving the file. Fetching the image as a blob first and downloading
    // that works regardless of origin, and still works fine for legacy
    // logbooks that are still base64 data URLs.
    const handleDownloadLogbook = async (url) => {
        setIsDownloadingLogbook(true);
        try {
            const res = await fetch(url);
            const blob = await res.blob();
            const ext = (blob.type.split('/')[1] || 'jpg').split('+')[0];
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = `Logbook_Preview.${ext}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(blobUrl);
        } catch (e) {
            console.error("Failed to download logbook image", e);
        } finally {
            setIsDownloadingLogbook(false);
        }
    };
    const [confirmDialog, setConfirmDialog] = React.useState(null);
    const [infoDialog, setInfoDialog] = React.useState(null);
    const [unmarkDialog, setUnmarkDialog] = React.useState(null);
    const [digitizingState, setDigitizingState] = React.useState({});
    const [authPopupMsg, setAuthPopupMsg] = React.useState(null);
    const [selectedUserForDetails, setSelectedUserForDetails] = React.useState(null);
    const [selectedFieldOrderForDetails, setSelectedFieldOrderForDetails] = React.useState(null);
    const [selectedOrderForSupervisors, setSelectedOrderForSupervisors] = React.useState(null);
    const [detailsPopupOrder, setDetailsPopupOrder] = React.useState(null);
    const [detailsCopied, setDetailsCopied] = React.useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);

    const checkAuth = (actionContext) => {
        if (adminAuthority === 'Chief Executive Officer') return true;

        if (adminAuthority === 'Report Writer') {
            const allowedContexts = ['pending_orders', 'settled_orders', 'logbooks', 'viewing', 'edit_research_title'];
            if (allowedContexts.includes(actionContext)) return true;
            setAuthPopupMsg("This action is not authorized to Report Writers. Contact your CEO incase of emergencies.");
            return false;
        }

        if (adminAuthority === 'Accountant') {
            const allowedContexts = ['toggle_paid'];
            if (allowedContexts.includes(actionContext)) return true;
            setAuthPopupMsg("This action is not authorized to Accountants. Contact your CEO incase of emergencies.");
            return false;
        }
        
        return false;
    };

    const chartRef = React.useRef(null);
    const chartInstanceRef = React.useRef(null);
    const doughnutRef = React.useRef(null);
    const doughnutInstanceRef = React.useRef(null);
    const revenueChartRef = React.useRef(null);
    const revenueInstanceRef = React.useRef(null);
    const regionChartRef = React.useRef(null);
    const regionInstanceRef = React.useRef(null);
    
    // Additional charts
    const typeChartRef = React.useRef(null);
    const typeInstanceRef = React.useRef(null);
    const activityChartRef = React.useRef(null);
    const activityInstanceRef = React.useRef(null);

    const badges = useAdminBadges(fieldOrders, researchOrders, users, activeTab);
    const navItems = ['Dashboard', 'Registered Users', 'Deleted Users', 'Password Requests', 'Field Report Orders', 'Research Report Orders', 'Logbooks', 'Appointments', 'Supervisors', 'Pending Orders', 'Settled Orders', 'Cancelled Orders'];

    const loadData = async () => {
        try {
            const sortByDateDesc = (items) => [...items].sort((a,b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            
            const userRes = await dbListObjects('user', 1000, false);
            const sortedUsers = sortByDateDesc(userRes.items);
            setUsers(prev => JSON.stringify(prev) !== JSON.stringify(sortedUsers) ? sortedUsers : prev);
            
            const reqsRes = await dbListObjects('password_request', 1000, false);
            const sortedReqs = sortByDateDesc(reqsRes.items);
            setPasswordRequests(prev => JSON.stringify(prev) !== JSON.stringify(sortedReqs) ? sortedReqs : prev);

            const ordersRes = await dbListObjects('field_report_order', 1000, false);
            const sortedAll = sortByDateDesc(ordersRes.items);
            const sortedOrders = sortedAll.filter(o => !isResearchOrder(o.objectData));
            const sortedResearch = sortedAll.filter(o => isResearchOrder(o.objectData));
            setFieldOrders(prev => JSON.stringify(prev) !== JSON.stringify(sortedOrders) ? sortedOrders : prev);
            setResearchOrders(prev => JSON.stringify(prev) !== JSON.stringify(sortedResearch) ? sortedResearch : prev);
            
            const paid = ordersRes.items.filter(o => !isResearchOrder(o.objectData) && o.objectData.status === 'PAID').sort((a,b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
            setAllPaidOrders(prev => JSON.stringify(prev) !== JSON.stringify(paid) ? paid : prev);

            const logsRes = await dbListObjects('logbook', 1000, false);
            const sortedLogs = sortByDateDesc(logsRes.items);
            setLogbooks(prev => JSON.stringify(prev) !== JSON.stringify(sortedLogs) ? sortedLogs : prev);
        } catch (e) {
            console.error("Failed to load DB data", e);
        }
    };
    
    const markSupervisorSeen = async (order, type) => {
        try {
            const field = type === 'internal' ? 'internalSupervisorChanged' : 'externalSupervisorChanged';
            await dbUpdateObject('field_report_order', order.objectId, { ...order.objectData, [field]: false });
            setFieldOrders(fieldOrders.map(o => o.objectId === order.objectId ? { ...o, objectData: { ...o.objectData, [field]: false } } : o));
        } catch(e) { console.error(e); }
    };

    const getOrderNumber = (order) => {
        // Fast path: the number is already permanently stored on the row -
        // no need to know about any other order on the platform at all.
        if (order.objectData.orderNumber) return normalizeOrderNumber(order.objectData.orderNumber, isResearchOrder(order.objectData));
        if (order.objectData.status === 'PAID') {
            const index = allPaidOrders.findIndex(o => o.objectId === order.objectId);
            if (index !== -1) return makeOrderNumber(false, index + 1);
        }
        return `Order #${order.objectId.substring(order.objectId.length - 6).toUpperCase()}`;
    };

    // One-time backfill: any PAID order from before this change won't have
    // objectData.orderNumber yet. Assign each one its permanent number
    // (matching the exact chronological order they'd have displayed in
    // before), write it back once, and from then on this order never needs
    // the platform-wide paid-orders list again.
    const backfillDoneRef = React.useRef(false);
    React.useEffect(() => {
        if (backfillDoneRef.current) return;
        if (fieldOrders.length === 0) return;
        const unnumbered = allPaidOrders.filter(o => !o.objectData.orderNumber);
        if (unnumbered.length === 0) {
            backfillDoneRef.current = true;
            return;
        }
        backfillDoneRef.current = true;
        (async () => {
            for (let i = 0; i < allPaidOrders.length; i++) {
                const o = allPaidOrders[i];
                if (o.objectData.orderNumber) continue;
                const orderNumber = makeOrderNumber(false, i + 1);
                try {
                    await dbUpdateObject('field_report_order', o.objectId, { ...o.objectData, orderNumber });
                    setFieldOrders(prev => prev.map(fo =>
                        fo.objectId === o.objectId ? { ...fo, objectData: { ...fo.objectData, orderNumber } } : fo
                    ));
                } catch (e) {
                    console.error('Failed to backfill order number for', o.objectId, e);
                }
            }
        })();
    }, [fieldOrders, allPaidOrders]);

    // One-time migration: orders numbered in the old format ("HR0801-05",
    // "RR-03") are rewritten to HR0801-FR05 / HR0801-RR03, keeping the same
    // running number, so existing paid orders match the new format too.
    const numberMigrationDoneRef = React.useRef(false);
    React.useEffect(() => {
        if (numberMigrationDoneRef.current) return;
        if (fieldOrders.length === 0 && researchOrders.length === 0) return;
        numberMigrationDoneRef.current = true;
        const toFix = [
            ...fieldOrders.map(o => ({ o, research: false })),
            ...researchOrders.map(o => ({ o, research: true }))
        ].filter(({ o, research }) => o.objectData.orderNumber && normalizeOrderNumber(o.objectData.orderNumber, research) !== o.objectData.orderNumber);
        if (toFix.length === 0) return;
        (async () => {
            for (const { o, research } of toFix) {
                const orderNumber = normalizeOrderNumber(o.objectData.orderNumber, research);
                try {
                    await dbUpdateObject('field_report_order', o.objectId, { ...o.objectData, orderNumber });
                    applyOrderData(o.objectId, { ...o.objectData, orderNumber });
                } catch (e) {
                    console.error('Failed to migrate order number for', o.objectId, e);
                }
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fieldOrders, researchOrders]);

    React.useEffect(() => {
        let isMounted = true;
        // Runs once on mount (not on every tab click) so navigating between
        // Dashboard / Pending Orders / Logbooks / etc. is always served from
        // the already-loaded, cached state - no per-tab database fetch.
        loadData();
        // This background sync used to run every 5 seconds, which meant
        // four full-table downloads (users, orders, requests, logbooks -
        // including every profile photo and logbook scan) every 5 seconds
        // for as long as the admin panel stayed open. That was the single
        // largest source of database egress. It's now just an infrequent
        // safety net - a browser refresh (Ctrl+R / Cmd+R) is the way to
        // pull the latest data on demand.
        const intervalId = setInterval(() => {
            if (isMounted) loadData();
        }, 120000);
        return () => {
            isMounted = false;
            clearInterval(intervalId);
        };
    }, []);

    React.useEffect(() => {
        // Any change to the search text invalidates whatever page number
        // was showing (a filtered result set may now have fewer pages).
        setCurrentPage({});
    }, [searchQuery]);

    React.useEffect(() => {
        setSearchQuery('');
    }, [activeTab]);

    // Initialize Charts on Dashboard Tab
    React.useEffect(() => {
        if (activeTab === 'Dashboard') {
            if (chartInstanceRef.current) chartInstanceRef.current.destroy();
            if (doughnutInstanceRef.current) doughnutInstanceRef.current.destroy();
            if (revenueInstanceRef.current) revenueInstanceRef.current.destroy();
            if (regionInstanceRef.current) regionInstanceRef.current.destroy();
            if (typeInstanceRef.current) typeInstanceRef.current.destroy();
            if (activityInstanceRef.current) activityInstanceRef.current.destroy();

            const activeFieldOrders = fieldOrders.filter(order => {
                const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
                return u && !u.objectData.deleted;
            });

            const paidOrders = activeFieldOrders.filter(o => o.objectData.status === 'PAID');
            const pendingOrders = paidOrders.filter(o => !o.objectData.settled).length;
            const settledOrders = paidOrders.filter(o => o.objectData.settled).length;
            const unpaidOrders = activeFieldOrders.filter(o => o.objectData.status === 'UNPAID' && o.objectData.status !== 'CANCELLED').length;
            const cancelledOrders = activeFieldOrders.filter(o => o.objectData.status === 'CANCELLED').length;

            // Real last-8-months buckets (ending this month) for the Orders
            // and Revenue charts below, instead of the previous hardcoded
            // placeholder numbers - each bucket counts actual orders whose
            // createdAt falls in that month.
            const now = new Date();
            const monthBuckets = Array.from({ length: 8 }, (_, i) => {
                const d = new Date(now.getFullYear(), now.getMonth() - (7 - i), 1);
                return { label: d.toLocaleString('default', { month: 'short' }), year: d.getFullYear(), month: d.getMonth() };
            });
            const ordersByMonth = monthBuckets.map(b => activeFieldOrders.filter(o => {
                const d = new Date(o.createdAt);
                return d.getFullYear() === b.year && d.getMonth() === b.month;
            }).length);
            const revenueByMonth = monthBuckets.map(b => paidOrders.filter(o => {
                const d = new Date(o.createdAt);
                return d.getFullYear() === b.year && d.getMonth() === b.month;
            }).length * 15000);

            if (chartRef.current) {
                chartInstanceRef.current = new Chart(chartRef.current, {
                    type: 'bar',
                    data: {
                        labels: monthBuckets.map(b => b.label),
                        datasets: [{
                            label: 'Orders',
                            data: ordersByMonth,
                            backgroundColor: '#0077be',
                            borderRadius: 4
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                            y: { beginAtZero: true, grid: { color: '#f3f4f6' }, ticks: { font: { size: 9 } } },
                            x: { grid: { display: false }, ticks: { font: { size: 9 } } }
                        }
                    }
                });
            }

            if (doughnutRef.current) {
                doughnutInstanceRef.current = new Chart(doughnutRef.current, {
                    type: 'doughnut',
                    data: {
                        labels: ['Pending', 'Settled', 'Unpaid', 'Cancelled'],
                        datasets: [{
                            data: [pendingOrders, settledOrders, unpaidOrders, cancelledOrders],
                            backgroundColor: ['#f59e0b', '#22c55e', '#ef4444', '#6b7280'],
                            borderWidth: 0
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '70%',
                        plugins: { legend: { display: false } }
                    }
                });
            }

            if (revenueChartRef.current) {
                revenueInstanceRef.current = new Chart(revenueChartRef.current, {
                    type: 'line',
                    data: {
                        labels: monthBuckets.map(b => b.label),
                        datasets: [{
                            label: 'Revenue (TZS)',
                            data: revenueByMonth,
                            borderColor: '#10b981',
                            backgroundColor: 'rgba(16, 185, 129, 0.1)',
                            borderWidth: 2,
                            fill: true,
                            tension: 0.4,
                            pointRadius: 2
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                            y: { beginAtZero: true, grid: { color: '#f3f4f6' }, ticks: { font: { size: 9 } } },
                            x: { grid: { display: false }, ticks: { font: { size: 9 } } }
                        }
                    }
                });
            }

            if (regionChartRef.current) {
                const regionCounts = {};
                activeFieldOrders.forEach(o => {
                    if(o.objectData.region) {
                        regionCounts[o.objectData.region] = (regionCounts[o.objectData.region] || 0) + 1;
                    }
                });
                if (Object.keys(regionCounts).length === 0) regionCounts['Dodoma'] = 1;

                regionInstanceRef.current = new Chart(regionChartRef.current, {
                    type: 'polarArea',
                    data: {
                        labels: Object.keys(regionCounts),
                        datasets: [{
                            data: Object.values(regionCounts),
                            backgroundColor: [
                                'rgba(59, 130, 246, 0.7)',
                                'rgba(16, 185, 129, 0.7)',
                                'rgba(245, 158, 11, 0.7)',
                                'rgba(139, 92, 246, 0.7)',
                                'rgba(236, 72, 153, 0.7)',
                                'rgba(99, 102, 241, 0.7)'
                            ],
                            borderWidth: 1
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { position: 'right', labels: { boxWidth: 8, font: { size: 9 } } } }
                    }
                });
            }

            if (typeChartRef.current) {
                typeInstanceRef.current = new Chart(typeChartRef.current, {
                    type: 'pie',
                    data: {
                        labels: ['Field Report', 'Research Report'],
                        datasets: [{
                            data: [
                                activeFieldOrders.filter(o => o.objectData.reportType === 'Field Report').length,
                                activeFieldOrders.filter(o => o.objectData.reportType === 'Research Report').length
                            ],
                            backgroundColor: ['#3b82f6', '#8b5cf6'],
                            borderWidth: 0
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { position: 'bottom', labels: { boxWidth: 8, font: { size: 9 } } } }
                    }
                });
            }

            if (activityChartRef.current) {
                // Real, derived metrics instead of hardcoded placeholder
                // numbers - each is a percentage of activeFieldOrders so
                // all five axes sit on a comparable 0-100 scale.
                const totalOrdersForActivity = activeFieldOrders.length || 1;
                const totalLogbookSlots = activeFieldOrders.length * 6 || 1;
                const digitizedLogbookCount = logbooks.filter(l => l.objectData.logbookStatus === 'digitized').length;
                const uploadsPct = Math.round((digitizedLogbookCount / totalLogbookSlots) * 100);
                const editsCount = activeFieldOrders.filter(o => o.objectData.internalSupervisorChanged || o.objectData.externalSupervisorChanged).length;
                const editsPct = Math.round((editsCount / totalOrdersForActivity) * 100);
                const settledPct = Math.round((settledOrders / totalOrdersForActivity) * 100);
                const paymentsPct = Math.round((paidOrders.length / totalOrdersForActivity) * 100);
                const downloadsCount = activeFieldOrders.filter(o => o.objectData.reportPdfUrl).length;
                const downloadsPct = Math.round((downloadsCount / totalOrdersForActivity) * 100);

                activityInstanceRef.current = new Chart(activityChartRef.current, {
                    type: 'radar',
                    data: {
                        labels: ['Logbook Uploads', 'Supervisor Edits', 'Settled', 'Payments', 'Report Downloads'],
                        datasets: [{
                            label: 'Order Activity (%)',
                            data: [uploadsPct, editsPct, settledPct, paymentsPct, downloadsPct],
                            backgroundColor: 'rgba(236, 72, 153, 0.2)',
                            borderColor: 'rgba(236, 72, 153, 1)',
                            pointBackgroundColor: 'rgba(236, 72, 153, 1)',
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: { r: { beginAtZero: true, max: 100, ticks: { display: false } } }
                    }
                });
            }
        }
        return () => {
            if (chartInstanceRef.current) chartInstanceRef.current.destroy();
            if (doughnutInstanceRef.current) doughnutInstanceRef.current.destroy();
            if (revenueInstanceRef.current) revenueInstanceRef.current.destroy();
            if (regionInstanceRef.current) regionInstanceRef.current.destroy();
            if (typeInstanceRef.current) typeInstanceRef.current.destroy();
            if (activityInstanceRef.current) activityInstanceRef.current.destroy();
        };
    }, [activeTab, fieldOrders, users, logbooks]);

    const togglePasswordVisibility = (id) => {
        if (!checkAuth('view_password')) return;
        setVisiblePasswords(prev => ({ ...prev, [id]: !prev[id] }));
    };

    const confirmDelete = (user) => {
        if (!checkAuth('delete_user')) return;
        setUserToDelete(user);
        setShowPopup(true);
    };

    const handleDelete = async () => {
        if (userToDelete) {
            try {
                await dbDeleteObject('user', userToDelete.objectId);
                if (userToDelete.objectData?.photoUrl) {
                    dbDeleteUploadedImage(userToDelete.objectData.photoUrl);
                }
                setUsers(users.filter(u => u.objectId !== userToDelete.objectId));
                notify('delete', 'User deleted');
            } catch (e) {
                console.error("Failed to delete user", e);
                notify('error', 'Failed to delete user');
            } finally {
                setShowPopup(false);
                setUserToDelete(null);
            }
        }
    };

    const handleRestoreUser = (user) => {
        if (!checkAuth('restore_user')) return;
        setConfirmDialog({
            title: "Restore User",
            message: "Are you sure you want to restore this user account?",
            icon: "🔄",
            onConfirm: async () => {
                try {
                    await dbUpdateObject('user', user.objectId, { ...user.objectData, deleted: false });
                    setUsers(users.map(u => u.objectId === user.objectId ? { ...u, objectData: { ...u.objectData, deleted: false } } : u));
                    notify('success', 'User restored successfully');
                } catch(e) {
                    console.error("Failed to restore user", e);
                    notify('error', 'Failed to restore user');
                } finally {
                    setConfirmDialog(null);
                }
            }
        });
    };

    const handleApproveRequest = async (request) => {
        if (!checkAuth('approve_password')) return;
        setProcessingRequests(prev => ({ ...prev, [request.objectId]: true }));
        try {
            await dbUpdateObject('password_request', request.objectId, {
                ...request.objectData,
                status: 'approved'
            });
            setPasswordRequests(passwordRequests.map(r => 
                r.objectId === request.objectId ? { ...r, objectData: { ...r.objectData, status: 'approved' } } : r
            ));
            notify('success', 'Password request approved');
        } catch (e) {
            console.error("Failed to approve request", e);
            notify('error', 'Failed to approve request');
        } finally {
            setProcessingRequests(prev => {
                const next = { ...prev };
                delete next[request.objectId];
                return next;
            });
        }
    };

    const getOrdersWithUserDetails = (filterFn, includeResearch = false) => {
        const source = includeResearch
            ? [...fieldOrders, ...researchOrders].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
            : fieldOrders;
        return source.filter(filterFn).filter(order => {
            const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
            return u && !u.objectData.deleted;
        }).map(order => {
            const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
            return { ...order, userDetails: u };
        });
    };

    // Builds the report cover-page style detail fields for an order. Five
    // fields (short form of course, course name, course code, department,
    // sex) are the same for every single order, so they're fixed defaults
    // rather than pulled from any data - everything else is specific to
    // this order/student, shown in capital letters throughout.
    const getOrderDetailsFields = (order) => {
        let intSup = null, extSup = null;
        try { intSup = order.objectData.internalSupervisor ? JSON.parse(order.objectData.internalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}
        try { extSup = order.objectData.externalSupervisor ? JSON.parse(order.objectData.externalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}

        const up = (v) => (v || '').toString().toUpperCase();
        const supText = (sup) => sup ? `${up(sup.name)}, (${up(sup.position)})` : 'NOT ASSIGNED';

        return [
            { label: 'Host Institution', value: up(order.objectData.organizationName) },
            { label: 'Location', value: `${up(order.objectData.region)}, ${up(order.objectData.district)}` },
            { label: 'Internal Supervisor', value: supText(intSup) },
            { label: 'External Supervisor', value: supText(extSup) },
            { label: 'Registration Number', value: up(order.objectData.regNumber) },
            { label: 'Course', value: up(order.userDetails?.objectData?.course) },
            { label: 'Short form of course', value: 'BCOM' },
            { label: 'Course Name', value: 'FIELD PRACTICAL TRAINING WITH RESEARCH COMPONENT' },
            { label: 'Course Code', value: 'MG 313' },
            { label: 'Department', value: 'BUSINESS ADMINISTRATION AND MANAGEMENT' },
            { label: 'Sex', value: 'M / F' },
            { label: 'Website', value: '' }
        ];
    };

    const getOrderDetailsText = (order) => getOrderDetailsFields(order).map(f => `${f.label}: ${f.value}`).join('\n');

    const applySearch = (items, fieldsFunc) => {
        if (!searchQuery) return items;
        const query = searchQuery.toLowerCase();
        return items.filter(item => {
            const fields = fieldsFunc(item);
            return fields.some(field => field && field.toLowerCase().includes(query));
        });
    };

    // Quietly preloads the full-size raw/digitized images for whichever
    // Logbooks page is currently visible, so by the time an admin actually
    // clicks a row to view an image, the browser already has it cached and
    // the viewer opens instantly instead of waiting on a fetch.
    React.useEffect(() => {
        if (activeTab !== 'Logbooks') return;
        const filteredLogOrders = applySearch(
            getOrdersWithUserDetails(o => o.objectData.status !== 'CANCELLED'),
            o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]
        );
        const pageOrders = paginate(filteredLogOrders, 'logbooks');
        const orderIds = new Set(pageOrders.map(o => o.objectId));
        const urlsToPrefetch = logbooks
            .filter(l => orderIds.has(l.objectData.orderId))
            .map(l => l.objectData.logbookStatus === 'digitized' ? l.objectData.digitizedImage : l.objectData.rawImage)
            .filter(url => typeof url === 'string' && url.startsWith('http'));

        urlsToPrefetch.forEach(url => {
            const img = new Image();
            img.src = url;
        });
    }, [activeTab, currentPage.logbooks, logbooks, fieldOrders, users, searchQuery]);

    const handleToggleOrderStatus = async (order) => {
        if (!checkAuth('toggle_paid')) return;
        const newStatus = order.objectData.status === 'UNPAID' ? 'PAID' : 'UNPAID';
        try {
            const updatedData = { ...order.objectData, status: newStatus };

            // Assign this order's permanent display number exactly once,
            // right when it first becomes PAID, and store it on the row
            // itself. Every screen (student dashboard included) can then
            // just read objectData.orderNumber directly forever after,
            // instead of fetching and re-scanning every paid order on the
            // entire platform on every single dashboard load.
            if (newStatus === 'PAID' && !order.objectData.orderNumber) {
                const existingNumbers = fieldOrders
                    .map(o => o.objectData.orderNumber)
                    .filter(Boolean)
                    .map(n => orderNumberSeq(n))
                    .filter(n => !isNaN(n));
                const nextNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 1;
                updatedData.orderNumber = makeOrderNumber(false, nextNumber);
            }

            await dbUpdateObject('field_report_order', order.objectId, updatedData);
            
            if (newStatus === 'PAID') {
                await dbCreateObject('notification', {
                    regNumber: order.objectData.regNumber,
                    title: 'Payment Confirmed',
                    message: `Your TZS 15,000 payment for Field Report Order has been confirmed. Your Report will now start to be written.`,
                    isRead: false,
                    icon: 'badge-check'
                });
            }
            
            setFieldOrders(fieldOrders.map(o => 
                o.objectId === order.objectId ? { ...o, objectData: updatedData } : o
            ));
            notify(newStatus === 'PAID' ? 'success' : 'warning', `Order marked as ${newStatus}`);
        } catch(e) {
            console.error("Failed to update status", e);
            notify('error', 'Failed to update order status');
        }
    };

    // ---- Research Report Orders -------------------------------------
    const getResearchOrdersWithUserDetails = (filterFn) => {
        return researchOrders.filter(filterFn).filter(order => {
            const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
            return u && !u.objectData.deleted;
        }).map(order => {
            const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
            return { ...order, userDetails: u };
        });
    };

    const getResearchOrderTitle = (order) => decodeEntities(order.objectData.researchTitle || '').trim();

    const handleToggleResearchStatus = async (order) => {
        if (!checkAuth('toggle_paid')) return;
        const newStatus = order.objectData.status === 'UNPAID' ? 'PAID' : 'UNPAID';
        try {
            const updatedData = { ...order.objectData, status: newStatus };
            // Research orders get their own permanent number series (HR0801-RR01, HR0801-RR02...)
            if (newStatus === 'PAID' && !order.objectData.orderNumber) {
                const existing = researchOrders
                    .map(o => o.objectData.orderNumber)
                    .filter(Boolean)
                    .map(n => orderNumberSeq(n))
                    .filter(n => !isNaN(n));
                const next = existing.length > 0 ? Math.max(...existing) + 1 : 1;
                updatedData.orderNumber = makeOrderNumber(true, next);
            }
            await dbUpdateObject('field_report_order', order.objectId, updatedData);
            if (newStatus === 'PAID') {
                await dbCreateObject('notification', {
                    regNumber: order.objectData.regNumber,
                    title: 'Payment Confirmed',
                    message: `Your ${formatTZS(order.objectData.amount || getOrderAmount(order.objectData))} payment for Research Report Order has been confirmed. Your Report will now start to be written.`,
                    isRead: false,
                    icon: 'badge-check'
                });
            }
            setResearchOrders(prev => prev.map(o => o.objectId === order.objectId ? { ...o, objectData: updatedData } : o));
            setSelectedResearchOrderForDetails(prev => prev && prev.objectId === order.objectId ? { ...prev, objectData: updatedData } : prev);
            notify(newStatus === 'PAID' ? 'success' : 'warning', `Order marked as ${newStatus}`);
        } catch (e) {
            console.error('Failed to update research order status', e);
            notify('error', 'Failed to update order status');
        }
    };

    const handleDeleteResearchOrder = (orderId) => {
        if (!checkAuth('delete_order')) return;
        setConfirmDialog({
            title: "Delete Order",
            message: "Are you sure you want to delete this order?",
            icon: "🗑️",
            onConfirm: async () => {
                try {
                    await dbDeleteObject('field_report_order', orderId);
                    setResearchOrders(prev => prev.filter(o => o.objectId !== orderId));
                    setSelectedResearchOrderForDetails(prev => prev && prev.objectId === orderId ? null : prev);
                    notify('delete', 'Order deleted');
                } catch (e) {
                    console.error('Failed to delete research order', e);
                    notify('error', 'Failed to delete order');
                } finally {
                    setConfirmDialog(null);
                }
            }
        });
    };

    const openEditResearchTitle = (order) => {
        if (!checkAuth('edit_research_title')) return;
        setEditTitleValue(getResearchOrderTitle(order));
        setEditingTitleOrder(order);
    };

    const handleSaveResearchTitle = async () => {
        if (!editingTitleOrder || isSavingTitle) return;
        const newTitle = editTitleValue.trim();
        setIsSavingTitle(true);
        try {
            const hadTitle = !!getResearchOrderTitle(editingTitleOrder);
            const updatedData = { ...editingTitleOrder.objectData, researchTitle: newTitle };
            // A title is part of the report's checklist, so adding one can be
            // what finally completes (settles) the order.
            const nowSettled = isResearchSettled(updatedData, parseOrderProgress(updatedData));
            if (nowSettled !== !!updatedData.settled) {
                updatedData.settled = nowSettled;
                if (!nowSettled && updatedData.reportPdfUrl) {
                    dbDeleteUploadedImage(updatedData.reportPdfUrl);
                    updatedData.reportPdfUrl = null;
                }
            }
            await dbUpdateObject('field_report_order', editingTitleOrder.objectId, updatedData);
            await dbCreateObject('notification', {
                regNumber: editingTitleOrder.objectData.regNumber,
                title: hadTitle ? 'Research Title Updated' : 'Research Title Added',
                message: hadTitle ? 'Your research title has been updated.' : 'Your research title has been added to your Research Report.',
                isRead: false,
                icon: 'pen-line'
            });
            if (nowSettled && !editingTitleOrder.objectData.settled) {
                await dbCreateObject('notification', {
                    regNumber: editingTitleOrder.objectData.regNumber,
                    title: 'Order Completed',
                    message: 'Great news! Your Research Report is fully completed and ready for download.',
                    isRead: false,
                    icon: 'circle-check'
                });
            }
            // Re-read what actually got saved (the database escapes some characters).
            setResearchOrders(prev => prev.map(o => o.objectId === editingTitleOrder.objectId ? { ...o, objectData: updatedData } : o));
            setSelectedResearchOrderForDetails(prev => prev && prev.objectId === editingTitleOrder.objectId ? { ...prev, objectData: updatedData } : prev);
            setEditingTitleOrder(null);
            notify('success', hadTitle ? 'Research title updated' : 'Research title added');
        } catch (e) {
            console.error('Failed to save research title', e);
            notify('error', 'Failed to save the new title');
            setInfoDialog({ title: 'Save Failed', message: 'The new title could not be saved. Please try again.', icon: '⚠️' });
        } finally {
            setIsSavingTitle(false);
        }
    };

    // Grow the edit box so the whole title is always visible.
    React.useLayoutEffect(() => {
        const el = editTitleRef.current;
        if (el) {
            el.style.height = 'auto';
            el.style.height = el.scrollHeight + 'px';
        }
    }, [editTitleValue, editingTitleOrder]);

    const handleRestoreOrder = (order) => {
        if (!checkAuth('restore_order')) return;
        setConfirmDialog({
            title: "Restore Order",
            message: "Are you sure you want to restore this order? It will return exactly as it was, with all its progress, logbooks and report kept.",
            icon: "🔄",
            onConfirm: async () => {
                try {
                    // Nothing is deleted or reset: logbooks, progress ticks,
                    // supervisors, the uploaded report and every other field
                    // stay as they were. Only the CANCELLED status changes.
                    // The status it had before cancelling is used when known;
                    // for orders cancelled earlier (before that was recorded)
                    // an order number means it had been paid, otherwise it was
                    // still unpaid.
                    const od = order.objectData;
                    const restoredStatus = od.statusBeforeCancel && od.statusBeforeCancel !== 'CANCELLED'
                        ? od.statusBeforeCancel
                        : (od.orderNumber ? 'PAID' : 'UNPAID');
                    const { statusBeforeCancel, ...rest } = od;
                    const newObjectData = { ...rest, status: restoredStatus };
                    await dbUpdateObject('field_report_order', order.objectId, newObjectData);
                    applyOrderData(order.objectId, newObjectData);
                    notify('success', 'Order restored successfully');
                } catch (e) {
                    console.error("Failed to restore order", e);
                    notify('error', 'Failed to restore order');
                } finally {
                    setConfirmDialog(null);
                }
            }
        });
    };

    const handleDeleteOrder = (orderId) => {
        if (!checkAuth('delete_order')) return;
        setConfirmDialog({
            title: "Delete Order",
            message: "Are you sure you want to delete this order?",
            icon: "🗑️",
            onConfirm: async () => {
                try {
                    const orderToDelete = fieldOrders.find(o => o.objectId === orderId);
                    await dbDeleteObject('field_report_order', orderId);
                    if (orderToDelete?.objectData?.reportPdfUrl) {
                        dbDeleteUploadedImage(orderToDelete.objectData.reportPdfUrl);
                    }
                    setFieldOrders(fieldOrders.filter(o => o.objectId !== orderId));
                    notify('delete', 'Order deleted');
                } catch(e) {
                    console.error("Failed to delete order", e);
                    notify('error', 'Failed to delete order');
                } finally {
                    setConfirmDialog(null);
                }
            }
        });
    };

    const isIAAOrderId = (orderId) => {
        const o = allOrders.find(x => x.objectId === orderId);
        const u = o ? users.find(usr => usr.objectData.regNumber === o.objectData.regNumber) : null;
        return u?.objectData?.university === "Institute of Accountancy Arusha";
    };

    // Uploading Logbook has a fixed 6 tasks for every student, but IAA
    // students call them "Page 1"-"Page 6" on their own tracking screen
    // instead of "Week 1"-"Week 6", and can add up to 4 more themselves
    // ("Page 7" through "Page 10", counted by order.objectData.extraWeeks
    // .length). Every place that walks "Uploading Logbook" subSteps for a
    // specific order uses this so the admin side always shows exactly
    // what the student added and exactly what it's called for them.
    //
    // "Page" replaced an earlier "Week" naming for IAA (including for the
    // extra slots), so a slot's label here is always derived fresh from
    // its position - never from whatever text a student's order/logbook
    // record happens to have saved historically. Finding an
    // already-uploaded logbook for a label does still need to accept
    // that old "Week N" key too - see findLogbookForOrder - so students
    // who uploaded before the rename don't lose what they uploaded.
    const getLogbookSubSteps = (orderId) => {
        const o = allOrders.find(x => x.objectId === orderId);
        const extraCount = Array.isArray(o?.objectData?.extraWeeks) ? o.objectData.extraWeeks.length : 0;
        const isIAAOrder = isIAAOrderId(orderId);
        const base = isIAAOrder
            ? ["Page 1", "Page 2", "Page 3", "Page 4", "Page 5", "Page 6"]
            : ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"];
        const extra = Array.from({ length: extraCount }, (_, i) => (isIAAOrder ? `Page ${7 + i}` : `Week ${7 + i}`));
        return [...base, ...extra];
    };
    const legacyLogbookLabel = (label, isIAAOrder) => {
        if (!isIAAOrder) return null;
        const m = /^Page (\d+)$/.exec(label || '');
        return m ? `Week ${m[1]}` : null;
    };
    const findLogbookForOrder = (orderId, label) => {
        const direct = logbooks.find(l => l.objectData.orderId === orderId && l.objectData.week === label);
        if (direct) return direct;
        const legacy = legacyLogbookLabel(label, isIAAOrderId(orderId));
        return legacy ? logbooks.find(l => l.objectData.orderId === orderId && l.objectData.week === legacy) : null;
    };
    const isResearchOrderId = (orderId) => researchOrders.some(o => o.objectId === orderId);
    const getStepsForOrder = (orderId) => {
        if (isResearchOrderId(orderId)) return researchStepsData;
        const isIAAOrder = isIAAOrderId(orderId);
        const base = isIAAOrder ? iaaAdminDashboardStepsData : adminDashboardStepsData;
        return base.map(step =>
            step.title === "Uploading Logbook" ? { ...step, subSteps: getLogbookSubSteps(orderId) } : step
        );
    };

    // Tracking Logic
    const initializeProgress = (order) => {
        let prog = {};
        if (order.objectData?.progress) {
            try {
                prog = typeof order.objectData.progress === 'string' ? JSON.parse(order.objectData.progress.replace(/&quot;/g, '"')) : order.objectData.progress;
            } catch (e) { prog = {}; }
        }
        prog = prog || {};
        // Fill in any step/task this order's structure has but its saved
        // progress doesn't (e.g. an IAA order saved before IAA got its own
        // chapters), so toggling and the settle check never hit a missing
        // entry. Existing ticks are kept as they are.
        getStepsForOrder(order.objectId).forEach((step) => {
            if (!prog[step.title]) prog[step.title] = {};
            step.subSteps.forEach(sub => { if (prog[step.title][sub] === undefined) prog[step.title][sub] = false; });
        });
        return prog;
    };

    const checkIsSettled = (prog, currentOrderId) => {
        const researchOrder = researchOrders.find(o => o.objectId === currentOrderId);
        if (researchOrder) return isResearchSettled(researchOrder.objectData, prog);
        const currentLogbooks = logbooks.filter(l => l.objectData.orderId === currentOrderId);
        for (let step of getStepsForOrder(currentOrderId)) {
            if (step.title === "Uploading Your Complete Report") continue;
            if (step.title === "Uploading Logbook") {
                for (let sub of step.subSteps) {
                    const log = findLogbookForOrder(currentOrderId, sub);
                    if (!log || log.objectData.logbookStatus !== 'digitized') return false;
                }
            } else {
                for (let sub of step.subSteps) {
                    if (!prog[step.title] || !prog[step.title][sub]) {
                        return false;
                    }
                }
            }
        }
        return true;
    };

    const executeToggleSubStep = async (order, stepTitle, subStep, currentProg, isTurningOff) => {
        currentProg[stepTitle][subStep] = !isTurningOff;
        const isSettled = checkIsSettled(currentProg, order.objectId);

        try {
            const newObjectData = {
                ...order.objectData,
                progress: JSON.stringify(currentProg),
                settled: isSettled
            };
            
            if (order.objectData.settled && !isSettled) {
                if (order.objectData.reportPdfUrl) {
                    dbDeleteUploadedImage(order.objectData.reportPdfUrl);
                }
                newObjectData.reportPdfUrl = null;
            }

            await dbUpdateObject('field_report_order', order.objectId, newObjectData);
            
            if (isSettled && !order.objectData.settled) {
                await dbCreateObject('notification', {
                    regNumber: order.objectData.regNumber,
                    title: 'Order Completed',
                    message: order.objectData.reportType === 'Research Report' ? 'Great news! Your Research Report is fully completed and ready for download.' : `Great news! Your report for ${order.objectData.organizationName} is fully completed and ready for download.`,
                    isRead: false,
                    icon: 'circle-check'
                });
            } else if (!isTurningOff) {
                await dbCreateObject('notification', {
                    regNumber: order.objectData.regNumber,
                    title: 'Task Completed',
                    message: order.objectData.reportType === 'Research Report' ? (subStep === stepTitle ? `Your ${subStep} is completed.` : `Your ${subStep} is completed in ${stepTitle}.`) : `Your ${subStep} is completed in ${stepTitle}.`,
                    isRead: false,
                    icon: getAdminStepIcon(stepTitle)
                });
            }
            
            const updatedOrder = { ...order, objectData: newObjectData };
            applyOrderData(order.objectId, updatedOrder.objectData);
            if (isSettled && !order.objectData.settled) {
                notify('success', 'Order completed and moved to Settled Orders');
            } else if (isTurningOff) {
                notify('warning', `${subStep} unmarked`);
            } else {
                notify('success', `${subStep} marked as completed`);
            }
            if (trackingOrder && trackingOrder.objectId === order.objectId) {
                if (isSettled && !order.objectData.settled) {
                    setTrackingOrder(null);
                    setInfoDialog({
                        title: "Order Completed",
                        message: "The order is fully completed and has been successfully moved to Settled Orders.",
                        icon: "✅"
                    });
                } else if (!isSettled && order.objectData.settled) {
                    setTrackingOrder(null);
                } else {
                    setTrackingOrder(updatedOrder);
                }
            }
        } catch(e) {
            console.error(e);
            notify('error', 'Failed to update the task');
        }
    };

    const handleToggleSubStep = async (order, stepTitle, subStep) => {
        if (!checkAuth('pending_orders') && !checkAuth('settled_orders')) return;
        if (stepTitle === "Uploading Logbook") return; 
        
        const currentProg = initializeProgress(order);
        currentProg[stepTitle] = currentProg[stepTitle] || {};
        const isTurningOff = currentProg[stepTitle][subStep];

        if (order.objectData.settled && isTurningOff) {
            setUnmarkDialog({
                order,
                stepTitle,
                subStep,
                currentProg,
                isTurningOff
            });
            return;
        }

        await executeToggleSubStep(order, stepTitle, subStep, currentProg, isTurningOff);
    };

    const handleUploadReport = (order) => {
        if (!checkAuth('settled_orders')) return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/pdf';
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (file) {
                const updatedOrderData = { ...order.objectData, isUploading: true };
                applyOrderData(order.objectId, updatedOrderData);
                
                const reader = new FileReader();
                reader.onload = async (ev) => {
                    const base64Pdf = ev.target.result;
                    try {
                        // Upload to Supabase Storage instead of storing the
                        // full PDF inline - report PDFs are often several
                        // MB, so keeping them inline meant every query that
                        // touched this order (dashboards, admin tables,
                        // background syncs) pulled the entire file along
                        // with it every time, even when nobody asked to
                        // view it. Falls back to inline base64 if Storage
                        // isn't set up yet, so uploading still works.
                        let reportPdfValue = base64Pdf;
                        try {
                            reportPdfValue = await dbUploadFile('reports', base64Pdf);
                        } catch (uploadErr) {
                            console.error("Storage upload failed, keeping inline PDF:", uploadErr);
                        }

                        // Clean up a previous report file in Storage, if any,
                        // now that it's being replaced.
                        if (order.objectData.reportPdfUrl) {
                            dbDeleteUploadedImage(order.objectData.reportPdfUrl);
                        }

                        const finalObjectData = {
                            ...updatedOrderData,
                            isUploading: false,
                            reportPdfUrl: reportPdfValue
                        };
                        await dbUpdateObject('field_report_order', order.objectId, finalObjectData);
                        applyOrderData(order.objectId, finalObjectData);
                        notify('success', 'Report uploaded successfully');
                    } catch(err) {
                        console.error(err);
                        notify('error', 'Failed to upload the report');
                    }
                };
                reader.readAsDataURL(file);
            }
        };
        input.click();
    };

    const handleDigitizeUpload = (logbookId) => {
        if (!checkAuth('logbooks')) return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (file) {
                setDigitizingState(prev => ({ ...prev, [logbookId]: 'DIGITIZING' }));
                const reader = new FileReader();
                reader.onload = async (ev) => {
                    const img = new Image();
                    img.onerror = () => {
                        notify('error', 'Invalid image format or corrupted file. Please try another image.');
                        setDigitizingState(prev => {
                            const next = { ...prev };
                            delete next[logbookId];
                            return next;
                        });
                    };
                    img.onload = async () => {
                        try {
                            const canvas = document.createElement('canvas');
                            let width = img.width;
                            let height = img.height;
                            // 950px is still comfortably readable for a scanned
                            // logbook page's handwriting/text, but noticeably
                            // fewer pixels to encode than the original photo -
                            // most of the size reduction comes from this
                            // resize, not from lowering visual quality.
                            const max_size = 950;
                            if (width > height && width > max_size) {
                                height *= max_size / width;
                                width = max_size;
                            } else if (height > max_size) {
                                width *= max_size / height;
                                height = max_size;
                            }
                            canvas.width = width;
                            canvas.height = height;
                            const ctx = canvas.getContext('2d');
                            ctx.fillStyle = "#ffffff";
                            ctx.fillRect(0, 0, width, height);
                            ctx.drawImage(img, 0, 0, width, height);

                            // High-quality WebP (0.92 - visually indistinguishable
                            // from the source, no added compression artifacts).
                            // WebP's encoding is simply more efficient than JPEG
                            // at the same visual quality, so the file still ends
                            // up meaningfully smaller in KB purely from the
                            // format + the resize above - not from degrading
                            // quality. Falls back to JPEG at the same quality
                            // level if a browser's canvas doesn't support WebP
                            // output (silently produces PNG instead, which this
                            // detects and avoids).
                            let base64Image = canvas.toDataURL('image/webp', 0.92);
                            if (!base64Image.startsWith('data:image/webp')) {
                                base64Image = canvas.toDataURL('image/jpeg', 0.92);
                            }

                            // Upload to Supabase Storage instead of storing
                            // the base64 string inline - this is what keeps
                            // every future logbook query lightweight, since
                            // it no longer carries the image bytes with it.
                            // Falls back to the inline base64 if Storage
                            // isn't set up yet, so digitizing still works.
                            let digitizedImageValue = base64Image;
                            try {
                                digitizedImageValue = await dbUploadImage('logbooks/digitized', base64Image);
                            } catch (e) {
                                console.error("Storage upload failed, keeping inline image:", e);
                            }
                            
                            const log = logbooks.find(l => l.objectId === logbookId);
                            if(log) {
                                // Clean up both the raw upload and any
                                // previous digitized copy in Storage now
                                // that they're being replaced/removed.
                                if (log.objectData.rawImage) {
                                    dbDeleteUploadedImage(log.objectData.rawImage);
                                }
                                if (log.objectData.digitizedImage) {
                                    dbDeleteUploadedImage(log.objectData.digitizedImage);
                                }
                                const newObj = {
                                    ...log.objectData,
                                    digitizedImage: digitizedImageValue,
                                    // The raw upload has served its purpose once
                                    // digitized - delete it from the database so
                                    // only the digitized copy remains, and the
                                    // RAW button disappears from the table.
                                    rawImage: null,
                                    logbookStatus: 'digitized'
                                };
                                await dbUpdateObject('logbook', logbookId, newObj);
                                notify('success', 'Logbook digitized successfully');
                                
                                setLogbooks(prev => {
                                    const nextLogs = prev.map(l => l.objectId === logbookId ? { ...l, objectData: newObj } : l);
                                    
                                    const orderToUpdate = allOrders.find(o => o.objectId === log.objectData.orderId);
                                    if (orderToUpdate && !orderToUpdate.objectData.settled) {
                                        let currentProg = {};
                                        try { currentProg = typeof orderToUpdate.objectData.progress === 'string' ? JSON.parse(orderToUpdate.objectData.progress.replace(/&quot;/g, '"')) : orderToUpdate.objectData.progress; } catch(e){}
                                        if (!currentProg["Uploading Logbook"]) {
                                            getStepsForOrder(orderToUpdate.objectId).forEach((step) => {
                                                currentProg[step.title] = {};
                                                step.subSteps.forEach(sub => currentProg[step.title][sub] = false);
                                            });
                                        }
                                        
                                        let isSettled = true;
                                        for (let step of getStepsForOrder(orderToUpdate.objectId)) {
                                            if (step.title === "Uploading Your Complete Report") continue;
                                            if (step.title === "Uploading Logbook") {
                                                for (let sub of step.subSteps) {
                                                    const legacySub = isIAAOrderId(orderToUpdate.objectId) ? sub.replace('Page', 'Week') : null;
                                                    const l = nextLogs.find(lg => lg.objectData.orderId === orderToUpdate.objectId && (lg.objectData.week === sub || (legacySub && lg.objectData.week === legacySub)));
                                                    if (!l || String(l.objectData.logbookStatus).toLowerCase() !== 'digitized') { isSettled = false; break; }
                                                }
                                            } else {
                                                for (let sub of step.subSteps) {
                                                    if (!currentProg[step.title] || !currentProg[step.title][sub]) {
                                                        isSettled = false; break;
                                                    }
                                                }
                                            }
                                            if (!isSettled) break;
                                        }
                                        
                                        if (isSettled) {
                                            const finalOrderData = { ...orderToUpdate.objectData, settled: true };
                                            dbUpdateObject('field_report_order', orderToUpdate.objectId, finalOrderData).then(() => {
                                                dbCreateObject('notification', {
                                                    regNumber: orderToUpdate.objectData.regNumber,
                                                    title: 'Order Completed',
                                                    message: `Great news! Your report for ${orderToUpdate.objectData.organizationName} is fully completed and ready for download.`,
                                                    isRead: false,
                                                    icon: 'circle-check'
                                                });
                                                setFieldOrders(orders => orders.map(o => o.objectId === orderToUpdate.objectId ? { ...o, objectData: finalOrderData } : o));
                                                setInfoDialog({
                                                    title: "Order Completed",
                                                    message: "The order is fully completed and has been successfully moved to Settled Orders.",
                                                    icon: "✅"
                                                });
                                                if (trackingOrder && trackingOrder.objectId === orderToUpdate.objectId) {
                                                    setTrackingOrder(null);
                                                }
                                            });
                                        }
                                    }
                                    return nextLogs;
                                });
                            }
                        } catch(err) {
                            console.error("Upload error: ", err);
                            notify('error', 'Failed to upload digitized logbook');
                        } finally {
                            setDigitizingState(prev => {
                                const next = { ...prev };
                                delete next[logbookId];
                                return next;
                            });
                        }
                    };
                    img.src = ev.target.result;
                };
                reader.onerror = () => {
                    setDigitizingState(prev => {
                        const next = { ...prev };
                        delete next[logbookId];
                        return next;
                    });
                };
                reader.readAsDataURL(file);
            }
        };
        input.click();
    };

    const getStepStatus = (prog, stepTitle, subSteps, orderId) => {
        if (stepTitle === "Uploading Your Complete Report") {
            const order = allOrders.find(o => o.objectId === orderId);
            if (!order) return 'Pending';
            if (order.objectData?.settled && order.objectData?.reportPdfUrl) return 'Completed';
            if (order.objectData?.settled && !order.objectData?.reportPdfUrl) return 'In Progress';
            return 'Pending';
        }

        const researchOrder = researchOrders.find(o => o.objectId === orderId);
        if (researchOrder) {
            const done = subSteps.filter(sub => isResearchSubDone(researchOrder.objectData, prog, stepTitle, sub)).length;
            return done === 0 ? 'Pending' : done === subSteps.length ? 'Completed' : 'In Progress';
        }

        let completedCount = 0;
        if (stepTitle === "Uploading Logbook") {
            completedCount = subSteps.filter(sub => {
                const log = findLogbookForOrder(orderId, sub);
                return log && log.objectData.logbookStatus === 'digitized';
            }).length;
        } else if (stepTitle === "My Supervisors") {
            const order = fieldOrders.find(o => o.objectId === orderId);
            if (order) {
                if (order.objectData.internalSupervisor) completedCount++;
                if (order.objectData.externalSupervisor) completedCount++;
            }
        } else {
            completedCount = subSteps.filter(sub => prog[stepTitle] && prog[stepTitle][sub]).length;
        }
        
        if (completedCount === 0) return 'Pending';
        if (completedCount === subSteps.length) return 'Completed';
        return 'In Progress';
    };

    const renderSearchHeader = (title, titleAction) => (
        <div className="sticky top-0 z-20 bg-gray-50 pb-2 pt-0 shrink-0">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <h1 className="text-lg font-bold text-[var(--primary-color)]">{title}</h1>
                    {titleAction}
                </div>
                <div className="relative max-w-xs w-full">
                    <input 
                        type="text"
                        placeholder="Search here..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-white border border-gray-200 rounded-lg pl-8 pr-3 py-1.5 text-[11px] focus:outline-none focus:border-[var(--primary-color)] focus:ring-1 focus:ring-[var(--primary-color)] shadow-sm"
                    />
                    <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400">
                        <div className="icon-search text-xs"></div>
                    </div>
                </div>
            </div>
        </div>
    );

    const renderOrdersTable = (orders, actionType) => (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col flex-1 min-h-0 mt-4 relative">
            <div className="flex-1 overflow-auto edge-scrollbar">
                <table className="w-full text-left text-sm whitespace-nowrap border-collapse">
                    <thead className="bg-gray-100 text-gray-700 font-semibold uppercase text-[9px] tracking-wider sticky top-0 z-10 shadow-[0_1px_0_rgba(229,231,235,1)]">
                        <tr>
                            <th className="px-3 py-2 bg-gray-100">Progress</th>
                            <th className="px-3 py-2 bg-gray-100">Profile</th>
                            <th className="px-3 py-2 bg-gray-100">Name</th>
                            <th className="px-3 py-2 bg-gray-100">Reg Number</th>
                            {actionType !== 'cancelled' && <th className="px-3 py-2 bg-gray-100">Order No</th>}
                            <th className="px-3 py-2 bg-gray-100">Organization</th>
                            <th className="px-3 py-2 bg-gray-100">Location</th>
                            <th className="px-3 py-2 bg-gray-100">Duration</th>
                            <th className="px-3 py-2 text-center bg-gray-100">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {orders.length === 0 ? (
                            <tr>
                                <td colSpan={actionType === 'cancelled' ? 8 : 9} className="px-3 py-8 text-center text-gray-500">
                                    <div className="flex flex-col items-center gap-2">
                                        <div className="icon-search text-3xl opacity-20"></div>
                                        <span>No orders found.</span>
                                    </div>
                                </td>
                            </tr>
                        ) : (
                            orders.map((order, i) => (
                                <tr key={i} className="hover:bg-blue-50/50 transition-colors cursor-pointer group" onClick={() => { 
                                    if ((!actionType && checkAuth('pending_orders')) || (actionType === 'settled' && checkAuth('settled_orders'))) {
                                        setTrackingOrder(order); 
                                    }
                                }}>
                                    <td className="px-3 py-2">
                                        {(() => {
                                            const { pct, color, textColor, status } = calculateOrderProgress(order.objectData, order.objectId, logbooks, isIAAOrderId(order.objectId));
                                            return (
                                                <div className="flex flex-col gap-1 w-[80px]">
                                                    <div className="flex justify-between items-end">
                                                        <span className={`text-[9px] font-bold ${textColor}`}>{status}</span>
                                                        <span className="text-[9px] font-bold text-gray-600">{pct}%</span>
                                                    </div>
                                                    <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden flex">
                                                        <div className={`${color} h-full rounded-full`} style={{ width: `${pct}%` }}></div>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </td>
                                    <td className="px-3 py-2">
                                        <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                            {order.userDetails.objectData?.photoUrl ? (
                                                <img src={order.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" />
                                            ) : (
                                                <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-3 py-2 font-medium text-gray-900 text-[11px]">{order.userDetails.objectData?.fullName || 'Unknown'}</td>
                                    <td className="px-3 py-2 font-mono text-[10px] text-gray-600">{order.objectData.regNumber}</td>
                                    {actionType !== 'cancelled' && (
                                        <td className="px-3 py-2 font-mono text-[10px] font-bold text-[var(--primary-color)]">
                                            {getOrderNumber(order)}
                                        </td>
                                    )}
                                    {order.objectData.reportType === 'Research Report' ? (
                                        <>
                                            <td className="px-3 py-2 text-[11px] font-bold text-[var(--primary-color)]">Research Report</td>
                                            <td className="px-3 py-2 text-[10px] text-gray-400">-</td>
                                            <td className="px-3 py-2 text-[10px] text-gray-400">-</td>
                                        </>
                                    ) : (
                                        <>
                                            <td className="px-3 py-2 max-w-[130px] truncate text-gray-700 text-[11px]" title={order.objectData.organizationName}>{order.objectData.organizationName}</td>
                                            <td className="px-3 py-2 text-[10px] text-gray-500">{order.objectData.region}, {order.objectData.district}</td>
                                            <td className="px-3 py-2 text-[10px] text-gray-500">{order.objectData.startDate} -<br/>{order.objectData.endDate}</td>
                                        </>
                                    )}
                                    {actionType === null && (
                                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                onClick={() => { if (checkAuth('pending_orders')) { order.objectData.reportType === 'Research Report' ? setSelectedResearchOrderForDetails(order) : setDetailsPopupOrder(order); } }}
                                                className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-2 py-1 rounded text-[10px] font-bold transition-colors shadow-sm inline-flex items-center gap-1"
                                            >
                                                <div className="icon-file-text text-xs"></div> DETAILS
                                            </button>
                                        </td>
                                    )}
                                    {actionType === 'settled' && (
                                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                            {order.objectData.isUploading ? (
                                                <span className="text-[var(--primary-color)] flex items-center justify-center gap-1 font-semibold text-xs">
                                                    <div className="icon-loader animate-spin"></div> Uploading...
                                                </span>
                                            ) : order.objectData.reportPdfUrl ? (
                                                <div className="flex items-center justify-center gap-2">
                                                    <button onClick={() => {
                                                        const pdfUrl = order.objectData.reportPdfUrl;
                                                        const isBase64 = pdfUrl.startsWith('data:');
                                                        try {
                                                            const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
                                                            if (isMobile && isBase64) {
                                                                // Legacy reports still stored inline as base64 need
                                                                // converting to a blob URL for mobile browsers to
                                                                // open them reliably.
                                                                const parts = pdfUrl.split(';base64,');
                                                                const contentType = parts[0].split(':')[1];
                                                                const raw = window.atob(parts[1]);
                                                                const rawLength = raw.length;
                                                                const uInt8Array = new Uint8Array(rawLength);
                                                                for (let j = 0; j < rawLength; ++j) {
                                                                    uInt8Array[j] = raw.charCodeAt(j);
                                                                }
                                                                const blob = new Blob([uInt8Array], { type: contentType });
                                                                const blobUrl = URL.createObjectURL(blob);
                                                                window.open(blobUrl, '_blank');
                                                            } else if (isMobile) {
                                                                // Already a real Storage URL - just open it directly,
                                                                // no conversion needed.
                                                                window.open(pdfUrl, '_blank');
                                                            } else {
                                                                const pdfWindow = window.open("");
                                                                pdfWindow.document.write(`<iframe width='100%' height='100%' style='border:none;margin:0;padding:0;' src='${pdfUrl}'></iframe>`);
                                                            }
                                                        } catch (e) {
                                                            console.error("PDF Preview error", e);
                                                            const pdfWindow = window.open("");
                                                            pdfWindow.document.write(`<iframe width='100%' height='100%' style='border:none;margin:0;padding:0;' src='${pdfUrl}'></iframe>`);
                                                        }
                                                    }} className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-2 py-1 rounded text-[10px] font-bold transition-colors shadow-sm">
                                                        PREVIEW
                                                    </button>
                                                    <button onClick={() => handleUploadReport(order)} className="bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200 px-2 py-1 rounded text-[10px] font-bold transition-colors shadow-sm">
                                                        CHANGE
                                                    </button>
                                                </div>
                                            ) : (
                                                <button onClick={() => handleUploadReport(order)} className="bg-green-600 hover:bg-green-700 text-white px-2 py-1 rounded text-[10px] font-bold shadow-sm transition-colors">
                                                    UPLOAD
                                                </button>
                                            )}
                                        </td>
                                    )}
                                    {actionType === 'cancelled' && (
                                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                            <button onClick={() => handleRestoreOrder(order)} className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-2 py-1 rounded text-[10px] font-bold transition-colors shadow-sm inline-flex items-center gap-1">
                                                <div className="icon-refresh-cw"></div> RESTORE
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );

    return (
        <div className="min-h-screen bg-gray-50 flex font-sans" data-name="admin-dashboard" data-file="components/AdminDashboard.js">
            {/* Mobile Sidebar Overlay */}
            {isMobileMenuOpen && (
                <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={() => setIsMobileMenuOpen(false)}></div>
            )}

            <aside className={`fixed md:relative top-0 left-0 h-[100dvh] w-64 md:w-56 bg-[#0B132B] text-gray-300 flex flex-col shrink-0 shadow-2xl z-50 transition-transform duration-300 ease-in-out ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
                <div className="p-4 border-b border-gray-800/50 flex flex-col items-center gap-2 relative">
                    <button onClick={() => setIsMobileMenuOpen(false)} className="md:hidden absolute top-4 right-4 text-gray-400 hover:text-white p-1 bg-white/10 rounded-md">
                        <div className="icon-x text-lg"></div>
                    </button>
                    <div className="w-12 h-12 bg-white rounded-xl p-1 shadow-lg">
                        <img src="https://app.trickle.so/storage/public/images/usr_22ca06cc30000001/922907fd-f615-4a33-aabb-ac586c8b6c4f.png" alt="Logo" className="w-full h-full object-contain" />
                    </div>
                    <span className="font-extrabold text-white tracking-wide text-sm">HashREPORTS</span>
                </div>
                <nav className="flex-1 py-1 overflow-y-auto space-y-0 px-2">
                    {navItems.map(item => (
                        <button 
                            key={item}
                            onClick={() => { setActiveTab(item); setIsMobileMenuOpen(false); }}
                            className={`relative w-full text-left px-3 py-1.5 rounded-lg transition-all duration-200 text-[12px] font-medium ${activeTab === item ? 'bg-[var(--primary-color)] text-white shadow-sm shadow-blue-500/20' : 'hover:bg-gray-800 hover:text-white'}`}
                        >
                            {item}
                            {badges[item] > 0 && (
                                <span aria-label={`${badges[item]} unviewed`} className="absolute top-0 right-1 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{badges[item] > 99 ? '99+' : badges[item]}</span>
                            )}
                        </button>
                    ))}
                </nav>
                <div className="p-3 border-t border-gray-800/50 mt-auto shrink-0">
                    <button onClick={() => setConfirmDialog({
                        title: "Log Out",
                        message: "Are you sure you want to log out?",
                        icon: "🚪",
                        confirmText: "YES, LOG OUT",
                        onConfirm: () => { setConfirmDialog(null); onLogout(); }
                    })} className="w-full flex items-center justify-center gap-2 bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors py-2 rounded-lg font-bold text-xs">
                        <div className="icon-log-out text-sm"></div> SIGN OUT
                    </button>
                </div>
            </aside>

            <main className="flex-1 flex flex-col h-screen overflow-hidden relative bg-gray-50">
                {/* Top Header */}
                <header className="bg-white shadow-sm px-4 md:px-6 py-2.5 flex justify-between items-center z-30 shrink-0 border-b border-gray-100">
                    <div className="flex items-center md:hidden gap-3">
                        <button onClick={() => setIsMobileMenuOpen(true)} className="p-1.5 rounded-md hover:bg-gray-100 text-gray-600 transition-colors">
                            <div className="icon-menu text-2xl"></div>
                        </button>
                        <img src="https://app.trickle.so/storage/public/images/usr_22ca06cc30000001/922907fd-f615-4a33-aabb-ac586c8b6c4f.png" alt="Logo" className="h-7 object-contain" />
                    </div>
                    <div className="hidden md:block">
                        <h2 className="text-gray-400 font-medium text-sm">Welcome back to the portal</h2>
                    </div>
                    
                    <div className="flex items-center justify-end">
                        <div className="flex items-center gap-2 md:gap-3">
                            <div className="text-right flex flex-col justify-center">
                                {adminAuthority === 'Chief Executive Officer' ? (
                                    <>
                                        <p className="text-[12px] md:text-sm font-bold text-gray-900 leading-tight whitespace-normal md:whitespace-nowrap">Hashimu Shabani Halifa</p>
                                        <p className="text-[9px] md:text-[10px] font-bold text-[var(--primary-color)] uppercase">{adminAuthority}</p>
                                    </>
                                ) : (
                                    <p className="text-xs md:text-lg font-black text-[var(--primary-color)] uppercase tracking-wide mt-0.5">{adminAuthority}</p>
                                )}
                            </div>
                            <div className={`w-8 h-8 md:w-10 md:h-10 rounded-full border-2 border-[var(--primary-color)] overflow-hidden shadow-sm shrink-0 ${adminAuthority !== 'Chief Executive Officer' ? 'bg-white p-1' : ''}`}>
                                <img 
                                    src={adminAuthority === 'Chief Executive Officer' 
                                        ? "https://app.trickle.so/storage/public/images/usr_1879f92188000001/ef455b7a-fb02-4f25-941b-6d9d83f6fcb7.jpeg" 
                                        : "https://app.trickle.so/storage/public/images/usr_22ca06cc30000001/922907fd-f615-4a33-aabb-ac586c8b6c4f.png"} 
                                    alt="Profile" 
                                    className={`w-full h-full ${adminAuthority === 'Chief Executive Officer' ? 'object-cover' : 'object-contain'}`} 
                                />
                            </div>
                        </div>
                    </div>
                </header>

                <div className="flex-1 flex flex-col overflow-hidden relative">
                    
                    {activeTab === 'Dashboard' && (() => {
                        const activeFieldOrders = fieldOrders.filter(order => {
                            const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
                            return u && !u.objectData.deleted;
                        });
                        const activeResearchOrders = researchOrders.filter(order => {
                            const u = users.find(user => user.objectData.regNumber === order.objectData.regNumber);
                            return u && !u.objectData.deleted;
                        });
                        const isPendingOrder = o => o.objectData.status === 'PAID' && !o.objectData.settled;
                        const isSettledOrder = o => o.objectData.settled && o.objectData.status !== 'CANCELLED';
                        const isPaidOrder = o => o.objectData.status === 'PAID';
                        const fieldPaidCount = activeFieldOrders.filter(isPaidOrder).length;
                        const researchPaid = activeResearchOrders.filter(isPaidOrder);
                        const fieldRevenue = fieldPaidCount * 15000;
                        const researchRevenue = researchPaid.reduce((sum, o) => sum + (o.objectData.amount || getOrderAmount(o.objectData)), 0);
                        const pendingField = activeFieldOrders.filter(isPendingOrder).length;
                        const pendingResearch = activeResearchOrders.filter(isPendingOrder).length;
                        const settledField = activeFieldOrders.filter(isSettledOrder).length;
                        const settledResearch = activeResearchOrders.filter(isSettledOrder).length;
                        // What each clickable stat card breaks down into.
                        const breakdowns = {
                            pending: { title: 'Pending Orders', note: 'Paid orders that are not settled yet', icon: 'clock', color: 'orange', field: pendingField, research: pendingResearch, fmt: v => String(v), fieldSub: 'orders', researchSub: 'orders' },
                            settled: { title: 'Settled Reports', note: 'Orders that are fully completed', icon: 'circle-check', color: 'green', field: settledField, research: settledResearch, fmt: v => String(v), fieldSub: 'orders', researchSub: 'orders' },
                            revenue: { title: 'Total Revenue', note: 'From all paid orders', icon: 'banknote', color: 'emerald', field: fieldRevenue, research: researchRevenue, fmt: v => 'TZS ' + v.toLocaleString(), fieldSub: `${fieldPaidCount} paid order${fieldPaidCount === 1 ? '' : 's'}`, researchSub: `${researchPaid.length} paid order${researchPaid.length === 1 ? '' : 's'}` }
                        };
                        const activeBreakdown = statBreakdown ? breakdowns[statBreakdown] : null;
                        return (
                        <div className="h-full overflow-y-auto edge-scrollbar w-full px-4 md:px-8 pt-2 pb-4 md:pb-8 absolute inset-0">
                            {activeBreakdown && (() => {
                                const total = activeBreakdown.field + activeBreakdown.research;
                                const c = activeBreakdown.color;
                                const rows = [
                                    { label: 'Field Report Orders', icon: 'file-text', value: activeBreakdown.field, sub: activeBreakdown.fieldSub },
                                    { label: 'Research Report Orders', icon: 'book-open', value: activeBreakdown.research, sub: activeBreakdown.researchSub }
                                ];
                                return (
                                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4" onClick={() => setStatBreakdown(null)}>
                                        <div className="bg-white w-full max-w-sm rounded-2xl overflow-hidden shadow-2xl border border-gray-200 animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
                                            <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-3 bg-gray-50">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className={`w-10 h-10 shrink-0 rounded-xl bg-${c}-50 flex items-center justify-center text-${c}-500 text-xl`}>
                                                        <div className={`icon-${activeBreakdown.icon}`}></div>
                                                    </div>
                                                    <div className="min-w-0">
                                                        <h3 className="font-bold text-gray-900 text-base leading-tight">{activeBreakdown.title}</h3>
                                                        <p className="text-[11px] text-gray-500">{activeBreakdown.note}</p>
                                                    </div>
                                                </div>
                                                <button onClick={() => setStatBreakdown(null)} className="text-gray-400 hover:text-gray-600 shrink-0"><div className="icon-x text-xl"></div></button>
                                            </div>
                                            <div className="p-5 space-y-4">
                                                <div className="text-center">
                                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total</p>
                                                    <p className="text-3xl font-black text-gray-900 leading-tight">{activeBreakdown.fmt(total)}</p>
                                                </div>
                                                {rows.map(r => {
                                                    const pct = total > 0 ? Math.round((r.value / total) * 100) : 0;
                                                    return (
                                                        <div key={r.label} className="bg-gray-50 border border-gray-100 rounded-xl p-3">
                                                            <div className="flex items-center justify-between gap-3">
                                                                <div className="flex items-center gap-2 min-w-0">
                                                                    <div className={`icon-${r.icon} text-${c}-500`}></div>
                                                                    <span className="text-xs font-bold text-gray-800 truncate">{r.label}</span>
                                                                </div>
                                                                <span className="text-sm font-black text-gray-900 shrink-0">{activeBreakdown.fmt(r.value)}</span>
                                                            </div>
                                                            <div className="mt-2 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                                                <div className={`h-full bg-${c}-500 rounded-full transition-all duration-500`} style={{ width: `${pct}%` }}></div>
                                                            </div>
                                                            <div className="flex justify-between mt-1 text-[10px] text-gray-500">
                                                                <span>{r.sub}</span>
                                                                <span>{pct}%</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            <div className="p-4 border-t border-gray-100 bg-white">
                                                <button onClick={() => setStatBreakdown(null)} className="btn-outline w-full py-2">CLOSE</button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                            <div className="max-w-7xl mx-auto space-y-4 pb-10">
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                {[
                                    { label: 'Total Users', val: users.filter(u => !u.objectData.deleted).length.toString(), icon: 'users', color: 'blue' },
                                    { key: 'pending', label: 'Pending Orders', val: (pendingField + pendingResearch).toString(), icon: 'clock', color: 'orange' },
                                    { key: 'settled', label: 'Settled Reports', val: (settledField + settledResearch).toString(), icon: 'circle-check', color: 'green' },
                                    { key: 'revenue', label: 'Total Revenue', val: 'TZS ' + (fieldRevenue + researchRevenue).toLocaleString(), icon: 'banknote', color: 'emerald' }
                                ].map((stat, i) => (
                                    <div
                                        key={i}
                                        onClick={stat.key ? () => { setStatBreakdown(stat.key); } : undefined}
                                        className={`bg-white rounded-xl shadow-sm p-4 border border-gray-100 flex flex-col hover:shadow-md transition-shadow ${stat.key ? 'cursor-pointer hover:border-gray-300 active:scale-[0.98]' : ''}`}
                                    >
                                        <div className="flex justify-between items-start mb-2">
                                            <div className={`w-8 h-8 rounded-lg bg-${stat.color}-50 flex items-center justify-center text-${stat.color}-500 text-lg`}>
                                                <div className={`icon-${stat.icon}`}></div>
                                            </div>
                                            <span className={`text-[9px] font-bold text-${stat.color}-600 bg-${stat.color}-50 px-1.5 py-0.5 rounded`}>All Time</span>
                                        </div>
                                        <p className="text-[10px] text-gray-500 font-medium mb-0.5">{stat.label}</p>
                                        <p className="text-xl font-black text-gray-900 leading-none">{stat.val}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                                <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                                    <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1.5">
                                        <div className="icon-chart-bar text-[var(--primary-color)] text-sm"></div> Orders Overview
                                    </h3>
                                    <div className="h-44 w-full relative">
                                        <canvas ref={chartRef}></canvas>
                                    </div>
                                </div>
                                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                                    <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1.5">
                                        <div className="icon-chart-pie text-orange-500 text-sm"></div> Order Status
                                    </h3>
                                    <div className="h-32 w-full relative flex items-center justify-center">
                                        <canvas ref={doughnutRef}></canvas>
                                    </div>
                                    <div className="flex flex-wrap justify-center gap-2 mt-3 text-[9px] font-medium text-gray-600">
                                        <div className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500"></span>Pending</div>
                                        <div className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500"></span>Settled</div>
                                        <div className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500"></span>Unpaid</div>
                                        <div className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500"></span>Cancelled</div>
                                    </div>
                                </div>
                                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                                    <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1.5">
                                        <div className="icon-chart-pie text-purple-500 text-sm"></div> Order Types
                                    </h3>
                                    <div className="h-32 w-full relative flex items-center justify-center">
                                        <canvas ref={typeChartRef}></canvas>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pb-4">
                                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                                    <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1.5">
                                        <div className="icon-chart-line text-emerald-500 text-sm"></div> Revenue Growth
                                    </h3>
                                    <div className="h-44 w-full relative">
                                        <canvas ref={revenueChartRef}></canvas>
                                    </div>
                                </div>
                                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                                    <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1.5">
                                        <div className="icon-map-pin text-indigo-500 text-sm"></div> Orders by Region
                                    </h3>
                                    <div className="h-44 w-full relative">
                                        <canvas ref={regionChartRef}></canvas>
                                    </div>
                                </div>
                                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
                                    <h3 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-1.5">
                                        <div className="icon-activity text-pink-500 text-sm"></div> User Activity
                                    </h3>
                                    <div className="h-44 w-full relative">
                                        <canvas ref={activityChartRef}></canvas>
                                    </div>
                                </div>
                            </div>
                        </div>
                        </div>
                    )})()}

                    {activeTab === 'Appointments' && (
                        <div className="absolute inset-0 flex flex-col px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto flex flex-col h-full">
                                {renderSearchHeader("Appointments", <AdminBookButton onClick={() => setAdminBooking(true)} />)}
                                <AdminAppointments query={searchQuery} students={users.filter(u => !u.objectData.deleted)} booking={adminBooking} onCloseBooking={() => setAdminBooking(false)} />
                            </div>
                        </div>
                    )}

                    {activeTab === 'Registered Users' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Registered Users")}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold uppercase text-[9px] tracking-wider sticky top-0 z-10 shadow-[0_1px_0_rgba(229,231,235,1)]">
                                            <tr>
                                                <th className="px-3 py-2 bg-gray-100">Profile</th>
                                                <th className="px-3 py-2 bg-gray-100">Full Name</th>
                                                <th className="px-3 py-2 bg-gray-100">Reg Number</th>
                                                <th className="px-3 py-2 bg-gray-100">University</th>
                                                <th className="px-3 py-2 bg-gray-100">Course</th>
                                                <th className="px-3 py-2 bg-gray-100">Phones</th>
                                                <th className="px-3 py-2 bg-gray-100">Email</th>
                                                <th className="px-3 py-2 bg-gray-100">Password</th>
                                                <th className="px-3 py-2 text-center bg-gray-100">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {(() => {
                                                const filteredUsers = applySearch(users.filter(u => !u.objectData.deleted), u => [u.objectData.fullName, u.objectData.regNumber, u.objectData.email]);
                                                return filteredUsers.length === 0 ? (
                                                <tr>
                                                    <td colSpan="9" className="px-3 py-8 text-center text-gray-500">
                                                        <div className="flex flex-col items-center gap-2">
                                                            <div className="icon-search text-3xl opacity-20"></div>
                                                            <span>No users found.</span>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ) : (
                                                paginate(filteredUsers, 'registeredUsers').map((u, i) => (
                                                    <tr key={i} className="hover:bg-blue-50/50 transition-colors cursor-pointer" onClick={() => setSelectedUserForDetails(u)}>
                                                        <td className="px-3 py-2">
                                                            <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                                                {u.objectData.photoUrl ? <img src={u.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" /> : <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>}
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 font-medium text-[11px] text-gray-900">{u.objectData.fullName}</td>
                                                        <td className="px-3 py-2 font-mono text-[10px] text-gray-600">{u.objectData.regNumber}</td>
                                                        <td className="px-3 py-2 text-[10px] text-gray-700 truncate max-w-[100px]">{u.objectData.university}</td>
                                                        <td className="px-3 py-2 text-gray-600 text-[10px] truncate max-w-[100px]">{u.objectData.course || 'N/A'}</td>
                                                        <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex flex-col gap-0.5 font-mono text-[10px]">
                                                                <span className="text-blue-600"><span className="text-gray-400 mr-1 font-sans">N:</span>{u.objectData.normalPhone}</span>
                                                                <a href={`https://wa.me/${u.objectData.whatsappNumber?.replace('+', '')}`} target="_blank" className="text-green-600 hover:text-green-700 flex items-center gap-1 underline decoration-green-300 decoration-dotted underline-offset-2 w-max">
                                                                    <span className="text-gray-400 font-sans">W:</span>{u.objectData.whatsappNumber}
                                                                </a>
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 text-gray-600 text-[10px]">{u.objectData.email}</td>
                                                        <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono bg-gray-100 px-1.5 py-0.5 rounded text-[10px] border border-gray-200">
                                                                    {visiblePasswords[u.objectData.regNumber] ? u.objectData.password : '••••••••'}
                                                                </span>
                                                                <button onClick={() => togglePasswordVisibility(u.objectData.regNumber)} className="text-gray-400 hover:text-[var(--primary-color)] transition-colors bg-white p-1 rounded shadow-sm border border-gray-200">
                                                                    <div className={`icon-${visiblePasswords[u.objectData.regNumber] ? 'eye-off' : 'eye'} text-[10px]`}></div>
                                                                </button>
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                                            <button onClick={() => confirmDelete(u)} className="text-red-500 hover:bg-red-50 p-1 rounded transition-colors border border-transparent hover:border-red-200" title="Delete User">
                                                                <div className="icon-trash"></div>
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))
                                            );
                                            })()}
                                        </tbody>
                                    </table>
                                    </div>
                                    <PaginationBar items={applySearch(users.filter(u => !u.objectData.deleted), u => [u.objectData.fullName, u.objectData.regNumber, u.objectData.email])} pageKey="registeredUsers" />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Deleted Users' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Deleted Users")}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold uppercase text-[9px] tracking-wider sticky top-0 z-10 shadow-[0_1px_0_rgba(229,231,235,1)]">
                                            <tr>
                                                <th className="px-3 py-2 bg-gray-100">Profile</th>
                                                <th className="px-3 py-2 bg-gray-100">Full Name</th>
                                                <th className="px-3 py-2 bg-gray-100">Reg Number</th>
                                                <th className="px-3 py-2 bg-gray-100">Email</th>
                                                <th className="px-3 py-2 text-center bg-gray-100">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {applySearch(users.filter(u => u.objectData.deleted), u => [u.objectData.fullName, u.objectData.regNumber]).length === 0 ? (
                                                <tr>
                                                    <td colSpan="5" className="px-3 py-8 text-center text-gray-500">No deleted users found.</td>
                                                </tr>
                                            ) : (
                                                applySearch(users.filter(u => u.objectData.deleted), u => [u.objectData.fullName, u.objectData.regNumber]).map((u, i) => (
                                                    <tr key={i} className="hover:bg-gray-50 transition-colors bg-red-50/10">
                                                        <td className="px-3 py-2">
                                                            <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                                                {u.objectData.photoUrl ? <img src={u.objectData.photoUrl} alt="profile" className="w-full h-full object-cover grayscale opacity-60" /> : <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>}
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 font-medium text-[11px] text-gray-500 line-through">{u.objectData.fullName}</td>
                                                        <td className="px-3 py-2 text-gray-400 font-mono text-[10px]">{u.objectData.regNumber}</td>
                                                        <td className="px-3 py-2 text-gray-400 text-[10px]">{u.objectData.email}</td>
                                                        <td className="px-3 py-2 text-center">
                                                            <div className="flex items-center justify-center gap-2">
                                                                <button onClick={() => handleRestoreUser(u)} className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-2 py-1 rounded text-[10px] font-bold transition-colors shadow-sm inline-flex items-center gap-1">
                                                                    <div className="icon-refresh-cw"></div> RESTORE
                                                                </button>
                                                                <button onClick={() => setConfirmDialog({
                                                                    title: "Permanent Delete",
                                                                    message: "Are you sure you want to permanently delete this user? This action cannot be undone.",
                                                                    icon: "trash",
                                                                    confirmButtonClass: "btn-primary !bg-red-600 !hover:bg-red-700 !border-none text-white",
                                                                    onConfirm: async () => {
                                                                        try {
                                                                            const regNumber = u.objectData.regNumber;
                                                                            const ordersToDelete = [...fieldOrders, ...researchOrders].filter(o => o.objectData.regNumber === regNumber);
                                                                            for (const o of ordersToDelete) {
                                                                                await dbDeleteObject('field_report_order', o.objectId);
                                                                                if (o.objectData.reportPdfUrl) dbDeleteUploadedImage(o.objectData.reportPdfUrl);
                                                                            }
                                                                            
                                                                            const logsToDelete = logbooks.filter(l => l.objectData.regNumber === regNumber);
                                                                            for (const l of logsToDelete) {
                                                                                await dbDeleteObject('logbook', l.objectId);
                                                                                if (l.objectData.rawImage) dbDeleteUploadedImage(l.objectData.rawImage);
                                                                                if (l.objectData.digitizedImage) dbDeleteUploadedImage(l.objectData.digitizedImage);
                                                                            }
                                                                            
                                                                            const reqsToDelete = passwordRequests.filter(r => r.objectData.regNumber === regNumber);
                                                                            for (const r of reqsToDelete) await dbDeleteObject('password_request', r.objectId);
                                                                            
                                                                            const notifRes = await dbListObjects('notification', 1000, false);
                                                                            const notifsToDelete = notifRes.items.filter(n => n.objectData.regNumber === regNumber);
                                                                            for (const n of notifsToDelete) await dbDeleteObject('notification', n.objectId);
                                                                            
                                                                            await dbDeleteObject('user', u.objectId);
                                                                            if (u.objectData?.photoUrl) dbDeleteUploadedImage(u.objectData.photoUrl);
                                                                            
                                                                            setUsers(users.filter(usr => usr.objectId !== u.objectId));
                                                                            setFieldOrders(fieldOrders.filter(o => o.objectData.regNumber !== regNumber));
                                                                            setResearchOrders(researchOrders.filter(o => o.objectData.regNumber !== regNumber));
                                                                            setLogbooks(logbooks.filter(l => l.objectData.regNumber !== regNumber));
                                                                            setPasswordRequests(passwordRequests.filter(r => r.objectData.regNumber !== regNumber));
                                                                            notify('delete', 'User permanently deleted');
                                                                        } catch(e) { console.error(e); notify('error', 'Failed to delete user'); }
                                                                        setConfirmDialog(null);
                                                                    }
                                                                })} className="bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 px-2 py-1 rounded text-[10px] font-bold transition-colors shadow-sm inline-flex items-center gap-1">
                                                                    <div className="icon-trash"></div> DELETE
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                    
                    {activeTab === 'Password Requests' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Password Requests")}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold uppercase text-[9px] tracking-wider sticky top-0 z-10 shadow-[0_1px_0_rgba(229,231,235,1)]">
                                            <tr>
                                                <th className="px-3 py-2 bg-gray-100">Reg Number</th>
                                                <th className="px-3 py-2 bg-gray-100">Status</th>
                                                <th className="px-3 py-2 bg-gray-100">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {applySearch(passwordRequests.filter(r => {
                                                const u = users.find(user => user.objectData.regNumber === r.objectData.regNumber);
                                                return u && !u.objectData.deleted;
                                            }), r => [r.objectData.regNumber]).length === 0 ? (
                                                <tr><td colSpan="3" className="px-3 py-8 text-center text-gray-500">No requests found.</td></tr>
                                            ) : (
                                                applySearch(passwordRequests.filter(r => {
                                                    const u = users.find(user => user.objectData.regNumber === r.objectData.regNumber);
                                                    return u && !u.objectData.deleted;
                                                }), r => [r.objectData.regNumber]).map((req, i) => (
                                                    <tr key={i} className="hover:bg-blue-50/50">
                                                        <td className="px-3 py-2 font-mono text-[11px] text-gray-900">{req.objectData.regNumber}</td>
                                                        <td className="px-3 py-2">
                                                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${req.objectData.status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                                                                {(req.objectData.status || 'pending').toUpperCase()}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2">
                                                            {req.objectData.status === 'pending' && (
                                                                <button disabled={processingRequests[req.objectId]} onClick={() => handleApproveRequest(req)} className="bg-[var(--primary-color)] text-white px-2 py-1 rounded text-[10px] font-bold hover:bg-[var(--primary-dark)] shadow-sm disabled:opacity-70 disabled:cursor-not-allowed flex items-center gap-1 w-max">
                                                                    {processingRequests[req.objectId] ? <div className="icon-loader animate-spin text-[10px]"></div> : null}
                                                                    APPROVE
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Field Report Orders' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("All Field Report Orders")}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold border-b border-gray-200 uppercase text-[9px] tracking-wider">
                                            <tr>
                                                <th className="px-3 py-2">Profile</th>
                                                <th className="px-3 py-2">Name</th>
                                                <th className="px-3 py-2">Reg Number</th>
                                                <th className="px-3 py-2">Organization</th>
                                                <th className="px-3 py-2">Location</th>
                                                <th className="px-3 py-2">Duration</th>
                                                <th className="px-3 py-2">Payment Info</th>
                                                <th className="px-3 py-2 text-center">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {(() => {
                                                const filteredOrders = applySearch(getOrdersWithUserDetails(o => o.objectData.status !== 'CANCELLED'), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber, o.objectData.organizationName, o.objectData.paymentPhone, o.objectData.paymentName]);
                                                return filteredOrders.length === 0 ? (
                                                <tr>
                                                    <td colSpan="8" className="px-3 py-8 text-center text-gray-500">No field report orders at the moment.</td>
                                                </tr>
                                            ) : (
                                                paginate(filteredOrders, 'fieldReportOrders').map((order, i) => (
                                                    <tr key={i} className="hover:bg-blue-50/50 transition-colors cursor-pointer" onClick={() => setSelectedFieldOrderForDetails(order)}>
                                                        <td className="px-3 py-2">
                                                            <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                                                {order.userDetails.objectData?.photoUrl ? <img src={order.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" /> : <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>}
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 font-medium text-[11px] text-gray-900">{order.userDetails.objectData?.fullName || 'Unknown'}</td>
                                                        <td className="px-3 py-2 font-mono text-[10px] text-gray-600">{order.objectData.regNumber}</td>
                                                        <td className="px-3 py-2 max-w-[130px] truncate text-gray-700 text-[11px]" title={order.objectData.organizationName}>{order.objectData.organizationName}</td>
                                                        <td className="px-3 py-2 text-[10px] text-gray-500">{order.objectData.region}, {order.objectData.district}</td>
                                                        <td className="px-3 py-2 text-[10px] text-gray-500">{order.objectData.startDate} -<br/>{order.objectData.endDate}</td>
                                                        <td className="px-3 py-2">
                                                            <div className="flex flex-col bg-gray-50 p-1.5 rounded border border-gray-200">
                                                                <span className="text-[10px] font-mono font-bold text-gray-800">{order.objectData.paymentPhone}</span>
                                                                <span className="text-[9px] text-gray-500 truncate max-w-[100px]">{order.objectData.paymentName}</span>
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex items-center justify-center gap-2">
                                                                <button 
                                                                    onClick={() => handleToggleOrderStatus(order)}
                                                                    className={`text-[9px] font-bold px-2 py-1 rounded border transition-colors shadow-sm ${order.objectData.status === 'PAID' ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100' : 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100'}`}
                                                                >
                                                                    {order.objectData.status}
                                                                </button>
                                                                <button onClick={() => handleDeleteOrder(order.objectId)} className="text-red-500 hover:bg-red-50 p-1 rounded border border-transparent hover:border-red-200 transition-colors" title="Delete Order">
                                                                    <div className="icon-trash"></div>
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))
                                            );
                                            })()}
                                        </tbody>
                                    </table>
                                    </div>
                                    <PaginationBar items={applySearch(getOrdersWithUserDetails(o => o.objectData.status !== 'CANCELLED'), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber, o.objectData.organizationName, o.objectData.paymentPhone, o.objectData.paymentName])} pageKey="fieldReportOrders" />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Research Report Orders' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("All Research Report Orders")}
                                {(() => {
                                    const researchSearchFields = o => [o.userDetails.objectData?.fullName, o.objectData.regNumber, getResearchOrderTitle(o), decodeEntities(o.objectData.supervisorName), o.objectData.paymentPhone, o.objectData.paymentName, o.objectData.orderNumber];
                                    const filteredResearch = applySearch(getResearchOrdersWithUserDetails(o => o.objectData.status !== 'CANCELLED'), researchSearchFields);
                                    return (
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold border-b border-gray-200 uppercase text-[9px] tracking-wider">
                                            <tr>
                                                <th className="px-3 py-2">Profile</th>
                                                <th className="px-3 py-2">Name</th>
                                                <th className="px-3 py-2">Reg Number</th>
                                                <th className="px-3 py-2">Research Title</th>
                                                <th className="px-3 py-2">Supervisor</th>
                                                <th className="px-3 py-2">Amount</th>
                                                <th className="px-3 py-2">Payment Info</th>
                                                <th className="px-3 py-2 text-center">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {filteredResearch.length === 0 ? (
                                                <tr>
                                                    <td colSpan="8" className="px-3 py-8 text-center text-gray-500">No research report orders at the moment.</td>
                                                </tr>
                                            ) : (
                                                paginate(filteredResearch, 'researchOrders').map((order) => {
                                                    const rTitle = getResearchOrderTitle(order);
                                                    return (
                                                    <tr key={order.objectId} className="hover:bg-blue-50/50 transition-colors cursor-pointer" onClick={() => setSelectedResearchOrderForDetails(order)}>
                                                        <td className="px-3 py-2">
                                                            <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                                                {order.userDetails.objectData?.photoUrl ? <img src={order.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" /> : <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>}
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 font-medium text-[11px] text-gray-900">{order.userDetails.objectData?.fullName || 'Unknown'}</td>
                                                        <td className="px-3 py-2 font-mono text-[10px] text-gray-600">{order.objectData.regNumber}</td>
                                                        <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex items-center gap-2">
                                                                {rTitle ? (
                                                                    <span className="max-w-[220px] truncate text-gray-800 text-[11px] font-medium cursor-pointer" title={rTitle} onClick={() => setSelectedResearchOrderForDetails(order)}>{rTitle}</span>
                                                                ) : (
                                                                    <span className="bg-blue-50 text-blue-600 border border-blue-200 text-[10px] font-extrabold tracking-wide px-2 py-0.5 rounded cursor-pointer" onClick={() => setSelectedResearchOrderForDetails(order)}>NO TITLE</span>
                                                                )}
                                                                <button 
                                                                    onClick={() => openEditResearchTitle(order)}
                                                                    className="shrink-0 w-6 h-6 flex items-center justify-center rounded border border-gray-200 bg-white text-gray-500 hover:text-[var(--primary-color)] hover:border-[var(--primary-color)] hover:bg-blue-50 transition-colors shadow-sm"
                                                                    title="Edit Title"
                                                                >
                                                                    <div className="icon-pen-line text-[12px]"></div>
                                                                </button>
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 max-w-[160px] truncate text-gray-700 text-[11px]" title={decodeEntities(order.objectData.supervisorName)}>{decodeEntities(order.objectData.supervisorName)}</td>
                                                        <td className="px-3 py-2 text-[11px] font-bold text-gray-800">{formatTZS(order.objectData.amount || getOrderAmount(order.objectData))}</td>
                                                        <td className="px-3 py-2">
                                                            <div className="flex flex-col bg-gray-50 p-1.5 rounded border border-gray-200">
                                                                <span className="text-[10px] font-mono font-bold text-gray-800">{order.objectData.paymentPhone}</span>
                                                                <span className="text-[9px] text-gray-500 truncate max-w-[100px]">{order.objectData.paymentName}</span>
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex items-center justify-center gap-2">
                                                                <button 
                                                                    onClick={() => handleToggleResearchStatus(order)}
                                                                    className={`text-[9px] font-bold px-2 py-1 rounded border transition-colors shadow-sm ${order.objectData.status === 'PAID' ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100' : 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100'}`}
                                                                >
                                                                    {order.objectData.status}
                                                                </button>
                                                                <button onClick={() => handleDeleteResearchOrder(order.objectId)} className="text-red-500 hover:bg-red-50 p-1 rounded border border-transparent hover:border-red-200 transition-colors" title="Delete Order">
                                                                    <div className="icon-trash"></div>
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                    </div>
                                    <PaginationBar items={filteredResearch} pageKey="researchOrders" />
                                </div>
                                    );
                                })()}
                            </div>
                        </div>
                    )}

                    {activeTab === 'Logbooks' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Logbooks")}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar pb-4">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold uppercase text-[9px] tracking-wider sticky top-0 z-10 shadow-[0_1px_0_rgba(229,231,235,1)]">
                                            <tr>
                                                <th className="px-3 py-2 bg-gray-100">Profile</th>
                                                <th className="px-3 py-2 bg-gray-100">Name</th>
                                                <th className="px-3 py-2 bg-gray-100">Reg Number</th>
                                                <th className="px-3 py-2 bg-gray-100">Order No</th>
                                                {["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"].map(w => (
                                                    <th key={w} className="px-2 py-2 text-center border-l border-gray-200 bg-gray-100">{w}</th>
                                                ))}
                                                {["Week 7", "Week 8", "Week 9", "Week 10"].map(w => (
                                                    <th key={w} className="px-2 py-2 text-center border-l border-gray-200 bg-gray-100">{w}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {(() => {
                                                const filteredLogOrders = applySearch(getOrdersWithUserDetails(o => o.objectData.status !== 'CANCELLED'), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]);
                                                return filteredLogOrders.length === 0 ? (
                                                <tr>
                                                    <td colSpan="14" className="px-3 py-8 text-center text-gray-500">No field orders available.</td>
                                                </tr>
                                            ) : (
                                                paginate(filteredLogOrders, 'logbooks').map((order, i) => {
                                                    const orderLogbooks = logbooks.filter(l => l.objectData.orderId === order.objectId);
                                                    
                                                    return (
                                                        <tr key={i} className="hover:bg-blue-50/50 transition-colors">
                                                            <td className="px-3 py-2">
                                                                <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                                                    {order.userDetails.objectData?.photoUrl ? <img src={order.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" /> : <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>}
                                                                </div>
                                                            </td>
                                                            <td className="px-3 py-2 font-medium text-[11px] text-gray-900">{order.userDetails.objectData?.fullName || 'Unknown'}</td>
                                                            <td className="px-3 py-2 font-mono text-[10px] text-gray-600">{order.objectData.regNumber}</td>
                                                            <td className="px-3 py-2 font-mono text-[10px] font-bold text-[var(--primary-color)]">
                                                                {order.objectData.status === 'PAID' ? getOrderNumber(order) : <span className="text-gray-400 font-normal italic">UNPAID</span>}
                                                            </td>
                                                            
                                                            {[1, 2, 3, 4, 5, 6].map(position => {
                                                                // IAA students' tasks are labelled "Page N" on their own
                                                                // tracking screen instead of "Week N" - look logs up
                                                                // under whichever name this particular student actually
                                                                // used (also falling back to the pre-rename "Week N"
                                                                // key for a student who uploaded before the rename),
                                                                // even though the column header stays generic.
                                                                const isIAAOrder = order.userDetails.objectData?.university === "Institute of Accountancy Arusha";
                                                                const w = isIAAOrder ? `Page ${position}` : `Week ${position}`;
                                                                const log = findLogbookForOrder(order.objectId, w);
                                                                
                                                                return (
                                                                    <td key={position} className="px-2 py-2 border-l border-gray-100 text-center min-w-[130px]">
                                                                        {!log ? (
                                                                            <span className="text-[10px] text-gray-400 font-medium">Pending</span>
                                                                        ) : (
                                                                            <div className="flex flex-col items-center gap-1.5">
                                                                                <div className="flex items-center gap-1.5">
                                                                                    {log.objectData.logbookStatus === 'digitized' ? (
                                                                                        <button 
                                                                                            onClick={() => { if (checkAuth('viewing')) setViewingLogbook(log.objectData.digitizedImage); }}
                                                                                            className="bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 px-2 py-0.5 rounded text-[9px] font-bold transition-colors shadow-sm flex items-center gap-1"
                                                                                        >
                                                                                            <div className="icon-check"></div> DIGITIZED
                                                                                        </button>
                                                                                    ) : (
                                                                                        <>
                                                                                            <button 
                                                                                                onClick={() => { if (checkAuth('viewing')) setViewingLogbook(log.objectData.rawImage); }}
                                                                                                className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded text-[9px] font-bold transition-colors shadow-sm"
                                                                                            >
                                                                                                RAW
                                                                                            </button>
                                                                                            {digitizingState[log.objectId] ? (
                                                                                                <button 
                                                                                                    disabled
                                                                                                    className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded text-[9px] font-bold shadow-sm flex items-center gap-1"
                                                                                                >
                                                                                                    <div className="icon-loader animate-spin text-[10px]"></div> PROC..
                                                                                                </button>
                                                                                            ) : (
                                                                                                <button 
                                                                                                    onClick={() => handleDigitizeUpload(log.objectId)}
                                                                                                    className="bg-[var(--primary-color)] text-white hover:bg-[var(--primary-dark)] px-2 py-0.5 rounded text-[9px] font-bold transition-colors shadow-sm"
                                                                                                >
                                                                                                    DIGITIZE
                                                                                                </button>
                                                                                            )}
                                                                                        </>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                );
                                                            })}
                                                            {[7, 8, 9, 10].map(position => {
                                                                const isIAAOrder = order.userDetails.objectData?.university === "Institute of Accountancy Arusha";
                                                                const w = `Page ${position}`;
                                                                // How many extra slots were added is tracked by
                                                                // count, not by matching the literal saved text -
                                                                // which, for a slot added before the Page rename,
                                                                // would still be the old "Week N" string.
                                                                const wasAdded = (order.objectData.extraWeeks || []).length >= (position - 6);
                                                                const log = findLogbookForOrder(order.objectId, w);
                                                                
                                                                return (
                                                                    <td key={w} className="px-2 py-2 border-l border-gray-100 text-center min-w-[130px]">
                                                                        {!isIAAOrder ? (
                                                                            <span className="text-[10px] text-gray-300 font-medium italic">N/A</span>
                                                                        ) : !wasAdded ? (
                                                                            <span className="text-[10px] text-gray-300 font-medium italic">Not Added</span>
                                                                        ) : !log ? (
                                                                            <span className="text-[10px] text-gray-400 font-medium">Pending</span>
                                                                        ) : (
                                                                            <div className="flex flex-col items-center gap-1.5">
                                                                                <div className="flex items-center gap-1.5">
                                                                                    {log.objectData.logbookStatus === 'digitized' ? (
                                                                                        <button 
                                                                                            onClick={() => { if (checkAuth('viewing')) setViewingLogbook(log.objectData.digitizedImage); }}
                                                                                            className="bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 px-2 py-0.5 rounded text-[9px] font-bold transition-colors shadow-sm flex items-center gap-1"
                                                                                        >
                                                                                            <div className="icon-check"></div> DIGITIZED
                                                                                        </button>
                                                                                    ) : (
                                                                                        <>
                                                                                            <button 
                                                                                                onClick={() => { if (checkAuth('viewing')) setViewingLogbook(log.objectData.rawImage); }}
                                                                                                className="bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded text-[9px] font-bold transition-colors shadow-sm"
                                                                                            >
                                                                                                RAW
                                                                                            </button>
                                                                                            {digitizingState[log.objectId] ? (
                                                                                                <button 
                                                                                                    disabled
                                                                                                    className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded text-[9px] font-bold shadow-sm flex items-center gap-1"
                                                                                                >
                                                                                                    <div className="icon-loader animate-spin text-[10px]"></div> PROC..
                                                                                                </button>
                                                                                            ) : (
                                                                                                <button 
                                                                                                    onClick={() => handleDigitizeUpload(log.objectId)}
                                                                                                    className="bg-[var(--primary-color)] text-white hover:bg-[var(--primary-dark)] px-2 py-0.5 rounded text-[9px] font-bold transition-colors shadow-sm"
                                                                                                >
                                                                                                    DIGITIZE
                                                                                                </button>
                                                                                            )}
                                                                                        </>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    );
                                                })
                                            );
                                            })()}
                                        </tbody>
                                    </table>
                                    </div>
                                    <PaginationBar items={applySearch(getOrdersWithUserDetails(o => o.objectData.status !== 'CANCELLED'), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber])} pageKey="logbooks" />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Pending Orders' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Pending Orders (Paid & Unsettled)")}
                                <div className="mt-0 flex-1 min-h-0 flex flex-col">
                                {renderOrdersTable(applySearch(getOrdersWithUserDetails(o => o.objectData.status === 'PAID' && !o.objectData.settled, true), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]), null)}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Settled Orders' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Settled Reports")}
                                <div className="mt-0 flex-1 min-h-0 flex flex-col">
                                {renderOrdersTable(applySearch(getOrdersWithUserDetails(o => o.objectData.settled === true && o.objectData.status !== 'CANCELLED', true), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]), 'settled')}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Cancelled Orders' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Cancelled Orders")}
                                <div className="mt-0 flex-1 min-h-0 flex flex-col">
                                {renderOrdersTable(applySearch(getOrdersWithUserDetails(o => o.objectData.status === 'CANCELLED', true), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]), 'cancelled')}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'Supervisors' && (
                        <div className="absolute inset-0 flex flex-col w-full h-full px-4 md:px-8 pt-2 pb-4 md:pb-8 overflow-hidden">
                            <div className="max-w-7xl w-full mx-auto relative flex flex-col h-full">
                                {renderSearchHeader("Supervisors")}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col mt-4 flex-1 min-h-0">
                                    <div className="flex-1 overflow-auto edge-scrollbar pb-4">
                                    <table className="w-full text-left text-sm whitespace-nowrap">
                                        <thead className="bg-gray-100 text-gray-700 font-semibold uppercase text-[9px] tracking-wider sticky top-0 z-10 shadow-[0_1px_0_rgba(229,231,235,1)]">
                                            <tr>
                                                <th className="px-3 py-2 bg-gray-100">Profile Photo</th>
                                                <th className="px-3 py-2 bg-gray-100">Full Name</th>
                                                <th className="px-3 py-2 bg-gray-100">Registration Number</th>
                                                <th className="px-3 py-2 bg-gray-100">Internal FIELD Supervisor</th>
                                                <th className="px-3 py-2 bg-gray-100">External Field Supervisor</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {applySearch(getOrdersWithUserDetails(o => o.objectData.internalSupervisor || o.objectData.externalSupervisor), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]).length === 0 ? (
                                                <tr>
                                                    <td colSpan="5" className="px-3 py-8 text-center text-gray-500">No supervisors added yet.</td>
                                                </tr>
                                            ) : (
                                                applySearch(getOrdersWithUserDetails(o => o.objectData.internalSupervisor || o.objectData.externalSupervisor), o => [o.userDetails.objectData?.fullName, o.objectData.regNumber]).map((order, i) => {
                                                    let intSup = null;
                                                    let extSup = null;
                                                    try { intSup = order.objectData.internalSupervisor ? JSON.parse(order.objectData.internalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}
                                                    try { extSup = order.objectData.externalSupervisor ? JSON.parse(order.objectData.externalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}
                                                    
                                                    return (
                                                        <tr key={i} className="hover:bg-blue-50/50 transition-colors cursor-pointer" onClick={() => setSelectedOrderForSupervisors(order)}>
                                                            <td className="px-3 py-2">
                                                                <div className="w-8 h-8 rounded-full overflow-hidden border border-gray-200 shadow-sm bg-gray-100">
                                                                    {order.userDetails.objectData?.photoUrl ? <img src={order.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" /> : <div className="icon-user text-gray-400 w-full h-full flex items-center justify-center"></div>}
                                                                </div>
                                                            </td>
                                                            <td className="px-3 py-2 font-medium text-[11px] text-gray-900">{order.userDetails.objectData?.fullName || 'Unknown'}</td>
                                                            <td className="px-3 py-2 font-mono text-[10px] text-gray-600">{order.objectData.regNumber}</td>
                                                            <td className={`px-3 py-2 ${order.objectData.internalSupervisorChanged ? 'bg-blue-50' : ''}`} onClick={(e) => e.stopPropagation()}>
                                                                {intSup ? (
                                                                    <div className={`relative flex flex-col p-3 rounded-lg border min-w-[220px] transition-colors ${order.objectData.internalSupervisorChanged ? 'bg-[var(--primary-color)] border-[var(--primary-dark)] shadow-lg' : 'bg-gray-50 border-gray-200'}`}>
                                                                        <span className={`font-bold text-[11px] pr-10 whitespace-normal break-words ${order.objectData.internalSupervisorChanged ? 'text-white' : 'text-gray-900'}`}>{intSup.name}</span>
                                                                        <span className={`text-[10px] font-medium mt-0.5 pr-10 whitespace-normal break-words ${order.objectData.internalSupervisorChanged ? 'text-blue-100' : 'text-gray-500'}`}>{intSup.position}</span>
                                                                        
                                                                        {order.objectData.internalSupervisorChanged && (
                                                                            <button onClick={(e) => { e.stopPropagation(); markSupervisorSeen(order, 'internal'); }} className="absolute bottom-2 right-2 text-[8px] bg-white text-[var(--primary-color)] hover:bg-blue-50 border border-white px-1.5 py-0.5 rounded shadow-sm font-bold transition-colors flex items-center gap-0.5">
                                                                                <div className="icon-check text-[8px]"></div> SEEN
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                ) : <span className="text-gray-400 text-[10px] italic bg-gray-50 px-2 py-0.5 rounded">Not Assigned</span>}
                                                            </td>
                                                            <td className={`px-3 py-2 ${order.objectData.externalSupervisorChanged ? 'bg-blue-50' : ''}`} onClick={(e) => e.stopPropagation()}>
                                                                {extSup ? (
                                                                    <div className={`relative flex flex-col p-3 rounded-lg border min-w-[220px] transition-colors ${order.objectData.externalSupervisorChanged ? 'bg-[var(--primary-color)] border-[var(--primary-dark)] shadow-lg' : 'bg-gray-50 border-gray-200'}`}>
                                                                        <span className={`font-bold text-[11px] pr-10 whitespace-normal break-words ${order.objectData.externalSupervisorChanged ? 'text-white' : 'text-gray-900'}`}>{extSup.name}</span>
                                                                        <span className={`text-[10px] font-medium mt-0.5 pr-10 whitespace-normal break-words ${order.objectData.externalSupervisorChanged ? 'text-blue-100' : 'text-gray-500'}`}>{extSup.position}</span>
                                                                        
                                                                        {order.objectData.externalSupervisorChanged && (
                                                                            <button onClick={(e) => { e.stopPropagation(); markSupervisorSeen(order, 'external'); }} className="absolute bottom-2 right-2 text-[8px] bg-white text-[var(--primary-color)] hover:bg-blue-50 border border-white px-1.5 py-0.5 rounded shadow-sm font-bold transition-colors flex items-center gap-0.5">
                                                                                <div className="icon-check text-[8px]"></div> SEEN
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                ) : <span className="text-gray-400 text-[10px] italic bg-gray-50 px-2 py-0.5 rounded">Not Assigned</span>}
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
                
                {/* Tracking Popup for Admin */}
                {trackingOrder && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-2 md:p-6">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[95vh] md:max-h-[90vh] flex flex-col overflow-hidden animate-fade-in-up border border-gray-100">
                            <div className="bg-[#0B132B] p-3 md:p-5 flex justify-between items-center text-white shrink-0 border-b border-gray-800">
                                <div>
                                    <h3 className="font-bold text-base md:text-xl leading-tight">{trackingOrder.objectData.reportType} Tracking</h3>
                                    <p className="text-blue-200 text-[11px] md:text-sm font-medium mt-0.5 md:mt-1">
                                        <span className="md:text-sm text-xs font-bold text-white mr-1">{trackingOrder.userDetails?.objectData?.fullName?.split(' ')[0]}</span>
                                        {trackingOrder.objectData.regNumber} - {trackingOrder.objectData.reportType === 'Research Report' ? 'Research Report' : trackingOrder.objectData.organizationName}
                                    </p>
                                </div>
                                <button onClick={() => setTrackingOrder(null)} className="text-white hover:text-red-400 bg-white/10 hover:bg-white/20 p-1.5 md:p-2 rounded-full transition-colors border border-white/10">
                                    <div className="icon-x text-lg md:text-xl"></div>
                                </button>
                            </div>
                            
                            <div className="flex-1 overflow-y-auto p-3 md:p-6 bg-gray-50">
                                {(() => {
                                    const currentProg = initializeProgress(trackingOrder);
                                    return (
                                        <div className="flex flex-col gap-2.5 md:gap-4 w-full max-w-3xl mx-auto">
                                            {getStepsForOrder(trackingOrder.objectId).map((step, index) => {
                                                const stepStatus = getStepStatus(currentProg, step.title, step.subSteps, trackingOrder.objectId);
                                                const isExpanded = expandedStep === index;
                                                const isPending = stepStatus === 'Pending';
                                                
                                                const statusColorClass = stepStatus === 'Completed' ? 'bg-green-500' : stepStatus === 'In Progress' ? 'bg-yellow-500' : 'bg-red-500';

                                                return (
                                                    <div key={index} id={`admin-step-${index}`} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden transition-all duration-300">
                                                        <div 
                                                            className="flex items-center justify-between p-2.5 md:p-4 cursor-pointer hover:bg-blue-50/50 transition-colors"
                                                            onClick={() => {
                                                                const isNowExpanded = !isExpanded;
                                                                setExpandedStep(isNowExpanded ? index : null);
                                                                if (isNowExpanded) {
                                                                    setTimeout(() => {
                                                                        const el = document.getElementById(`admin-step-${index}`);
                                                                        if (el) {
                                                                            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                                                        }
                                                                    }, 100);
                                                                }
                                                            }}
                                                        >
                                                            <div className="flex items-center gap-4">
                                                                <div className={`w-8 h-8 md:w-10 md:h-10 shrink-0 rounded-full flex items-center justify-center text-white shadow-sm ${statusColorClass}`}>
                                                                    <div className={`icon-${getAdminStepIcon(step.title)} text-base md:text-lg`}></div>
                                                                </div>
                                                                <div>
                                                                    <h4 className="font-bold text-gray-900 text-sm md:text-base leading-tight">{step.title}</h4>
                                                                    <p className="text-[10px] md:text-xs text-gray-500 font-medium">{step.subSteps.length} tasks</p>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-2 md:gap-4 shrink-0">
                                                                <span className={`text-[10px] md:text-xs font-bold px-2 py-0.5 md:px-3 md:py-1 rounded-md border ${stepStatus === 'Completed' ? 'bg-green-50 text-green-700 border-green-200' : stepStatus === 'In Progress' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}>
                                                                    {stepStatus}
                                                                </span>
                                                                <div className={`text-gray-400 transition-transform bg-gray-50 p-1 md:p-1.5 rounded-md border border-gray-200 ${isExpanded ? 'rotate-180' : ''}`}>
                                                                    <div className="icon-chevron-down"></div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        
                                                        {isExpanded && (
                                                            <div className="border-t border-gray-100 bg-gray-50 p-2.5 md:p-4 grid gap-2 md:gap-3">
                                                                {step.subSteps.map((sub, sIndex) => {
                                                                    const isLogbook = step.title === "Uploading Logbook";
                                                                    const isSupervisors = step.title === "My Supervisors";
                                                                    const isCompleteReport = step.title === "Uploading Your Complete Report";
                                                                    const isResearchTrack = trackingOrder.objectData.reportType === 'Research Report';
                                                                    // Research Title / Supervisor are filled in by the student (or when the title is added in the Research Report Orders tab) - nothing to tick here.
                                                                    const isResearchAuto = isResearchTrack && (step.title === RESEARCH_TITLE_STEP || step.title === RESEARCH_SUPERVISOR_STEP);
                                                                    let isCompleted = false;
                                                                    let inProgress = false;
                                                                    if (isLogbook) {
                                                                        const log = findLogbookForOrder(trackingOrder.objectId, sub);
                                                                        isCompleted = log && log.objectData.logbookStatus === 'digitized';
                                                                    } else if (isSupervisors) {
                                                                        if (sub === 'Internal FIELD Supervisor') isCompleted = !!trackingOrder.objectData.internalSupervisor;
                                                                        if (sub === 'External UDOM Supervisor') isCompleted = !!trackingOrder.objectData.externalSupervisor;
                                                                    } else if (isResearchAuto) {
                                                                        isCompleted = isResearchSubDone(trackingOrder.objectData, currentProg, step.title, sub);
                                                                    } else if (isCompleteReport) {
                                                                        isCompleted = !!trackingOrder.objectData.reportPdfUrl;
                                                                        inProgress = trackingOrder.objectData.settled && !isCompleted;
                                                                    } else {
                                                                        isCompleted = currentProg[step.title] && currentProg[step.title][sub];
                                                                    }
                                                                    
                                                                    return (
                                                                        <div key={sIndex} className="flex items-center justify-between bg-white p-2.5 md:p-3.5 rounded-xl border border-gray-200 shadow-sm">
                                                                            <span className="text-[11px] md:text-sm font-semibold text-gray-700 pr-2">
                                                                                {isResearchTrack && step.weights ? <span className="text-gray-400 font-bold text-[10px] mr-2">~{step.weights[sIndex]}%</span> : null}{sub === 'Internal FIELD Supervisor' ? 'Internal Supervisor' : sub === 'External UDOM Supervisor' ? 'External Supervisor' : sub === 'Recommendations to UDOM' && trackingOrder.userDetails?.objectData?.university === "Institute of Accountancy Arusha" ? 'Recommendations to IAA' : sub}
                                                                            </span>
                                                                            {!isLogbook && !isSupervisors && !isCompleteReport && !isResearchAuto ? (
                                                                                <button 
                                                                                    onClick={() => handleToggleSubStep(trackingOrder, step.title, sub)}
                                                                                    className={`shrink-0 relative w-10 h-5 md:w-14 md:h-7 rounded-full transition-colors duration-300 ease-in-out focus:outline-none border-2 ${isCompleted ? 'bg-green-500 border-green-500' : 'bg-gray-200 border-gray-200'}`}
                                                                                >
                                                                                    <div className={`absolute top-0.5 left-0.5 bg-white w-3 h-3 md:w-5 md:h-5 rounded-full shadow-sm transition-transform duration-300 ease-in-out ${isCompleted ? 'transform translate-x-5 md:translate-x-7' : ''}`}></div>
                                                                                </button>
                                                                            ) : (
                                                                                <span className={`shrink-0 text-[10px] md:text-xs font-bold px-2 py-1 md:px-3 md:py-1.5 rounded-md border ${isCompleted ? 'text-green-700 bg-green-50 border-green-200' : inProgress ? 'text-yellow-700 bg-yellow-50 border-yellow-200' : 'text-gray-500 bg-gray-50 border-gray-200'}`}>
                                                                                    {isCompleted ? (isLogbook ? 'Digitized' : 'Completed') : inProgress ? 'In Progress' : 'Pending'}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>
                    </div>
                )}

                <ToastContainer toasts={toasts} onDismiss={dismissToast} />

                <Popup 
                    isOpen={!!confirmDialog}
                    title={confirmDialog?.title}
                    message={confirmDialog?.message}
                    icon={confirmDialog?.icon}
                    onConfirm={confirmDialog?.onConfirm}
                    onCancel={() => setConfirmDialog(null)}
                    confirmText={confirmDialog?.confirmText || "YES, CONFIRM"}
                />

                {unmarkDialog && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[160] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-fade-in-up border border-gray-100 p-6 text-center">
                            <div className="text-5xl mb-4 text-red-500">
                                <div className="icon-triangle-alert mx-auto"></div>
                            </div>
                            <h3 className="font-bold text-gray-900 text-lg mb-2">Unmark Task</h3>
                            <p className="text-gray-500 text-sm mb-6">If you unmark this task as completed, it will be moved back to Pending Orders and the uploaded PDF report will be permanently deleted.</p>
                            <div className="flex flex-col gap-3">
                                <button onClick={async () => {
                                    await executeToggleSubStep(unmarkDialog.order, unmarkDialog.stepTitle, unmarkDialog.subStep, unmarkDialog.currentProg, unmarkDialog.isTurningOff);
                                    setUnmarkDialog(null);
                                }} className="w-full bg-red-600 text-white font-bold py-3 px-4 rounded-xl hover:bg-red-700 transition-colors shadow-sm">YES, TURN OFF</button>
                                <button onClick={() => setUnmarkDialog(null)} className="w-full bg-blue-600 text-white font-bold py-3 px-4 rounded-xl hover:bg-blue-700 transition-colors shadow-sm">NO, DON'T</button>
                            </div>
                        </div>
                    </div>
                )}

                {infoDialog && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[150] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-fade-in-up border border-gray-100 p-6 text-center">
                            <div className="text-5xl mb-4">{infoDialog.icon}</div>
                            <h3 className="font-bold text-gray-900 text-lg mb-2">{infoDialog.title}</h3>
                            <p className="text-gray-500 text-sm mb-6">{infoDialog.message}</p>
                            <button onClick={() => setInfoDialog(null)} className="w-full bg-[var(--primary-color)] text-white font-bold py-3 px-4 rounded-xl hover:bg-[var(--primary-dark)] transition-colors shadow-sm">OKAY</button>
                        </div>
                    </div>
                )}

                <Popup 
                    isOpen={!!authPopupMsg}
                    title="Access Denied"
                    message={authPopupMsg}
                    icon="🚫"
                    onConfirm={() => setAuthPopupMsg(null)}
                    confirmText="OKAY"
                />

                {/* Pending Order Details Popup - cover-page style report details */}
                {detailsPopupOrder && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-lg rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-gray-200 max-h-[90vh]">
                            <div className="bg-gradient-to-r from-[var(--primary-dark)] to-[var(--primary-color)] p-5 flex items-center justify-between gap-3 shrink-0">
                                <div className="min-w-0">
                                    <h3 className="text-white font-bold text-lg truncate">Order Details</h3>
                                    <p className="text-blue-100 text-xs font-mono truncate">{detailsPopupOrder.userDetails?.objectData?.fullName?.toUpperCase() || 'UNKNOWN'}</p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        onClick={async () => {
                                            try {
                                                await navigator.clipboard.writeText(getOrderDetailsText(detailsPopupOrder));
                                                setDetailsCopied(true);
                                                setTimeout(() => setDetailsCopied(false), 2000);
                                            } catch (e) {
                                                console.error('Failed to copy order details', e);
                                            }
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5 ${detailsCopied ? 'bg-green-500 text-white' : 'bg-white text-[var(--primary-color)] hover:bg-blue-50'}`}
                                    >
                                        <div className={`icon-${detailsCopied ? 'check' : 'copy'} text-sm`}></div> {detailsCopied ? 'COPIED' : 'COPY'}
                                    </button>
                                    <button onClick={() => setDetailsPopupOrder(null)} className="text-white/80 hover:text-white bg-black/10 hover:bg-black/20 p-1.5 rounded-full transition-colors shrink-0">
                                        <div className="icon-x text-lg"></div>
                                    </button>
                                </div>
                            </div>
                            <div className="p-5 bg-gray-50 flex-1 overflow-y-auto space-y-2.5">
                                {getOrderDetailsFields(detailsPopupOrder).map((f, idx) => (
                                    <div key={idx} className="bg-white px-4 py-2.5 rounded-lg border border-gray-100 shadow-sm flex justify-between items-start gap-3">
                                        <span className="text-gray-500 text-xs font-medium shrink-0 pt-0.5">{f.label}</span>
                                        <span className="font-bold text-gray-900 text-xs text-right break-words">{f.value}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* Field Report Order Details Modal */}
                {selectedFieldOrderForDetails && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-lg rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-gray-200 max-h-[90vh]">
                            <div className="bg-gradient-to-r from-[var(--primary-dark)] to-[var(--primary-color)] p-6 relative shrink-0">
                                <button onClick={() => setSelectedFieldOrderForDetails(null)} className="absolute top-4 right-4 text-white/80 hover:text-white bg-black/10 hover:bg-black/20 p-1.5 rounded-full transition-colors">
                                    <div className="icon-x text-lg"></div>
                                </button>
                                <div className="flex items-center gap-4">
                                    <div className="w-20 h-20 rounded-full border-4 border-white/20 overflow-hidden bg-white/10 shrink-0">
                                        {selectedFieldOrderForDetails.userDetails.objectData?.photoUrl ? (
                                            <img src={selectedFieldOrderForDetails.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="icon-user text-white text-3xl w-full h-full flex items-center justify-center"></div>
                                        )}
                                    </div>
                                    <div className="text-white min-w-0">
                                        <h3 className="text-xl font-bold truncate">{selectedFieldOrderForDetails.userDetails.objectData?.fullName || 'Unknown'}</h3>
                                        <p className="text-blue-100 font-mono text-sm">{selectedFieldOrderForDetails.objectData.regNumber}</p>
                                    </div>
                                </div>
                            </div>
                            <div className="p-6 bg-gray-50 flex-1 overflow-y-auto space-y-4">
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Order Info</h4>
                                    <div className="flex justify-between items-start border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm shrink-0">Organization</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right max-w-[65%]">{selectedFieldOrderForDetails.objectData.organizationName}</span>
                                    </div>
                                    <div className="flex justify-between items-start border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm shrink-0">Location</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right max-w-[65%]">{selectedFieldOrderForDetails.objectData.region}, {selectedFieldOrderForDetails.objectData.district}</span>
                                    </div>
                                    <div className="flex justify-between items-start">
                                        <span className="text-gray-500 text-sm shrink-0">Duration</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">{selectedFieldOrderForDetails.objectData.startDate} — {selectedFieldOrderForDetails.objectData.endDate}</span>
                                    </div>
                                </div>
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Payment Info</h4>
                                    <div className="flex justify-between items-center border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm">Phone</span>
                                        <span className="font-mono font-semibold text-gray-900 text-sm">{selectedFieldOrderForDetails.objectData.paymentPhone}</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-gray-500 text-sm">Name</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">{selectedFieldOrderForDetails.objectData.paymentName}</span>
                                    </div>
                                </div>
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex justify-between items-center">
                                    <span className="text-gray-500 text-sm">Order Status</span>
                                    <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${selectedFieldOrderForDetails.objectData.status === 'PAID' ? 'bg-green-50 text-green-600' : 'bg-orange-50 text-orange-600'}`}>
                                        {selectedFieldOrderForDetails.objectData.status === 'PAID' ? getOrderNumber(selectedFieldOrderForDetails) : selectedFieldOrderForDetails.objectData.status}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Research Report Order Details Modal */}
                {selectedResearchOrderForDetails && (() => {
                    const ro = selectedResearchOrderForDetails;
                    const rd = ro.objectData;
                    const rTitle = getResearchOrderTitle(ro);
                    return (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-lg rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-gray-200 max-h-[90vh]">
                            <div className="bg-gradient-to-r from-[var(--primary-dark)] to-[var(--primary-color)] p-6 relative shrink-0">
                                <button onClick={() => setSelectedResearchOrderForDetails(null)} className="absolute top-4 right-4 text-white/80 hover:text-white bg-black/10 hover:bg-black/20 p-1.5 rounded-full transition-colors">
                                    <div className="icon-x text-lg"></div>
                                </button>
                                <div className="flex items-center gap-4">
                                    <div className="w-20 h-20 rounded-full border-4 border-white/20 overflow-hidden bg-white/10 shrink-0">
                                        {ro.userDetails?.objectData?.photoUrl ? (
                                            <img src={ro.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="icon-user text-white text-3xl w-full h-full flex items-center justify-center"></div>
                                        )}
                                    </div>
                                    <div className="text-white min-w-0">
                                        <h3 className="text-xl font-bold truncate">{ro.userDetails?.objectData?.fullName || 'Unknown'}</h3>
                                        <p className="text-blue-100 font-mono text-sm">{rd.regNumber}</p>
                                    </div>
                                </div>
                            </div>
                            <div className="p-6 bg-gray-50 flex-1 overflow-y-auto space-y-4">
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Order Info</h4>
                                    <div className="flex justify-between items-start border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm shrink-0">Report Type</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">Research Report</span>
                                    </div>
                                    <div className="flex justify-between items-start gap-3 border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm shrink-0 pt-1">Research Title</span>
                                        <div className="flex items-start gap-2 justify-end max-w-[70%]">
                                            {rTitle ? (
                                                <span className="font-semibold text-gray-900 text-sm text-right break-words min-w-0">{rTitle}</span>
                                            ) : (
                                                <span className="bg-blue-50 text-blue-600 border border-blue-200 text-xs font-extrabold tracking-wide px-2 py-0.5 rounded">NO TITLE</span>
                                            )}
                                            <button onClick={() => openEditResearchTitle(ro)} className="shrink-0 w-6 h-6 flex items-center justify-center rounded border border-gray-200 bg-white text-gray-500 hover:text-[var(--primary-color)] hover:border-[var(--primary-color)] hover:bg-blue-50 transition-colors shadow-sm" title="Edit Title">
                                                <div className="icon-pen-line text-[12px]"></div>
                                            </button>
                                        </div>
                                    </div>
                                    <div className="flex justify-between items-start border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm shrink-0">Title Option</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">{rd.titleOption === 'HAVE' ? "I Have My Title" : "I Don't Have My Title"}</span>
                                    </div>
                                    <div className="flex justify-between items-start border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm shrink-0">Supervisor</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right max-w-[65%] break-words">{decodeEntities(rd.supervisorName)}</span>
                                    </div>
                                    <div className="flex justify-between items-start">
                                        <span className="text-gray-500 text-sm shrink-0">Order Date</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">{ro.createdAt ? new Date(ro.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</span>
                                    </div>
                                </div>
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Payment Info</h4>
                                    <div className="flex justify-between items-center border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm">Amount</span>
                                        <span className="font-bold text-gray-900 text-sm">{formatTZS(rd.amount || getOrderAmount(rd))}</span>
                                    </div>
                                    <div className="flex justify-between items-center border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm">Phone</span>
                                        <span className="font-mono font-semibold text-gray-900 text-sm">{rd.paymentPhone}</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-gray-500 text-sm">Name</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">{rd.paymentName}</span>
                                    </div>
                                </div>
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex justify-between items-center">
                                    <span className="text-gray-500 text-sm">Order Status</span>
                                    <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${rd.status === 'PAID' ? 'bg-green-50 text-green-600' : 'bg-orange-50 text-orange-600'}`}>
                                        {rd.status === 'PAID' && rd.orderNumber ? normalizeOrderNumber(rd.orderNumber, true) : rd.status}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                    );
                })()}

                {/* Edit Research Title Modal */}
                {editingTitleOrder && (() => {
                    const originalTitle = getResearchOrderTitle(editingTitleOrder);
                    const hasChanged = editTitleValue.trim() !== originalTitle && editTitleValue.trim().length > 0;
                    return (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[130] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-md rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-gray-200 max-h-[90vh]">
                            <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 shrink-0">
                                <h3 className="font-bold text-[var(--primary-color)] flex items-center gap-2"><div className="icon-pen-line"></div> Edit Research Title</h3>
                                <button onClick={() => setEditingTitleOrder(null)} className="text-gray-400 hover:text-gray-600"><div className="icon-x text-xl"></div></button>
                            </div>
                            <div className="p-5 overflow-y-auto">
                                <p className="text-[11px] text-gray-500 mb-2">{editingTitleOrder.userDetails?.objectData?.fullName || 'Student'} · <span className="font-mono">{editingTitleOrder.objectData.regNumber}</span></p>
                                <label className="form-label">Research Title</label>
                                <textarea
                                    ref={editTitleRef}
                                    autoFocus
                                    rows={3}
                                    autoCapitalize="characters"
                                    spellCheck={false}
                                    placeholder="TYPE THE RESEARCH TITLE"
                                    value={editTitleValue}
                                    onChange={(e) => setEditTitleValue(formatResearchTitle(e.target.value))}
                                    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                                    style={{ overflow: 'hidden', resize: 'none' }}
                                    className="input-field w-full font-bold tracking-wide leading-snug"
                                />
                            </div>
                            <div className="p-4 border-t border-gray-100 flex gap-3 bg-white shrink-0">
                                <button onClick={() => setEditingTitleOrder(null)} className="btn-outline w-1/3 py-2">CANCEL</button>
                                <button onClick={handleSaveResearchTitle} disabled={!hasChanged || isSavingTitle} className="btn-primary w-2/3 py-2 shadow-md">
                                    {isSavingTitle ? <div className="icon-loader animate-spin mr-2"></div> : null}
                                    SAVE NEW TITLE
                                </button>
                            </div>
                        </div>
                    </div>
                    );
                })()}

                {selectedUserForDetails && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-lg rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-gray-200">
                            <div className="bg-gradient-to-r from-[var(--primary-dark)] to-[var(--primary-color)] p-6 relative">
                                <button onClick={() => setSelectedUserForDetails(null)} className="absolute top-4 right-4 text-white/80 hover:text-white bg-black/10 hover:bg-black/20 p-1.5 rounded-full transition-colors">
                                    <div className="icon-x text-lg"></div>
                                </button>
                                <div className="flex items-center gap-4">
                                    <div className="w-20 h-20 rounded-full border-4 border-white/20 overflow-hidden bg-white/10 shrink-0">
                                        {selectedUserForDetails.objectData.photoUrl ? (
                                            <img src={selectedUserForDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="icon-user text-white text-3xl w-full h-full flex items-center justify-center"></div>
                                        )}
                                    </div>
                                    <div className="text-white">
                                        <h3 className="text-xl font-bold">{selectedUserForDetails.objectData.fullName}</h3>
                                        <p className="text-blue-100 font-mono text-sm">{selectedUserForDetails.objectData.regNumber}</p>
                                    </div>
                                </div>
                            </div>
                            <div className="p-6 bg-gray-50 flex-1 overflow-y-auto space-y-4">
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Academic Info</h4>
                                    <div className="flex justify-between items-start border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm">University</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right">{selectedUserForDetails.objectData.university}</span>
                                    </div>
                                    <div className="flex justify-between items-start">
                                        <span className="text-gray-500 text-sm">Course</span>
                                        <span className="font-semibold text-gray-900 text-sm text-right max-w-[60%]">{selectedUserForDetails.objectData.course || 'N/A'}</span>
                                    </div>
                                </div>
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm space-y-3">
                                    <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Contact Info</h4>
                                    <div className="flex justify-between items-center border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm">Email</span>
                                        <a href={`mailto:${selectedUserForDetails.objectData.email}`} className="font-semibold text-blue-600 text-sm hover:underline">{selectedUserForDetails.objectData.email}</a>
                                    </div>
                                    <div className="flex justify-between items-center border-b border-gray-50 pb-2">
                                        <span className="text-gray-500 text-sm">Normal Phone</span>
                                        <a href={`tel:${selectedUserForDetails.objectData.normalPhone}`} className="font-semibold text-gray-900 text-sm">{selectedUserForDetails.objectData.normalPhone}</a>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-gray-500 text-sm">WhatsApp</span>
                                        <a href={`https://wa.me/${selectedUserForDetails.objectData.whatsappNumber?.replace('+', '')}`} target="_blank" className="font-semibold text-green-600 text-sm hover:text-green-700 flex items-center gap-1 bg-green-50 px-2 py-1 rounded-lg transition-colors">
                                            <div className="icon-message-circle text-sm"></div> Message
                                        </a>
                                    </div>
                                </div>
                                <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex justify-between items-center">
                                    <span className="text-gray-500 text-sm">Account Status</span>
                                    <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${selectedUserForDetails.objectData.deleted ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'}`}>
                                        {selectedUserForDetails.objectData.deleted ? 'DELETED' : 'ACTIVE'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Supervisor Details Modal */}
                {selectedOrderForSupervisors && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-2xl rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-gray-200">
                            <div className="bg-gradient-to-r from-gray-900 to-gray-800 p-5 relative">
                                <button onClick={() => setSelectedOrderForSupervisors(null)} className="absolute top-4 right-4 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 p-1.5 rounded-full transition-colors">
                                    <div className="icon-x text-lg"></div>
                                </button>
                                <div className="flex items-center gap-4">
                                    <div className="w-16 h-16 rounded-full border-2 border-white/20 overflow-hidden bg-white/10 shrink-0">
                                        {selectedOrderForSupervisors.userDetails.objectData?.photoUrl ? (
                                            <img src={selectedOrderForSupervisors.userDetails.objectData.photoUrl} alt="profile" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="icon-user text-white text-2xl w-full h-full flex items-center justify-center"></div>
                                        )}
                                    </div>
                                    <div className="text-white">
                                        <h3 className="text-lg font-bold">{selectedOrderForSupervisors.userDetails.objectData?.fullName}</h3>
                                        <p className="text-gray-300 font-mono text-xs">{selectedOrderForSupervisors.objectData.regNumber}</p>
                                    </div>
                                </div>
                            </div>
                            <div className="p-5 bg-gray-50 flex-1 overflow-y-auto space-y-4 max-h-[70vh]">
                                {(() => {
                                    let intSup = null;
                                    let extSup = null;
                                    try { intSup = selectedOrderForSupervisors.objectData.internalSupervisor ? JSON.parse(selectedOrderForSupervisors.objectData.internalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}
                                    try { extSup = selectedOrderForSupervisors.objectData.externalSupervisor ? JSON.parse(selectedOrderForSupervisors.objectData.externalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}

                                    return (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                                                <h4 className="text-xs font-bold text-[var(--primary-color)] uppercase tracking-wider mb-3 flex items-center gap-2">
                                                    <div className="icon-user-check"></div> Internal Supervisor
                                                </h4>
                                                {intSup ? (
                                                    <div className="space-y-3">
                                                        <div>
                                                            <span className="text-gray-500 text-[10px] block">Name</span>
                                                            <span className="font-semibold text-gray-900 text-sm whitespace-normal break-words">{intSup.name}</span>
                                                        </div>
                                                        <div>
                                                            <span className="text-gray-500 text-[10px] block">Position/Role</span>
                                                            <span className="font-medium text-gray-700 text-xs whitespace-normal break-words">{intSup.position}</span>
                                                        </div>
                                                        {intSup.phone && (
                                                            <div>
                                                                <span className="text-gray-500 text-[10px] block">Phone Number</span>
                                                                <a href={`tel:${intSup.phone}`} className="font-medium text-blue-600 text-xs hover:underline">{intSup.phone}</a>
                                                            </div>
                                                        )}
                                                        {intSup.email && (
                                                            <div>
                                                                <span className="text-gray-500 text-[10px] block">Email Address</span>
                                                                <a href={`mailto:${intSup.email}`} className="font-medium text-blue-600 text-xs hover:underline break-words">{intSup.email}</a>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="text-gray-400 text-sm italic py-4 text-center">Not Assigned Yet</div>
                                                )}
                                            </div>

                                            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                                                <h4 className="text-xs font-bold text-green-600 uppercase tracking-wider mb-3 flex items-center gap-2">
                                                    <div className="icon-user-check"></div> External Supervisor
                                                </h4>
                                                {extSup ? (
                                                    <div className="space-y-3">
                                                        <div>
                                                            <span className="text-gray-500 text-[10px] block">Name</span>
                                                            <span className="font-semibold text-gray-900 text-sm whitespace-normal break-words">{extSup.name}</span>
                                                        </div>
                                                        <div>
                                                            <span className="text-gray-500 text-[10px] block">Position/Role</span>
                                                            <span className="font-medium text-gray-700 text-xs whitespace-normal break-words">{extSup.position}</span>
                                                        </div>
                                                        {extSup.phone && (
                                                            <div>
                                                                <span className="text-gray-500 text-[10px] block">Phone Number</span>
                                                                <a href={`tel:${extSup.phone}`} className="font-medium text-blue-600 text-xs hover:underline">{extSup.phone}</a>
                                                            </div>
                                                        )}
                                                        {extSup.email && (
                                                            <div>
                                                                <span className="text-gray-500 text-[10px] block">Email Address</span>
                                                                <a href={`mailto:${extSup.email}`} className="font-medium text-blue-600 text-xs hover:underline break-words">{extSup.email}</a>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="text-gray-400 text-sm italic py-4 text-center">Not Assigned Yet</div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>
                    </div>
                )}

                {/* Logbook Viewer Modal */}
                {viewingLogbook && (
                    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-3xl max-h-[85vh] h-fit rounded-2xl flex flex-col overflow-hidden animate-fade-in-up shadow-2xl border border-white/10">
                            <div className="bg-gray-100 p-4 border-b border-gray-200 flex justify-between items-center shrink-0">
                                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                                    <div className="icon-image text-[var(--primary-color)]"></div> Logbook Preview
                                </h3>
                                <div className="flex items-center gap-3">
                                    <button
                                        onClick={() => handleDownloadLogbook(viewingLogbook)}
                                        disabled={isDownloadingLogbook}
                                        className="bg-[var(--primary-color)] hover:bg-[var(--primary-dark)] text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition-colors disabled:opacity-60"
                                    >
                                        <div className={`icon-${isDownloadingLogbook ? 'loader animate-spin' : 'download'} text-sm`}></div> {isDownloadingLogbook ? 'DOWNLOADING...' : 'DOWNLOAD'}
                                    </button>
                                    <button onClick={() => setViewingLogbook(null)} className="text-gray-500 hover:text-red-500 bg-white p-2 rounded-full shadow-sm border border-gray-200 transition-colors">
                                        <div className="icon-x text-lg"></div>
                                    </button>
                                </div>
                            </div>
                            
                            <div className="flex-1 p-4 bg-gray-800 flex justify-center items-start overflow-auto relative">
                                {isViewerImageLoading && (
                                    <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="icon-loader animate-spin text-white text-3xl"></div>
                                    </div>
                                )}
                                <img
                                    src={viewingLogbook}
                                    alt="Logbook"
                                    onLoad={() => setIsViewerImageLoading(false)}
                                    onError={() => setIsViewerImageLoading(false)}
                                    className={`max-w-full h-auto object-contain shadow-2xl rounded-lg transition-opacity duration-200 ${isViewerImageLoading ? 'opacity-0' : 'opacity-100'}`}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export { AdminDashboard };
export default AdminDashboard;
