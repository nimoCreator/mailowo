import iconUrl from './icon.png'

let baseIcon: HTMLImageElement | null = null
function loadBase(): Promise<HTMLImageElement> {
  if (baseIcon) return Promise.resolve(baseIcon)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve((baseIcon = img))
    img.onerror = reject
    img.src = iconUrl
  })
}

function label(n: number): string {
  return n > 99 ? '99+' : String(n)
}

function drawBubble(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, text: string): void {
  ctx.fillStyle = '#f14725'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = Math.max(1, r * 0.18)
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const size = text.length >= 3 ? r * 0.95 : text.length === 2 ? r * 1.15 : r * 1.4
  ctx.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`
  ctx.fillText(text, cx, cy + size * 0.05)
}

/** Nakładka na ikonę na pasku zadań (sam bąbelek). */
export function overlayImage(total: number): string {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  drawBubble(c.getContext('2d')!, 16, 16, 15, label(total))
  return c.toDataURL('image/png')
}

/** Ikona w zasobniku: logo z bąbelkiem w rogu. */
export async function trayImage(total: number): Promise<string> {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')!
  ctx.drawImage(await loadBase(), 0, 0, 32, 32)
  if (total > 0) drawBubble(ctx, 21, 21, 11, label(total))
  return c.toDataURL('image/png')
}
