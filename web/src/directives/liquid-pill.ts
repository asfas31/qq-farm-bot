import type { Directive, DirectiveBinding } from 'vue'

interface SpringState {
  x: number
  v: number
}

interface LiquidPillState {
  stage: HTMLSpanElement
  goo: HTMLSpanElement
  blobLead: HTMLSpanElement
  blobBridge: HTMLSpanElement
  blobTail: HTMLSpanElement
  glint: HTMLSpanElement
  mutationObserver: MutationObserver
  resizeObserver: ResizeObserver | null
  activeEl: HTMLElement | null
  initialized: boolean
  pendingAnimate: boolean
  measureRafId: number
  animRafId: number
  animStartTs: number
  lastTs: number
  targetX: number
  targetY: number
  targetW: number
  targetH: number
  lastHostW: number
  lastHostH: number
  // Scheme B: 3-blob Gooey Metaball Surface-Tension Bridge springs
  lead: SpringState
  bridge: SpringState
  tail: SpringState
  leadW: SpringState
  tailW: SpringState
  cy: SpringState
  cleanupFns: Array<() => void>
}

const ACTIVE_SELECTOR = [
  ':scope > [aria-selected="true"]',
  ':scope > [aria-pressed="true"]',
  ':scope > [aria-current="page"]',
  ':scope > .is-active',
  ':scope > .mobile-bottom-nav__item--active',
].join(', ')

const MAX_FLOW_DURATION_MS = 950
const FIXED_STEP_SEC = 1 / 120
const stateMap = new WeakMap<HTMLElement, LiquidPillState>()

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function stepSpring(s: SpringState, target: number, stiffness: number, damping: number, dt: number) {
  const force = (target - s.x) * stiffness
  s.v += (force - s.v * damping) * dt
  s.x += s.v * dt
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function findActive(host: HTMLElement): HTMLElement | null {
  try {
    return host.querySelector<HTMLElement>(ACTIVE_SELECTOR)
  }
  catch {
    return null
  }
}

function applyVisuals(state: LiquidPillState, flowing: boolean) {
  const { blobLead, blobBridge, blobTail, glint, goo, lead, bridge, tail, leadW, tailW, cy, targetW, targetH } = state
  const h = Math.max(12, targetH)
  const isSm = h <= 30
  const isWide = !isSm && state.lastHostW > 480
  if (goo.classList.contains('liquid-pill-goo--sm') !== isSm)
    goo.classList.toggle('liquid-pill-goo--sm', isSm)
  if (goo.classList.contains('liquid-pill-goo--wide') !== isWide)
    goo.classList.toggle('liquid-pill-goo--wide', isWide)

  if (!flowing) {
    blobLead.style.width = `${targetW.toFixed(2)}px`
    blobLead.style.height = `${h.toFixed(2)}px`
    blobLead.style.transform = `translate3d(${(state.targetX - targetW / 2).toFixed(2)}px, ${(state.targetY - h / 2).toFixed(2)}px, 0)`
    blobBridge.style.opacity = '0'
    blobTail.style.opacity = '0'

    const glintW = Math.max(20, targetW - 14)
    const glintH = Math.max(8, h - 4)
    glint.style.width = `${glintW.toFixed(2)}px`
    glint.style.height = `${glintH.toFixed(2)}px`
    glint.style.transform = `translate3d(${(state.targetX - glintW / 2).toFixed(2)}px, ${(state.targetY - glintH / 2).toFixed(2)}px, 0)`
    glint.style.opacity = '0.85'
    return
  }

  // Scheme B (Gooey Metaball Surface-Tension Bridge) across all segmented controls & PageTabs.
  const spread = Math.abs(lead.x - tail.x)
  const refSpan = Math.max(40, Math.min(targetW, h * 5.5) * 0.72)
  const spanRatio = clamp(spread / refSpan, 0, 1)

  // Lead droplet: races ahead as a plump rounded droplet, then opens cleanly into full pill width
  const leadPinchTarget = Math.min(leadW.x * 0.68, Math.max(h * 2.1, leadW.x * 0.42))
  const lW = Math.max(h * 1.1, lerp(leadW.x, leadPinchTarget, spanRatio * 0.72))
  const lH = Math.max(10, h - spanRatio * 1.5)
  blobLead.style.width = `${lW.toFixed(2)}px`
  blobLead.style.height = `${lH.toFixed(2)}px`
  blobLead.style.transform = `translate3d(${(lead.x - lW / 2).toFixed(2)}px, ${(cy.x - lH / 2).toFixed(2)}px, 0)`

  // Tail droplet: clings briefly as a smaller trailing orb, then snaps in with surface tension
  const tH = Math.max(12, h * (0.95 - spanRatio * 0.28))
  const tailOrbTarget = Math.min(tailW.x * 0.48, Math.max(h * 1.6, targetW * 0.24))
  const tW = Math.max(tH * 1.05, lerp(lW * 0.9, tailOrbTarget, spanRatio))
  blobTail.style.opacity = '1'
  blobTail.style.width = `${tW.toFixed(2)}px`
  blobTail.style.height = `${tH.toFixed(2)}px`
  blobTail.style.transform = `translate3d(${(tail.x - tW / 2).toFixed(2)}px, ${(cy.x - tH / 2).toFixed(2)}px, 0)`

  // Bridge droplet: concave pinched waist always wide enough to fuse lead & tail through the SVG goo filter
  // (prevents wide 2K PageTabs from tearing into 3 detached pills mid-flight)
  const bH = Math.max(11, h * (0.94 - spanRatio * 0.52))
  const minSpanBridge = Math.max(0, spread - (lW + tW) * 0.34 + bH * 1.25)
  const naturalBridge = lerp(lW * 0.8, Math.min(spread * 0.44, lW * 0.56), spanRatio)
  const bW = Math.max(bH * 1.05, naturalBridge, minSpanBridge)
  const bCenter = minSpanBridge > naturalBridge
    ? (lead.x + tail.x) / 2
    : (lead.x + bridge.x * 1.2 + tail.x) / 3.2
  blobBridge.style.opacity = '1'
  blobBridge.style.width = `${bW.toFixed(2)}px`
  blobBridge.style.height = `${bH.toFixed(2)}px`
  blobBridge.style.transform = `translate3d(${(bCenter - bW / 2).toFixed(2)}px, ${(cy.x - bH / 2).toFixed(2)}px, 0)`

  // Soft top sheen fades out while stretching so fused gooey silhouette stays completely clean
  const glintW = Math.max(20, lW - 14)
  const glintH = Math.max(8, lH - 4)
  glint.style.width = `${glintW.toFixed(2)}px`
  glint.style.height = `${glintH.toFixed(2)}px`
  glint.style.transform = `translate3d(${(lead.x - glintW / 2).toFixed(2)}px, ${(cy.x - glintH / 2).toFixed(2)}px, 0)`
  glint.style.opacity = `${clamp(1 - spanRatio * 0.9, 0.08, 0.85).toFixed(2)}`
}

function snapToTarget(host: HTMLElement, state: LiquidPillState) {
  if (state.animRafId) {
    window.cancelAnimationFrame(state.animRafId)
    state.animRafId = 0
  }
  state.lastTs = 0
  state.animStartTs = 0
  state.lead.x = state.bridge.x = state.tail.x = state.targetX
  state.lead.v = state.bridge.v = state.tail.v = 0
  state.leadW.x = state.targetW
  state.leadW.v = 0
  state.tailW.x = state.targetW * 0.72
  state.tailW.v = 0
  state.cy.x = state.targetY
  state.cy.v = 0
  host.removeAttribute('data-lp-flowing')
  host.removeAttribute('data-lp-goo')
  applyVisuals(state, false)
}

function startAnimation(host: HTMLElement, state: LiquidPillState) {
  host.setAttribute('data-lp-flowing', '1')
  host.setAttribute('data-lp-goo', '1')

  state.animStartTs = 0
  if (state.animRafId)
    return

  const tick = (ts: number) => {
    if (!state.lastTs) {
      state.lastTs = ts
      state.animStartTs = ts
    }
    // Substep elapsed frame time (up to 64ms) so heavy tab content mounts never stall or destabilize springs
    let remaining = Math.min((ts - state.lastTs) / 1000, 0.064)
    state.lastTs = ts

    // Keep Scheme B's signature concave water-bridge pinch; on wide 2K PageTabs tether tail within meniscus reach
    const isWideChannel = state.targetW > state.targetH * 5
    const tailK = isWideChannel ? 145 : 80
    const tailD = isWideChannel ? 18 : 13.5
    const bridgeK = isWideChannel ? 210 : 145
    const bridgeD = isWideChannel ? 20 : 16.5
    const maxMeniscusStretch = Math.max(180, state.targetW * 0.62)

    while (remaining > 1e-4) {
      const step = Math.min(remaining, FIXED_STEP_SEC)
      stepSpring(state.lead, state.targetX, 350, 23, step)
      stepSpring(state.bridge, state.lead.x, bridgeK, bridgeD, step)
      stepSpring(state.tail, state.targetX, tailK, tailD, step)
      // Surface-tension tether: on very wide 2K jumps tail stretches cleanly without tearing detached gaps
      const delta = state.lead.x - state.tail.x
      if (Math.abs(delta) > maxMeniscusStretch)
        state.tail.x = state.lead.x - Math.sign(delta) * maxMeniscusStretch
      stepSpring(state.leadW, state.targetW, 260, 22, step)
      stepSpring(state.tailW, state.targetW * 0.64, 175, 18.5, step)
      stepSpring(state.cy, state.targetY, 340, 26, step)
      remaining -= step
    }

    const elapsed = state.animStartTs ? ts - state.animStartTs : 0
    const settled = elapsed >= MAX_FLOW_DURATION_MS
      || (Math.abs(state.lead.x - state.targetX) < 0.35
        && Math.abs(state.tail.x - state.targetX) < 0.5
        && Math.abs(state.bridge.x - state.targetX) < 0.5
        && Math.abs(state.lead.v) < 2.2
        && Math.abs(state.tail.v) < 2.2
        && Math.abs(state.leadW.x - state.targetW) < 0.45
        && Math.abs(state.cy.x - state.targetY) < 0.35)

    if (settled) {
      snapToTarget(host, state)
    }
    else {
      applyVisuals(state, true)
      state.animRafId = window.requestAnimationFrame(tick)
    }
  }

  state.lastTs = 0
  applyVisuals(state, true)
  state.animRafId = window.requestAnimationFrame(tick)
}

function measureAndApply(host: HTMLElement, state: LiquidPillState, animate: boolean) {
  const active = findActive(host)
  if (!active || active.offsetWidth === 0 || active.offsetHeight === 0) {
    state.stage.style.opacity = '0'
    host.removeAttribute('data-lp-ready')
    host.removeAttribute('data-lp-flowing')
    host.removeAttribute('data-lp-goo')
    state.activeEl = null
    if (state.animRafId) {
      window.cancelAnimationFrame(state.animRafId)
      state.animRafId = 0
    }
    return
  }

  const prevEl = state.activeEl
  const prevX = state.targetX
  const prevY = state.targetY
  const prevW = state.targetW
  const w = active.offsetWidth
  const h = active.offsetHeight
  const cx = active.offsetLeft + w / 2
  const cy = active.offsetTop + h / 2
  const moved = Boolean(
    state.initialized
    && prevW > 0
    && prevEl
    && prevEl !== active
    && (Math.abs(cx - prevX) > 2 || Math.abs(cy - prevY) > 2),
  )

  state.targetX = cx
  state.targetY = cy
  state.targetW = w
  state.targetH = h
  state.lastHostW = host.offsetWidth
  state.lastHostH = host.offsetHeight
  state.stage.style.opacity = '1'
  host.setAttribute('data-lp-ready', '1')

  if (!animate && state.animRafId && state.initialized && prevW > 0 && !prefersReducedMotion()) {
    // Host resized mid-flight (e.g. scrollbar or bold label width change): keep active Scheme B spring gliding smoothly to the updated target.
    state.activeEl = active
    return
  }

  if (!animate || !state.initialized || prevW <= 0 || prefersReducedMotion() || (!moved && !state.animRafId)) {
    snapToTarget(host, state)
  }
  else {
    startAnimation(host, state)
  }

  state.activeEl = active
  state.initialized = true
}

function scheduleMeasure(host: HTMLElement, state: LiquidPillState, animate: boolean) {
  state.pendingAnimate = state.pendingAnimate || animate
  if (state.measureRafId)
    window.cancelAnimationFrame(state.measureRafId)
  state.measureRafId = window.requestAnimationFrame(() => {
    state.measureRafId = 0
    const shouldAnimate = state.pendingAnimate
    state.pendingAnimate = false
    measureAndApply(host, state, shouldAnimate)
  })
}

export function attachLiquidPill(host: HTMLElement, binding?: DirectiveBinding<string | undefined>) {
  if (typeof window === 'undefined' || stateMap.has(host))
    return
  host.classList.add('liquid-pill-host')
  if (typeof binding?.value === 'string' && binding.value.trim())
    host.style.setProperty('--lp-radius', binding.value.trim())

  const stage = document.createElement('span')
  stage.className = 'liquid-pill-stage'
  stage.setAttribute('aria-hidden', 'true')
  stage.style.opacity = '0'

  const gooWrap = document.createElement('span')
  gooWrap.className = 'liquid-pill-goo-wrap'

  const goo = document.createElement('span')
  goo.className = 'liquid-pill-goo'

  const blobTail = document.createElement('span')
  blobTail.className = 'liquid-pill-blob liquid-pill-blob--tail'
  const blobBridge = document.createElement('span')
  blobBridge.className = 'liquid-pill-blob liquid-pill-blob--bridge'
  const blobLead = document.createElement('span')
  blobLead.className = 'liquid-pill-blob liquid-pill-blob--lead'

  goo.appendChild(blobTail)
  goo.appendChild(blobBridge)
  goo.appendChild(blobLead)
  gooWrap.appendChild(goo)

  const glint = document.createElement('span')
  glint.className = 'liquid-pill-glint'

  stage.appendChild(gooWrap)
  stage.appendChild(glint)
  host.insertBefore(stage, host.firstChild)

  const state: LiquidPillState = {
    stage,
    goo,
    blobLead,
    blobBridge,
    blobTail,
    glint,
    mutationObserver: new MutationObserver((mutations) => {
      if (!mutations.some(m => !state.stage.contains(m.target)))
        return
      scheduleMeasure(host, state, true)
    }),
    resizeObserver: null,
    activeEl: null,
    initialized: false,
    pendingAnimate: false,
    measureRafId: 0,
    animRafId: 0,
    animStartTs: 0,
    lastTs: 0,
    targetX: 0,
    targetY: 0,
    targetW: 0,
    targetH: 0,
    lastHostW: host.offsetWidth,
    lastHostH: host.offsetHeight,
    lead: { x: 0, v: 0 },
    bridge: { x: 0, v: 0 },
    tail: { x: 0, v: 0 },
    leadW: { x: 0, v: 0 },
    tailW: { x: 0, v: 0 },
    cy: { x: 0, v: 0 },
    cleanupFns: [],
  }

  state.mutationObserver.observe(host, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'aria-selected', 'aria-pressed', 'aria-current'],
  })

  if (typeof ResizeObserver !== 'undefined') {
    state.resizeObserver = new ResizeObserver(() => {
      const nextW = host.offsetWidth
      const nextH = host.offsetHeight
      if (Math.abs(nextW - state.lastHostW) < 1 && Math.abs(nextH - state.lastHostH) < 1)
        return
      state.lastHostW = nextW
      state.lastHostH = nextH
      scheduleMeasure(host, state, false)
    })
    state.resizeObserver.observe(host)
  }

  const onResize = () => scheduleMeasure(host, state, false)
  window.addEventListener('resize', onResize, { passive: true })
  state.cleanupFns.push(() => window.removeEventListener('resize', onResize))
  if (document.fonts?.ready)
    void document.fonts.ready.then(onResize)

  stateMap.set(host, state)
  scheduleMeasure(host, state, false)
}

export function detachLiquidPill(host: HTMLElement) {
  const state = stateMap.get(host)
  if (!state)
    return
  state.mutationObserver.disconnect()
  state.resizeObserver?.disconnect()
  if (state.measureRafId)
    window.cancelAnimationFrame(state.measureRafId)
  if (state.animRafId)
    window.cancelAnimationFrame(state.animRafId)
  for (const fn of state.cleanupFns)
    fn()
  state.stage.remove()
  host.classList.remove('liquid-pill-host')
  host.removeAttribute('data-lp-ready')
  host.removeAttribute('data-lp-flowing')
  host.removeAttribute('data-lp-goo')
  stateMap.delete(host)
}

export const vLiquidPill: Directive<HTMLElement, string | undefined> = {
  mounted(el, binding) {
    attachLiquidPill(el, binding)
  },
  updated(el) {
    const state = stateMap.get(el)
    if (state)
      scheduleMeasure(el, state, true)
  },
  unmounted(el) {
    detachLiquidPill(el)
  },
}
