import React from 'react';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://wezpskolgwmcdnwppdmy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndlenBza29sZ3dtY2Rud3BwZG15Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxNjQ0MDUsImV4cCI6MjEwMzc0MDQwNX0.FTQOoJEfQLYzXv2dylZTjYxXm3ras0L9ZyYGhpF7wLY';
const supabaseClient = createClient(supabaseUrl, supabaseKey);

const generateId = () => 'obj_' + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);

const sanitizeString = (str) => {
    if (typeof str !== 'string') return str;
    return str.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
};

const sanitizeData = (data) => {
    if (Array.isArray(data)) return data.map(sanitizeData);
    if (data !== null && typeof data === 'object') {
        const sanitized = {};
        for (let key in data) {
            sanitized[key] = sanitizeData(data[key]);
        }
        return sanitized;
    }
    return sanitizeString(data);
};

export const dbCreateObject = async (objectType, objectData) => {
    objectData = sanitizeData(objectData);
    const id = generateId();
    // PostgreSQL automatically makes unquoted columns lowercase (objectid, objectdata)
    const payload = { objectid: id, objectdata: objectData };
    const { data, error } = await supabaseClient.from(objectType).insert([payload]).select().single();
    if (error) { console.error('Supabase Insert Error:', error); throw error; }
    return { objectId: data.objectid || data.objectId, objectType, objectData: data.objectdata || data.objectData, createdAt: data.created_at, updatedAt: data.updated_at };
};

export const dbUpdateObject = async (objectType, objectId, objectData) => {
    objectData = sanitizeData(objectData);
    const { data, error } = await supabaseClient.from(objectType).update({ objectdata: objectData, updated_at: new Date().toISOString() }).eq('objectid', objectId).select().single();
    if (error) { console.error('Supabase Update Error:', error); throw error; }
    return { objectId: data.objectid || data.objectId, objectType, objectData: data.objectdata || data.objectData, createdAt: data.created_at, updatedAt: data.updated_at };
};

export const dbGetObject = async (objectType, objectId) => {
    const { data, error } = await supabaseClient.from(objectType).select('*').eq('objectid', objectId).single();
    if (error) { console.error('Supabase Get Error:', error); throw error; }
    return { objectId: data.objectid || data.objectId, objectType, objectData: data.objectdata || data.objectData, createdAt: data.created_at, updatedAt: data.updated_at };
};

export const dbListObjects = async (objectType, limit = 1000, descent = false) => {
    const { data, error } = await supabaseClient.from(objectType).select('*').order('created_at', { ascending: !descent }).limit(limit);
    if (error) { console.error('Supabase List Error:', error); throw error; }
    return {
        items: data.map(d => ({ objectId: d.objectid || d.objectId, objectType, objectData: d.objectdata || d.objectData, createdAt: d.created_at, updatedAt: d.updated_at })),
        nextPageToken: null
    };
};

// Like dbListObjects, but filters at the database level on a field inside
// objectdata (e.g. orderId, regNumber) instead of downloading every row of
// the table and filtering in the browser. Use this whenever you only need
// "rows belonging to X" rather than the whole table.
export const dbListObjectsByField = async (objectType, field, value, limit = 1000, descent = false) => {
    const { data, error } = await supabaseClient
        .from(objectType)
        .select('*')
        .eq(`objectdata->>${field}`, value)
        .order('created_at', { ascending: !descent })
        .limit(limit);
    if (error) { console.error('Supabase List Error:', error); throw error; }
    return {
        items: data.map(d => ({ objectId: d.objectid || d.objectId, objectType, objectData: d.objectdata || d.objectData, createdAt: d.created_at, updatedAt: d.updated_at })),
        nextPageToken: null
    };
};

// Like dbListObjectsByField, but only pulls id + created_at instead of the
// full objectdata JSON. Use this when you only need to know which rows exist
// and in what order (e.g. computing a position/count), not their contents -
// it's the same information at a fraction of the bytes transferred.
export const dbListMinimalByField = async (objectType, field, value) => {
    const { data, error } = await supabaseClient
        .from(objectType)
        .select('objectid, created_at')
        .eq(`objectdata->>${field}`, value)
        .order('created_at', { ascending: true });
    if (error) { console.error('Supabase List Error:', error); throw error; }
    return {
        items: data.map(d => ({ objectId: d.objectid, createdAt: d.created_at }))
    };
};

export const dbDeleteObject = async (objectType, objectId) => {
    const { error } = await supabaseClient.from(objectType).delete().eq('objectid', objectId);
    if (error) { console.error('Supabase Delete Error:', error); throw error; }
};

// Calls the get_student_dashboard_data Postgres function (see the SQL
// migration), which returns a student's orders and logbooks together in a
// single database round trip instead of two separate queries. Throws if the
// RPC isn't available yet (e.g. the SQL function hasn't been created in
// this Supabase project, or the anon role hasn't been granted execute on
// it) - the caller falls back to the previous two-query approach in that
// case, so the app keeps working either way.
export const dbGetStudentDashboardData = async (regNumber) => {
    const { data, error } = await supabaseClient.rpc('get_student_dashboard_data', { p_regnumber: regNumber });
    if (error) { console.error('Supabase RPC Error:', error); throw error; }
    const normalize = (rows, objectType) => (rows || []).map(d => ({
        objectId: d.objectid,
        objectType,
        objectData: d.objectdata,
        createdAt: d.created_at,
        updatedAt: d.updated_at
    }));
    return {
        orders: normalize(data.orders, 'field_report_order'),
        logbooks: normalize(data.logbooks, 'logbook')
    };
};

// Converts a base64 data URL (e.g. "data:image/webp;base64,...") into a Blob
// for upload, without needing a fetch() round trip to decode it.
const dataUrlToBlob = (dataUrl) => {
    const [header, base64] = dataUrl.split(',');
    const mimeMatch = header.match(/data:(.*?);base64/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
};

// Uploads a base64 image to Supabase Storage instead of storing it inline in
// a database row, and returns its public URL. Storing a short URL string in
// objectdata instead of a multi-hundred-KB base64 string is what actually
// fixes database egress: every future query that reads this row (including
// ones that don't even need the image) stops dragging the image bytes along
// with it every single time.
//
// This requires a public Storage bucket named "app-images" to already exist
// in the Supabase project (Storage tab -> New bucket -> Public). If it
// doesn't exist yet, or the upload fails for any reason, this throws so the
// caller can fall back to the previous inline-base64 behavior rather than
// breaking the feature entirely.
export const dbUploadImage = async (folder, base64DataUrl) => {
    if (!base64DataUrl || !base64DataUrl.startsWith('data:image')) {
        return base64DataUrl; // already a URL (or empty) - nothing to do
    }
    const blob = dataUrlToBlob(base64DataUrl);
    const ext = blob.type.split('/')[1] || 'jpg';
    const path = `${folder}/${generateId()}.${ext}`;
    const { error: uploadError } = await supabaseClient.storage
        .from('app-images')
        .upload(path, blob, { contentType: blob.type, upsert: false });
    if (uploadError) {
        console.error('Supabase Storage Upload Error:', uploadError);
        throw uploadError;
    }
    const { data } = supabaseClient.storage.from('app-images').getPublicUrl(path);
    return data.publicUrl;
};

// Uploads any base64 file (PDF, etc.) to Supabase Storage instead of
// storing it inline in a database row, and returns its public URL. This is
// what dbUploadImage does for images, applied to files in general -
// completed report PDFs are often several MB each, and storing them inline
// meant every query on that order (dashboards, admin tables, background
// syncs) pulled the entire PDF along with it every single time, even when
// nobody asked to view it. Falls back to the inline base64 if Storage
// isn't set up yet, so uploading a report still works either way.
export const dbUploadFile = async (folder, base64DataUrl) => {
    if (!base64DataUrl || !base64DataUrl.startsWith('data:')) {
        return base64DataUrl; // already a URL (or empty) - nothing to do
    }
    const blob = dataUrlToBlob(base64DataUrl);
    const ext = blob.type.split('/')[1] || 'bin';
    const path = `${folder}/${generateId()}.${ext}`;
    const { error: uploadError } = await supabaseClient.storage
        .from('app-images')
        .upload(path, blob, { contentType: blob.type, upsert: false });
    if (uploadError) {
        console.error('Supabase Storage Upload Error:', uploadError);
        throw uploadError;
    }
    const { data } = supabaseClient.storage.from('app-images').getPublicUrl(path);
    return data.publicUrl;
};

// Deletes a previously uploaded Storage image given its public URL. Safe to
// call with a base64 string, an empty value, or a URL from a different
// bucket - it silently does nothing unless the URL is actually one of ours.
export const dbDeleteUploadedImage = async (publicUrl) => {
    if (!publicUrl || typeof publicUrl !== 'string') return;
    const marker = '/storage/v1/object/public/app-images/';
    const idx = publicUrl.indexOf(marker);
    if (idx === -1) return; // not one of our Storage URLs (e.g. still base64, or already null)
    const path = publicUrl.slice(idx + marker.length);
    try {
        await supabaseClient.storage.from('app-images').remove([path]);
    } catch (e) {
        console.error('Supabase Storage Delete Error:', e);
    }
};

// IAA's own report tasks (everything except Logbook, Supervisors and the
// Complete Report upload). 44 tasks + 6 logbook pages + 2 supervisors = 52,
// which together make up the 99%; the Complete Report upload is the last 1%.
const IAA_REPORT_TASKS = {
    "Cover Page": ["Logo", "University Details", "Field Details", "Student Details"],
    "Declaration": ["Introduction", "Main Body", "Signature Part"],
    "Acknowledgement": ["Organization", "Internal FIELD Supervisor", "External UDOM Supervisor", "Overall"],
    "Executive Summary": ["Introduction", "Main Body", "Conclusion"],
    "Table of Contents": ["Chapter One: Introduction", "Chapter Two: Main Body", "Chapter Three: Conclusion and Recommendations", "References", "Appendices"],
    "List of Figures": ["Organizational Structure"],
    "List of Tables": ["Tables"],
    "List of Abbreviations": ["Abbreviations"],
    "Chapter One: Introduction": ["Back ground of the Organization", "Vision Statement", "Mission statement", "Organizational Slogan/Motto", "Organizational core Values", "Organizational Objectives", "Organizational core Activities and Services", "Organizational clients", "Organization Structure and Departments", "Project Description"],
    "Chapter Two: Main Body": ["Description and Analysis", "Problem Identification", "Discussion"],
    "Chapter Three: Conclusion and Recommendations": ["Strengths of the project", "Weaknesses of the project", "Benefits of the project", "Recommendations to Organization", "Recommendations to IAA"],
    "References": ["Primary References", "Secondary References", "Tertiary References"],
    "Appendices": ["Informed Consent"]
};

// ---------------------------------------------------------------------
// Research Report tracking steps
// ---------------------------------------------------------------------
// Shared by the student tracking screen, the admin Pending/Settled orders
// and the progress percentage, so all three always agree. Each task has a
// real weight (in % of the whole report): the heavy chapters (literature
// review, methodology, findings) carry far more than a one-page section
// like the Declaration. The weights of all tasks except the final upload
// add up to 99, and uploading the complete report adds the last 1 - the
// same "99% + 1%" convention Field Reports use - so a fully marked order is
// exactly 100%.
export const RESEARCH_TITLE_STEP = "Research Title";
export const RESEARCH_SUPERVISOR_STEP = "My Supervisor";
export const RESEARCH_UPLOAD_STEP = "Uploading Your Complete Report";

const _rs = (title, tasks) => ({ title, subSteps: tasks.map(t => t[0]), weights: tasks.map(t => t[1]) });
export const researchStepsData = [
    _rs(RESEARCH_TITLE_STEP, [["Research Title", 2]]),
    _rs(RESEARCH_SUPERVISOR_STEP, [["Supervisor", 1]]),
    _rs("Declaration", [["Declaration", 1]]),
    _rs("Certification", [["Certification", 1]]),
    _rs("Abstract", [["Abstract", 3]]),
    _rs("Acknowledgements", [["Acknowledgements", 1]]),
    _rs("List of Figures", [["List of Figures", 1]]),
    _rs("List of Tables", [["List of Tables", 1]]),
    _rs("Abbreviations", [["Abbreviations", 1]]),
    _rs("Chapter One: Introduction", [
        ["Background", 3], ["Problem Statement", 3],
        ["General Objective", 1], ["Specific Objectives", 1], ["Research Questions", 1],
        ["Significance: Students", 0.5], ["Significance: Educators and Lecturers", 0.5],
        ["Significance: University Administrators", 0.5], ["Significance: Policy Makers", 0.5],
        ["Significance: Researchers and Academicians", 0.5], ["Significance: Parents and Guardians", 0.5]
    ]),
    _rs("Chapter Two: Literature Review", [
        ["Introduction", 1], ["Definition of Key Concepts", 3], ["Theoretical Review", 5],
        ["Empirical Literature Review", 8], ["Gaps in Existing Knowledge", 2], ["Conceptual Framework", 4]
    ]),
    _rs("Chapter Three: Research Methodology", [
        ["Introduction", 1], ["Research Philosophy", 2], ["Research Design", 2], ["Research Approach", 2],
        ["Research Strategy", 2], ["Questionnaire", 4], ["Area of Study", 1], ["Population of the Study", 1],
        ["Sampling", 3], ["Ethical Considerations", 1]
    ]),
    _rs("Chapter Four: Findings and Discussion", [
        ["Introduction", 1], ["Demographic Characteristics of Respondents", 6],
        ["Discussion on Findings", 10], ["Summary of Discussion", 2]
    ]),
    _rs("Chapter Five: Conclusion and Recommendations", [
        ["Introduction", 1], ["Conclusion", 2], ["Recommendation", 3], ["Suggestions", 1]
    ]),
    _rs("References", [["References", 4]]),
    _rs("Appendices", [["Appendices", 3]]),
    _rs(RESEARCH_UPLOAD_STEP, [["Complete Research Report", 1]])
];

export const isResearchOrderData = (orderData) => orderData?.reportType === 'Research Report';

export const parseOrderProgress = (orderData) => {
    try {
        const raw = orderData?.progress;
        if (!raw) return {};
        return (typeof raw === 'string' ? JSON.parse(raw.replace(/&quot;/g, '"')) : raw) || {};
    } catch (e) { return {}; }
};

// Is one task of a Research Report done? Title and Supervisor are done as
// soon as they have been filled in (at order time, or later by the admin /
// student when the student had no title); the final upload is done when the
// report file exists; everything else is ticked by the admin.
export const isResearchSubDone = (orderData, prog, stepTitle, sub) => {
    if (stepTitle === RESEARCH_TITLE_STEP) return !!(orderData?.researchTitle || '').trim();
    if (stepTitle === RESEARCH_SUPERVISOR_STEP) return !!(orderData?.supervisorName || '').trim();
    if (stepTitle === RESEARCH_UPLOAD_STEP) return !!orderData?.reportPdfUrl;
    return !!(prog && prog[stepTitle] && prog[stepTitle][sub]);
};

// Every task except the final upload is done -> the report is written.
export const isResearchSettled = (orderData, prog) => researchStepsData.every(step =>
    step.title === RESEARCH_UPLOAD_STEP || step.subSteps.every(sub => isResearchSubDone(orderData, prog, step.title, sub))
);

const calculateResearchProgress = (orderData) => {
    const prog = parseOrderProgress(orderData);
    let sum = 0;
    researchStepsData.forEach(step => {
        if (step.title === RESEARCH_UPLOAD_STEP) return;
        step.subSteps.forEach((sub, i) => {
            if (isResearchSubDone(orderData, prog, step.title, sub)) sum += step.weights[i];
        });
    });
    let pct = Math.min(99, Math.floor(sum + 1e-9));
    if (orderData.reportPdfUrl) pct += 1;
    return pct;
};

export const calculateOrderProgress = (orderData, orderId, logbooksList, isIAA = false) => {
    let completed = 0;
    const isResearchProgress = isResearchOrderData(orderData);
    // IAA students have their own, shorter chapter structure (see
    // OrderProgress.jsx), so their total task count differs from UDOM's.
    // Page 7-10 (IAA-only, self-added, not permanent) never count toward
    // either side of the percentage - only the fixed first 6 logbook
    // tasks contribute, exactly like UDOM's Week 1-6.
    let total = isIAA ? 52 : 55;
    
    let prog = {};
    if (orderData.progress) {
        try {
            prog = typeof orderData.progress === 'string' ? JSON.parse(orderData.progress.replace(/&quot;/g, '"')) : orderData.progress;
        } catch(e) {}
    }

    let intSup = null, extSup = null;
    try { intSup = orderData.internalSupervisor ? JSON.parse(orderData.internalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}
    try { extSup = orderData.externalSupervisor ? JSON.parse(orderData.externalSupervisor.replace(/&quot;/g, '"')) : null; } catch(e){}
    if (intSup) completed++;
    if (extSup) completed++;

    const logbookWeeks = isIAA
        ? ["Page 1", "Page 2", "Page 3", "Page 4", "Page 5", "Page 6"]
        : ["Week 1", "Week 2", "Week 3", "Week 4", "Week 5", "Week 6"];
    if (logbooksList) {
        logbookWeeks.forEach(w => {
            // IAA's tasks used to be called "Week N" before being renamed
            // to "Page N" - accept a log saved under either key so a
            // student who uploaded before the rename doesn't lose credit
            // for it without needing a data migration.
            const legacy = isIAA ? w.replace('Page', 'Week') : null;
            const log = logbooksList.find(l => l.objectData.orderId === orderId && (l.objectData.week === w || (legacy && l.objectData.week === legacy)));
            if (log && log.objectData.logbookStatus === 'digitized') completed++;
        });
    }

    const excluded = ["Uploading Logbook", "My Supervisors", "Uploading Your Complete Report"];
    if (prog) {
        Object.keys(prog).forEach(step => {
            if (!excluded.includes(step)) {
                // For IAA only count tasks that exist in IAA's own structure
                // (44 tasks), so leftover ticks saved under an older/UDOM
                // structure can't push the total past what 52 allows.
                if (isIAA && !IAA_REPORT_TASKS[step]) return;
                if (prog[step]) {
                    Object.keys(prog[step]).forEach(sub => {
                        if (isIAA && !IAA_REPORT_TASKS[step].includes(sub)) return;
                        if (prog[step][sub]) completed++;
                    });
                }
            }
        });
    }

    let pct = Math.floor((completed / total) * 99);
    if (pct > 99) pct = 99;
    if (orderData.reportPdfUrl) pct += 1;
    // Research Reports use their own weighted steps instead of equal tasks.
    if (isResearchProgress) pct = calculateResearchProgress(orderData);

    let statusColor = 'bg-red-500';
    let statusTextClass = 'text-red-500';
    let statusLabel = 'Started';

    if (pct === 0) { statusColor = 'bg-red-500'; statusTextClass = 'text-red-500'; statusLabel = 'Not Started'; }
    else if (pct >= 100) { statusColor = 'bg-green-500'; statusTextClass = 'text-green-500'; statusLabel = 'Completed'; }
    else if (pct > 90) { statusColor = 'bg-blue-600'; statusTextClass = 'text-blue-600'; statusLabel = 'Finalizing'; }
    else if (pct > 70) { statusColor = 'bg-green-500'; statusTextClass = 'text-green-500'; statusLabel = 'Almost'; }
    else if (pct > 30) { statusColor = 'bg-yellow-400'; statusTextClass = 'text-yellow-600'; statusLabel = 'In Progress'; }
    else { statusColor = 'bg-orange-500'; statusTextClass = 'text-orange-500'; statusLabel = 'Started'; }

    return { pct, color: statusColor, textColor: statusTextClass, status: statusLabel };
};

// --- Which rows any admin has already viewed (shared by all devices) -------
// Kept in its own table so marking a row never overwrites the order itself.
export const dbListViewedIds = async () => {
    const ids = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseClient.from('admin_viewed').select('objectid').order('objectid').range(from, from + 999);
        if (error) throw error;
        ids.push(...data.map(d => d.objectid));
        if (data.length < 1000) return ids;
    }
};

export const dbMarkViewed = async (ids) => {
    const { error } = await supabaseClient.from('admin_viewed')
        .upsert(ids.map(objectid => ({ objectid })), { onConflict: 'objectid', ignoreDuplicates: true });
    if (error) throw error;
};
