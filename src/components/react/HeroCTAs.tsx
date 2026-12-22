import { useEffect, useState } from 'react'
import { GlassActionButton } from '../liquid-glass/glass-action-button'
import { GlassButton } from '../liquid-glass/glass-button'

export type HeroSlide = {
  title: string
  subtitle: string
  cta: string
  href: string
}

/**
 * Hero CTA pair, glass edition. The primary button follows the carousel:
 * the page script dispatches `hero:slide` on window with the slide index.
 * On press it runs its (instant) action, then the sweep turns the page.
 * Secondary button stays a plain link to #all-calculators.
 */
export default function HeroCTAs({ slides }: { slides: HeroSlide[] }) {
  const [active, setActive] = useState(0)
  useEffect(() => {
    const onSlide = (e: Event) => setActive((e as CustomEvent<number>).detail ?? 0)
    window.addEventListener('hero:slide', onSlide)
    return () => window.removeEventListener('hero:slide', onSlide)
  }, [])

  const slide = slides[Math.min(active, slides.length - 1)] ?? slides[0]
  if (!slide) return null

  return (
    <div className="flex flex-col items-center gap-2.5 sm:gap-3 sm:flex-row lg:justify-start">
      <GlassActionButton
        material="tinted"
        size="lg"
        className="rounded-xl! bg-emerald-600 text-white"
        pendingLabel="Opening…"
        successLabel="Opened ✓"
        resetKey={active}
        onAction={() => new Promise((resolve) => window.setTimeout(resolve, 900))}
        sweep={{
          change: () => window.location.assign(slide.href),
          from: 'center',
          colors: ['#047857', '#059669', '#34d399', '#a7f3d0'],
        }}
      >
        {slide.cta} →
      </GlassActionButton>
      <GlassButton
        asChild
        size="lg"
        className="rounded-xl! text-emerald-700"
      >
        <a href="#all-calculators" className="rounded-xl!">All Calculators</a>
      </GlassButton>
    </div>
  )
}