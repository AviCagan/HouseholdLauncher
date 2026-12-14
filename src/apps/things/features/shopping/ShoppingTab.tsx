import { useMemo, useState, type ReactNode } from 'react'
import { Screen, Section, EmptyState } from '@/components/shell/Screen'
import { ListRow } from '@/components/primitives/ListRow'
import { SwipeRow } from '@/components/primitives/SwipeRow'
import { Icon } from '@/components/primitives/Icon'
import { useData, dataActions } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import { useUI } from '@/store/useUI'
import { fire } from '@/lib/haptics'
import { formatPrice } from '@/lib/money'
import { domainOf } from '@/lib/unfurl'
import { useNow } from '@/lib/ticker'
import { daysUntil } from '@/lib/deadline'
import { openExternal } from '@/apps/things/routing/deeplink'
import { StoresSheet } from './StoresSheet'
import { TripSheet } from './TripSheet'
import { StockSheet } from './StockSheet'
import { isCountish, shoppingCards, storeChips, type StoreCard } from './shoppingView'
import type { Profile, ShoppingItem, Store } from '@/data/types'

/**
 * Shopping (approved Dec 14 design): "Start trip" in the header, a chip per
 * store to narrow the list, and a card per store with what's left to buy.
 * What was ticked off today stays in its card, struck through, with Undo;
 * older purchases are under "Bought earlier". The stores sheet and the stock
 * list are the two chips at the end of the row.
 */
export function ShoppingTab() {
  const items = useData((s) => s.shopping_items)
  const stores = useData((s) => s.stores)
  const profiles = useData((s) => s.profiles)
  const profileId = useProfile((s) => s.profileId)
  const openSheet = useUI((s) => s.openSheet)
  const filter = useUI((s) => s.shopFilter)
  const setFilter = useUI((s) => s.setShopFilter)
  const [stockOpen, setStockOpen] = useState(false)
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])

  const chips = useMemo(() => storeChips(items, stores), [items, stores])
  // A chip whose store has emptied out falls back to All rather than an empty screen.
  const active = chips.some((c) => c.filter === filter) ? filter : 'all'
  const cards = useMemo(() => shoppingCards(items, stores, active, now), [items, stores, active, now])
  const openCount = chips[0]?.count ?? 0
  const earlier = useMemo(
    () =>
      items
        .filter((i) => i.is_done && !(i.completed_at && daysUntil(i.completed_at, now) === 0))
        .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')),
    [items, now],
  )
  const routable = stores.some((st) => !st.is_online && items.some((i) => !i.is_done && i.store_id === st.id))

  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.display_name ?? 'Someone'

  return (
    <>
      <StockSheet open={stockOpen} onClose={() => setStockOpen(false)} />
      <Screen
        title="Shopping"
        count={openCount}
        action={
          <button
            type="button"
            onClick={() => {
              fire('toggleOn')
              openSheet({ kind: 'trip' })
            }}
            disabled={!routable}
            className="flex items-center disabled:opacity-50"
            style={{
              height: 40,
              padding: '0 14px',
              gap: 7,
              borderRadius: 20,
              border: '2.5px solid var(--t-ink)',
              background: 'var(--t-ink)',
              color: 'var(--t-card)',
              font: '800 13px Inter, system-ui, sans-serif',
              boxShadow: '3px 3px 0 var(--accent)',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <circle cx="9" cy="20" r="1.5" />
              <circle cx="18" cy="20" r="1.5" />
              <path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6" />
            </svg>
            Start trip
          </button>
        }
      >
        <div className="scroll-x -mx-4 flex gap-2 px-4 pb-[2px]" role="group" aria-label="Stores">
          {chips.map((c) => (
            <button
              key={c.filter}
              type="button"
              aria-pressed={active === c.filter}
              onClick={() => {
                fire('snap')
                setFilter(c.filter)
              }}
              className={`t-chip${c.loose ? ' t-chip--loose' : ''}`}
            >
              {c.label} {c.count}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              fire('tap')
              openSheet({ kind: 'stores' })
            }}
            className="t-chip t-chip--loose"
          >
            Stores…
          </button>
          <button
            type="button"
            onClick={() => {
              fire('tap')
              setStockOpen(true)
            }}
            aria-label="Stock: what's in the house"
            className="t-chip t-chip--loose"
          >
            Stock
          </button>
        </div>

        {cards.length === 0 && earlier.length === 0 ? (
          <EmptyState
            icon={<Icon name="cart" size={44} strokeWidth={1.5} />}
            title="Nothing to buy"
            hint="Add items below and pick a store for them. Then Start trip works out the driving order."
          />
        ) : (
          <div className="flex flex-col gap-[10px] pt-[10px] lg:grid lg:grid-cols-2 lg:items-start lg:gap-4">
            {cards.map((card) => (
              <StoreCardView
                key={card.store?.id ?? 'anywhere'}
                card={card}
                profiles={profiles}
                onClaim={(item) => profileId && dataActions.toggleClaim('shopping_items', item.id, profileId, item.claimed_by, nameOf)}
              />
            ))}
          </div>
        )}

        <Section label="Bought earlier" count={earlier.length}>
          {earlier.map((item) => (
            <ListRow
              key={item.id}
              table="shopping_items"
              id={item.id}
              title={item.title}
              urgency={item.urgency}
              claimedBy={item.claimed_by}
              profiles={profiles}
              done
              meta={<ShoppingItemMeta item={item} />}
              trailing={
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    void dataActions.remove('shopping_items', item.id)
                  }}
                  aria-label="Delete"
                  className="grid h-8 w-8 place-items-center rounded-full"
                  style={{ color: 'var(--text-faint)' }}
                >
                  <Icon name="trash" size={16} />
                </button>
              }
              onComplete={() => dataActions.toggleShoppingItem(item)}
              onClaim={() => {}}
            />
          ))}
        </Section>
      </Screen>

      <StoresSheet />
      <TripSheet />
    </>
  )
}

/** One store's card: its name on its colour, then the rows. */
function StoreCardView({ card, profiles, onClaim }: { card: StoreCard; profiles: Profile[]; onClaim: (item: ShoppingItem) => void }) {
  const { store } = card
  const count = card.open.length
  return (
    <div style={{ background: 'var(--t-card)', border: '2.5px solid var(--t-ink)', borderRadius: 18, boxShadow: '3px 3px 0 var(--t-ink)', overflow: 'hidden' }}>
      <div
        className="flex items-center justify-between"
        style={{
          padding: '10px 12px 8px',
          borderBottom: '2px solid var(--t-ink)',
          background: store ? `color-mix(in oklab, ${store.color_hex} 22%, var(--t-card))` : 'var(--t-card-2)',
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5 truncate" style={{ fontSize: 14, fontWeight: 800 }}>
          {store ? store.name : 'Anywhere'}
          {store?.is_online && <Icon name="globe" size={12} strokeWidth={2.4} />}
        </div>
        <div className="shrink-0" style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-ink-dim)' }}>
          {count === 1 ? '1 item' : `${count} items`}
          {store?.is_online ? ' · online' : ''}
        </div>
      </div>
      {/* Flat rows inside the card: the swipe row's own outline and shadow off. */}
      <div style={{ ['--card-border' as string]: '0', ['--card-shadow' as string]: 'none', ['--radius' as string]: '0px' }}>
        {[...card.open, ...card.gotToday].map((item, i, all) => (
          <ShopRow
            key={item.id}
            item={item}
            store={store}
            profiles={profiles}
            last={i === all.length - 1}
            onClaim={() => onClaim(item)}
          />
        ))}
      </div>
    </div>
  )
}

function ShopRow({
  item,
  store,
  profiles,
  last,
  onClaim,
}: {
  item: ShoppingItem
  store: Store | null
  profiles: Profile[]
  last: boolean
  onClaim: () => void
}) {
  const openSheet = useUI((s) => s.openSheet)
  const done = item.is_done
  const claimer = item.claimed_by ? profiles.find((p) => p.id === item.claimed_by) : undefined
  const link = item.url ?? store?.url ?? null
  return (
    <SwipeRow
      onComplete={() => dataActions.toggleShoppingItem(item)}
      onClaim={done ? undefined : onClaim}
      completeColor="var(--t-green)"
      onLongPress={() => openSheet({ kind: 'item', table: 'shopping_items', id: item.id })}
      onTap={
        link && !done
          ? () => {
              fire('tap')
              openExternal(link)
            }
          : undefined
      }
      claimLabel={<span className="text-[13px] font-bold" style={{ color: 'var(--text-dim)' }}>claim</span>}
    >
      <div
        className="flex items-center gap-3"
        style={{ height: 46, padding: '0 12px', borderBottom: last ? 'none' : '1px solid var(--t-rule)', color: done ? 'var(--t-ink-faint)' : 'var(--t-ink)' }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void dataActions.toggleShoppingItem(item)
          }}
          aria-label={done ? 'Put back on the list' : 'Got it'}
          className="grid shrink-0 place-items-center"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            border: `2.5px solid ${done ? 'var(--t-green)' : 'var(--t-ink)'}`,
            background: done ? 'var(--t-green)' : 'var(--t-card)',
            color: '#fff',
          }}
        >
          {done && (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden>
              <path d="M5 12l5 5L20 7" />
            </svg>
          )}
        </button>
        <span className="min-w-0 flex-1 truncate" style={{ fontSize: 15, fontWeight: 700, textDecoration: done ? 'line-through' : 'none' }}>
          {item.title}
        </span>
        {done ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              void dataActions.toggleShoppingItem(item)
            }}
            className="shrink-0"
            style={{ border: 0, background: 'transparent', font: '700 12px Inter, system-ui, sans-serif', color: 'var(--t-ink-dim)' }}
          >
            Undo
          </button>
        ) : (
          <ShopTrailing item={item} claimer={claimer} />
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            fire('tap')
            openSheet({ kind: 'item', table: 'shopping_items', id: item.id })
          }}
          aria-label="Edit"
          className="hidden h-8 w-8 shrink-0 place-items-center rounded-full lg:grid"
          style={{ color: 'var(--text-dim)' }}
        >
          <Icon name="pencil" size={15} />
        </button>
      </div>
    </SwipeRow>
  )
}

/** The right-hand end of a row: the amount as a chip, a note as text, or who's getting it. */
function ShopTrailing({ item, claimer }: { item: ShoppingItem; claimer: Profile | undefined }) {
  const bits: ReactNode[] = []
  if (item.quantity) {
    bits.push(
      isCountish(item.quantity) ? (
        <span key="q" style={{ fontSize: 12, fontWeight: 800, padding: '3px 8px', borderRadius: 8, background: 'color-mix(in oklab, var(--accent) 14%, var(--t-card))', color: 'color-mix(in oklab, var(--accent) 75%, black)' }}>
          {item.quantity}
        </span>
      ) : (
        <span key="q" className="truncate" style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-ink-dim)', maxWidth: 110 }}>
          {item.quantity}
        </span>
      ),
    )
  }
  if (item.price_cents != null) bits.push(<span key="p" style={{ fontSize: 12, fontWeight: 700, color: 'var(--t-ink-dim)' }}>{formatPrice(item.price_cents)}</span>)
  if (claimer) {
    bits.push(
      <span key="c" className="truncate" style={{ fontSize: 12, fontWeight: 700, color: `color-mix(in oklab, ${claimer.color_hex} 70%, black)`, maxWidth: 90 }}>
        {claimer.display_name}
      </span>,
    )
  }
  if (bits.length === 0) return null
  return <span className="flex shrink-0 items-center gap-1.5">{bits}</span>
}

/** Quantity, plus a link/price when the item carries an online-store link. */
function ShoppingItemMeta({ item }: { item: ShoppingItem }) {
  if (!item.quantity && !item.url) return undefined
  return (
    <>
      {item.quantity && <span>{item.quantity}</span>}
      {item.url && (
        <span className="flex items-center gap-1">
          <Icon name="link" size={11} strokeWidth={2.4} />
          {domainOf(item.url)}
        </span>
      )}
      {item.price_cents != null && <span>{formatPrice(item.price_cents)}</span>}
    </>
  )
}
