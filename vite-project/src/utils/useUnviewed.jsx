import React from 'react';
import { dbListObjects, dbListViewedIds, dbMarkViewed } from './db';

// Counts rows no admin has opened yet. viewed === null means "not loaded yet".
const useUnviewed = (ids, viewed, setViewed, isOpen) => {
    const unviewed = ids && viewed ? ids.filter(id => !viewed.has(id)) : [];
    React.useEffect(() => {
        if (!isOpen || !unviewed.length) return;
        setViewed(prev => new Set([...prev, ...unviewed]));
        // If saving fails, the next refresh restores the badge state and retries
        dbMarkViewed(unviewed).catch(e => console.error('Could not save viewed rows', e));
    }, [isOpen, unviewed.join()]);
    return isOpen ? 0 : unviewed.length;
};

export const useAdminBadges = (fieldOrders, researchOrders, users, activeTab) => {
    const [appointmentIds, setAppointmentIds] = React.useState(null);
    const [viewed, setViewed] = React.useState(null);
    React.useEffect(() => {
        const load = () => dbListObjects('appointment', 1000, true)
            .then(r => setAppointmentIds(r.items.map(a => a.objectId))).catch(() => {});
        const loadViewed = () => dbListViewedIds().then(ids => setViewed(new Set(ids))).catch(() => {});
        const refresh = () => { load(); loadViewed(); };
        refresh();
        const timer = setInterval(refresh, 20000);
        return () => clearInterval(timer);
    }, []);
    // Only rows that the tables actually show
    const visible = orders => orders.length && users.length ? orders.filter(o => {
        const u = users.find(x => x.objectData.regNumber === o.objectData.regNumber);
        return o.objectData.status !== 'CANCELLED' && u && !u.objectData.deleted;
    }).map(o => o.objectId) : null;
    return {
        'Field Report Orders': useUnviewed(visible(fieldOrders), viewed, setViewed, activeTab === 'Field Report Orders'),
        'Research Report Orders': useUnviewed(visible(researchOrders), viewed, setViewed, activeTab === 'Research Report Orders'),
        'Appointments': useUnviewed(appointmentIds, viewed, setViewed, activeTab === 'Appointments')
    };
};
