import React from 'react';

// Format name: uppercase, max 3 words, one space
const formatFullName = (val) => {
    let formatted = val.toUpperCase().replace(/[^A-Z\s]/g, '');
    formatted = formatted.replace(/\s+/g, ' '); // Single space
    const words = formatted.split(' ');
    if (words.length > 3) {
        formatted = words.slice(0, 3).join(' ');
    }
    return formatted.trimStart();
};

// Format Reg Number: TXX-XX-XXXXX
const formatRegNumber = (val, oldVal) => {
    if (!val) return 'T';
    
    // Handle backspace logic (user deleted a dash or number)
    if (oldVal && oldVal.length > val.length) {
        if (oldVal.endsWith('-')) {
            return val.slice(0, -1);
        }
        return val;
    }

    let cleaned = val.replace(/[^0-9]/g, ''); // strip everything but numbers (T is added later)
    if (cleaned.startsWith('T')) cleaned = cleaned.substring(1); // just in case
    
    let formatted = 'T';
    if (cleaned.length > 0) formatted += cleaned.substring(0, 2);
    if (cleaned.length >= 2) formatted += '-' + cleaned.substring(2, 4);
    if (cleaned.length >= 4) formatted += '-' + cleaned.substring(4, 9);
    
    return formatted;
};

// Format Phone: +255XXXXXXXXX (first X is 6 or 7)
const formatPhone = (val) => {
    if (!val || val === '+' || val.length < 4) return '+255';
    
    let digits = val.replace(/[^0-9]/g, '');
    
    if (digits.startsWith('255')) {
        digits = digits.substring(3);
    }
    if (digits.startsWith('0')) {
        digits = digits.substring(1);
    }
    
    // allow multiple wrong prefix digits to be stripped
    while (digits.length > 0 && digits[0] !== '6' && digits[0] !== '7') {
        digits = digits.substring(1);
    }
    
    return '+255' + digits.substring(0, 9);
};

// Format Email
const formatEmail = (val, oldVal) => {
    // If backspacing on the domain
    if (oldVal && oldVal.endsWith('@gmail.com') && val.length < oldVal.length) {
        return val.replace(/@.*$/, ''); 
    }
    
    if (val.includes('@') && !val.includes('@gmail.com')) {
        return val.split('@')[0] + '@gmail.com';
    }
    
    return val.replace(/@gmail\.com.*$/, '@gmail.com');
};

// ---------------------------------------------------------------------
// Research Report helpers
// ---------------------------------------------------------------------

// Prices (TZS) for a Research Report, depending on whether the student
// already has a title. Field Reports are a flat 15,000.
const RESEARCH_PRICE_HAVE_TITLE = 25000;
const RESEARCH_PRICE_NO_TITLE = 28000;
const FIELD_PRICE = 15000;

const isResearchOrder = (orderData) => orderData?.reportType === 'Research Report';

// Amount (number) a given order costs.
const getOrderAmount = (orderData) => {
    if (!isResearchOrder(orderData)) return FIELD_PRICE;
    return orderData.titleOption === 'HAVE' ? RESEARCH_PRICE_HAVE_TITLE : RESEARCH_PRICE_NO_TITLE;
};

const formatTZS = (n) => 'TZS ' + Number(n).toLocaleString('en-US');

// An order is "completed" once it has been settled AND the final report
// file has been uploaded. Completed orders only live under My Orders.
const isOrderCompleted = (orderData) => !!(orderData?.settled && orderData?.reportPdfUrl);

// The database escapes < > " ' into HTML entities on save (see db.jsx).
// Free-text fields (titles) need turning back into plain text before they
// are shown in an input box or edited.
const decodeEntities = (str) => {
    if (typeof str !== 'string') return str || '';
    return str
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'");
};

// Words = whitespace separated chunks that contain at least one letter or digit.
const countWords = (str) => (str || '').trim().split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).length;

// Research title: capital letters only, single line, single spaces.
const formatResearchTitle = (val) => (val || '')
    .toUpperCase()
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trimStart();

// Supervisor's name: capital letters, full stops and dashes only.
const formatSupervisorName = (val) => (val || '')
    .toUpperCase()
    .replace(/[^A-Z.\-\s]/g, '')
    .replace(/\s+/g, ' ')
    .trimStart();

// ---------------------------------------------------------------------
// Order numbers: HR0801-FRxx (Field Report) and HR0801-RRxx (Research
// Report), numbered consecutively within each type.
// ---------------------------------------------------------------------
const ORDER_NUMBER_PREFIX = 'HR0801';
const makeOrderNumber = (isResearch, n) =>
    `${ORDER_NUMBER_PREFIX}-${isResearch ? 'RR' : 'FR'}${String(n).padStart(2, '0')}`;
// The running number at the end of any stored order number (old or new format).
const orderNumberSeq = (stored) => {
    const m = /(\d+)$/.exec(String(stored || ''));
    return m ? parseInt(m[1], 10) : NaN;
};
// Orders numbered before this format existed ("HR0801-05", "RR-03") keep
// their running number but are shown in the new format.
const normalizeOrderNumber = (stored, isResearch) => {
    if (!stored) return stored;
    if (/^HR0801-(FR|RR)\d+$/.test(stored)) return stored;
    if (/^(HR0801|RR)-\d+$/.test(stored)) return makeOrderNumber(isResearch, orderNumberSeq(stored));
    return stored;
};

export {
    ORDER_NUMBER_PREFIX, makeOrderNumber, orderNumberSeq, normalizeOrderNumber,
    formatFullName, formatRegNumber, formatPhone, formatEmail,
    RESEARCH_PRICE_HAVE_TITLE, RESEARCH_PRICE_NO_TITLE, FIELD_PRICE,
    isResearchOrder, getOrderAmount, formatTZS, isOrderCompleted,
    decodeEntities, countWords, formatResearchTitle, formatSupervisorName
};
export default formatEmail;
