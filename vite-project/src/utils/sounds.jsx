// Small synthesized UI sounds (Web Audio API) - no audio files needed.
// Browsers only allow audio after a user interaction, which is always the
// case here because every sound is triggered by a click.

let audioCtx = null;
const getCtx = () => {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
    } catch (e) {
        return null;
    }
};

const tone = (c, { freq, start = 0, dur = 0.15, type = 'sine', gain = 0.12, slideTo }) => {
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
};

const SOUNDS = {
    // happy rising chime - order placed, saved, completed
    success: (c) => {
        tone(c, { freq: 660, dur: 0.14 });
        tone(c, { freq: 880, start: 0.12, dur: 0.18 });
        tone(c, { freq: 1320, start: 0.26, dur: 0.34, gain: 0.09 });
    },
    // low double buzz - something failed
    error: (c) => {
        tone(c, { freq: 220, dur: 0.18, type: 'sawtooth', gain: 0.07 });
        tone(c, { freq: 165, start: 0.2, dur: 0.26, type: 'sawtooth', gain: 0.07 });
    },
    // two short beeps - careful / undone
    warning: (c) => {
        tone(c, { freq: 520, dur: 0.12, type: 'triangle', gain: 0.1 });
        tone(c, { freq: 520, start: 0.17, dur: 0.12, type: 'triangle', gain: 0.1 });
    },
    // single soft note
    info: (c) => tone(c, { freq: 740, dur: 0.18, gain: 0.09 }),
    // falling sweep - deleted
    delete: (c) => {
        tone(c, { freq: 440, dur: 0.22, type: 'triangle', slideTo: 150, gain: 0.11 });
    },
    // one notch of the time roller
    tick: (c) => tone(c, { freq: 1700, dur: 0.025, type: 'triangle', gain: 0.06 }),
    // button taps
    click: (c) => tone(c, { freq: 900, dur: 0.05, type: 'square', gain: 0.03 }),
    toggle: (c) => {
        tone(c, { freq: 600, dur: 0.06, type: 'triangle', gain: 0.07 });
        tone(c, { freq: 800, start: 0.06, dur: 0.07, type: 'triangle', gain: 0.07 });
    },
    confirm: (c) => {
        tone(c, { freq: 700, dur: 0.07, gain: 0.08 });
        tone(c, { freq: 1000, start: 0.07, dur: 0.1, gain: 0.08 });
    },
    close: (c) => tone(c, { freq: 420, dur: 0.07, type: 'triangle', slideTo: 300, gain: 0.06 })
};

export const playSound = (kind = 'click') => {
    const c = getCtx();
    if (!c) return;
    try { (SOUNDS[kind] || SOUNDS.click)(c); } catch (e) { /* sound is optional */ }
};

// Picks the sound that matches what a button does, from its label/icon.
export const soundForButton = (btn) => {
    const text = (btn.textContent || '').trim().toUpperCase();
    const label = `${text} ${(btn.title || '').toUpperCase()}`;
    const html = btn.innerHTML || '';
    if (html.includes('icon-trash') || /DELETE|REMOVE/.test(label)) return 'delete';
    if (/^(YES|SAVE|CONFIRM|RESTORE|APPROVE|UPLOAD|SUBMIT|UNMARK|LOG ?OUT)/.test(text)) return 'confirm';
    if (/^(CANCEL|CLOSE|NO\b|DON'T|STAY|BACK|OK\b)/.test(text) || (text === '' && html.includes('icon-x'))) return 'close';
    if (/^(PAID|UNPAID)$/.test(text)) return 'toggle';
    return 'click';
};
