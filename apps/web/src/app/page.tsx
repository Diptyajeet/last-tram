import { text } from '@/text'
import { Doors } from './doors'

export default function Home() {
  const t = text.home
  return (
    <main id="content">
      <section className="hero">
        <div className="hero-inner">
          <h1 className="destination"><span lang="bn">শেষ ট্রাম</span><span>{text.name}</span></h1>
          <p className="hero-tagline">{text.tagline}</p>
          <Doors />
        </div>
      </section>
      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6" aria-labelledby="how">
        <h2 id="how" className="board-title">{t.howTitle}</h2>
        <dl className="jobs">
          {t.how.map(([name, about]) => <div key={name}><dt>{name}</dt><dd>{about}</dd></div>)}
        </dl>
      </section>
    </main>
  )
}
