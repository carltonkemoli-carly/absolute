'use client'

import { useEffect } from 'react'

// Marks the document as scripted, which is all the stylesheet needs to know.
// Anything hidden until it is revealed (see components/Reveal) is shown
// unconditionally when this class is absent, so content is never lost to a
// blocked or failed script.
//
// Revealing itself is deliberately not done here: these pages stream, and a
// script setting attributes on elements React has not hydrated yet produces a
// hydration mismatch that React will not repair.
export default function MotionProvider() {
  useEffect(() => {
    document.documentElement.classList.add('js')
    return () => document.documentElement.classList.remove('js')
  }, [])
  return null
}
