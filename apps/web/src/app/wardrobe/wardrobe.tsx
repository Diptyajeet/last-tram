'use client'
import { useState } from 'react'
import { ask } from '@/lib/api'
import { BODIES, isFree, SHOP, START_LOOK, type ItemKind, type ShopItem } from '@/lib/catalog'
import { fill, text } from '@/text'
import { Button, Choice, Page, Problem } from '@/ui/parts'
import { usePlayer, useTask } from '@/ui/player'
import { Portrait, SoundPicture, TramPicture } from '@/ui/portrait'

const KINDS: ItemKind[] = ['coat', 'hat', 'paint', 'bell', 'horn']

export function Wardrobe() {
  const t = text.wardrobe
  const { me, player, refresh, settings } = usePlayer()
  const { isBusy, problem, run } = useTask()
  const [kind, setKind] = useState<ItemKind>('coat')
  const worn = player?.worn ?? START_LOOK
  const coins = player?.coins ?? 0, level = player?.level ?? 1

  const wear = (change: Partial<typeof worn>) => run(async () => { await ask('wear', { ...worn, ...change }); await refresh() })
  const buy = (item: ShopItem) => run(async () => { await ask('buy', { item: item.id }); await ask('wear', { ...worn, [item.kind]: item.id }); await refresh() })
  const listen = async (item: ShopItem) => {
    const { Sound } = await import('@/game/sound')
    const sound = new Sound({ music: 0, effects: settings.effects }, item.kind === 'bell' ? item.id : 'bell-brass', item.kind === 'horn' ? item.id : 'horn-none')
    sound.ringBell()
    setTimeout(() => sound.dispose(), 2600)
  }
  return (
    <Page title={t.title} wide>
      <p className="mb-6 max-w-prose">{t.about}</p>
      <div className="grid items-start gap-6 md:grid-cols-[15rem_1fr]">
        <div className="mirror">
          <Portrait look={worn} size={150} />
          <TramPicture paint={worn.paint} size={190} />
          <div className="faces" role="group" aria-label={t.body}>
            {Array.from({ length: BODIES }, (_, body) => <button key={body} type="button" aria-label={`${t.body} ${body + 1}`} aria-pressed={worn.body === body} disabled={isBusy || !me} onClick={() => wear({ body })}><Portrait look={{ ...worn, hat: '', body }} size={30} /></button>)}
          </div>
        </div>
        <div>
          <Choice label={t.title} hideLabel value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} />
          <Problem>{problem}</Problem>
          <ul className="racks">
            {SHOP.filter((i) => i.kind === kind).map((item) => {
              const isOwned = isFree(item.id) || (player?.items.includes(item.id) ?? false)
              const isWorn = worn[item.kind] === item.id
              const isPerson = kind === 'coat' || kind === 'hat'
              return (
                <li key={item.id} className={isWorn ? 'is-worn' : ''}>
                  <div className="grid h-28 place-items-center">{isPerson ? <Portrait look={{ ...worn, [kind]: item.id }} size={76} /> : kind === 'paint' ? <TramPicture paint={item.id} /> : <SoundPicture id={item.id} />}</div>
                  <b>{text.items[item.id]}</b>
                  {isWorn ? <span className="py-2">{isPerson ? t.worn : t.used}</span>
                    : isOwned ? <Button disabled={isBusy} onClick={() => wear({ [item.kind]: item.id })}>{isPerson ? t.wear : t.use}<span className="sr-only"> {text.items[item.id]}</span></Button>
                    : level < item.level ? <span className="py-2">{fill(t.level, item.level)} · {fill(t.coins, item.price)}</span>
                    : <Button look="stamp" disabled={isBusy || coins < item.price} onClick={() => buy(item)}>{fill(t.buy, item.price)}<span className="sr-only"> {text.items[item.id]}</span></Button>}
                  {(kind === 'bell' || kind === 'horn') && item.id !== 'horn-none' && <Button look="quiet" onClick={() => listen(item)}>{t.listen}<span className="sr-only"> {text.items[item.id]}</span></Button>}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </Page>
  )
}
