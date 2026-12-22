import { GlassCard } from '../liquid-glass/glass-card'

export type PopularCalc = {
  category: string
  label: string
  desc: string
  href: string
}

/**
 * Popular Calculators grid, glass edition. Same links as the site's old
 * grid, in the demo layout: category eyebrow, title, description — left
 * aligned, frosted liquid glass, the site's rounded-xl curves.
 */
export default function PopularCalcCards({ calcs }: { calcs: PopularCalc[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {calcs.map((c) => (
        <a key={c.href} href={c.href} className="group flex">
          <GlassCard className="flex w-full flex-col items-start rounded-xl p-5 transition-transform duration-200 group-hover:-translate-y-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-600">{c.category}</p>
            <p className="mt-2 font-semibold text-slate-900">{c.label}</p>
            <p className="mt-1 text-sm leading-snug text-slate-500">{c.desc}</p>
          </GlassCard>
        </a>
      ))}
    </div>
  )
}
