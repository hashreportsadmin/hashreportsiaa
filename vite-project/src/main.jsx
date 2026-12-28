import React from 'react';
import ReactDOM from 'react-dom/client';
import App, { ErrorBoundary } from './App';
import './index.css';
import { playSound, soundForButton } from './utils/sounds';

// One listener gives every button and clickable item, on every screen, a sound
document.addEventListener('click', (e) => {
  const el = e.target.closest?.('button, a, [role="button"], .cursor-pointer');
  if (el && !el.disabled) playSound(soundForButton(el));
}, true);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
