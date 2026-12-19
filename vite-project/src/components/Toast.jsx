import React from 'react';

const TOAST_STYLES = {
    success: { box: 'bg-green-50 border-green-200 text-green-800', bar: 'bg-green-500', icon: 'circle-check', iconColor: 'text-green-500' },
    error:   { box: 'bg-red-50 border-red-200 text-red-800',       bar: 'bg-red-500',   icon: 'circle-x',     iconColor: 'text-red-500' },
    delete:  { box: 'bg-red-50 border-red-200 text-red-800',       bar: 'bg-red-500',   icon: 'trash-2',      iconColor: 'text-red-500' },
    warning: { box: 'bg-orange-50 border-orange-200 text-orange-800', bar: 'bg-orange-500', icon: 'triangle-alert', iconColor: 'text-orange-500' },
    info:    { box: 'bg-blue-50 border-blue-200 text-blue-800',    bar: 'bg-blue-500',  icon: 'info',         iconColor: 'text-blue-500' }
};

// Self-closing notifications stacked in the top right corner. The parent
// removes each toast after TOAST_DURATION_MS; the shrinking bar shows how
// long is left.
export const TOAST_DURATION_MS = 4000;

const ToastContainer = ({ toasts, onDismiss }) => (
    <div className="fixed top-4 right-4 z-[400] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-xs pointer-events-none">
        {toasts.map(t => {
            const st = TOAST_STYLES[t.type] || TOAST_STYLES.info;
            return (
                <div key={t.id} className={`toast-enter pointer-events-auto relative overflow-hidden rounded-xl border shadow-lg px-3.5 py-3 flex items-start gap-2.5 ${st.box}`}>
                    <div className={`icon-${st.icon} text-xl shrink-0 mt-0.5 ${st.iconColor}`}></div>
                    <p className="text-xs font-semibold leading-snug flex-1 break-words">{t.message}</p>
                    <button onClick={() => onDismiss(t.id)} className="shrink-0 opacity-50 hover:opacity-100" aria-label="Dismiss">
                        <div className="icon-x text-sm"></div>
                    </button>
                    <div className={`toast-progress absolute bottom-0 left-0 h-1 ${st.bar}`} style={{ animationDuration: `${TOAST_DURATION_MS}ms` }}></div>
                </div>
            );
        })}
    </div>
);

export { ToastContainer };
export default ToastContainer;
