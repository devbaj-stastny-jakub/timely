import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { TimerOverlay } from './timer-overlay'
import './overlay.css'

// Entry of the timer HUD window, see src-tauri/src/overlay.rs. Kept apart from the app: no
// router, queries or DB, just the badge.

// Fonts load on first use; fetch them up front so the first flash does not swap fonts mid-animation.
void document.fonts.load("600 13px 'Geist Variable'")
void document.fonts.load("13px 'Geist Mono Variable'")

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TimerOverlay />
  </StrictMode>,
)
