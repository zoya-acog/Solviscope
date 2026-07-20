/** One category pill in the legend header */
export interface LegendCategory {
  label: string
  color: string
  count: number
}

export interface DownloadChartOptions {
  filename?: string
  scale?: number
  /** When provided a legend header bar is drawn above the chart SVG */
  legend?: {
    totalCount: number
    categories: LegendCategory[]
    activeCategory?: string // category name currently highlighted, if any
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function resolveVarsInSvgString(
  svgString: string,
  rootStyles: CSSStyleDeclaration
): string {
  return svgString.replace(/var\(--([^),]+)(?:,[^)]+)?\)/g, (_match, varName) => {
    const value = rootStyles.getPropertyValue(`--${varName.trim()}`).trim()
    if (!value) {
      if (varName.includes("foreground")) return "#111111"
      if (varName.includes("muted")) return "#888888"
      if (varName.includes("border")) return "#dddddd"
      if (varName.includes("primary")) return "#2563eb"
      if (varName.includes("background")) return "#ffffff"
      return "#000000"
    }
    return value
  })
}

/** canvas roundRect polyfill (Safari <15.4 / older Chrome) */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/**
 * Draw the category filter bar (Show All + category pills) on the canvas.
 * Returns the pixel height consumed so the caller can offset the chart below.
 */
function drawLegendHeader(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  scale: number,
  legend: NonNullable<DownloadChartOptions["legend"]>
): number {
  const BAR_H = 44   // CSS px
  const PAD_X = 12   // CSS px left/right padding
  const PAD_Y = 8    // CSS px top/bottom padding

  const bh = BAR_H * scale  // bar height in canvas px

  // ── Background ────────────────────────────────────────────────────────
  ctx.fillStyle = "#f8fafc"
  ctx.fillRect(0, 0, canvasWidth, bh)

  // ── Bottom border ─────────────────────────────────────────────────────
  ctx.strokeStyle = "#e2e8f0"
  ctx.lineWidth = scale
  ctx.beginPath()
  ctx.moveTo(0, bh - 0.5 * scale)
  ctx.lineTo(canvasWidth, bh - 0.5 * scale)
  ctx.stroke()

  // ── Typography ────────────────────────────────────────────────────────
  const fontSize = 11 * scale
  ctx.font = `600 ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`
  ctx.textBaseline = "middle"

  let x = PAD_X * scale
  const cy = (BAR_H / 2) * scale
  const pillH = 26 * scale
  const pillY = cy - pillH / 2
  const pillR = 7 * scale

  // ── "Show All N" pill ─────────────────────────────────────────────────
  const showAllText = `Show All  ${legend.totalCount}`
  const saW = ctx.measureText(showAllText).width + 14 * scale
  const isShowAllActive = !legend.activeCategory

  ctx.fillStyle = isShowAllActive ? "#0d9488" : "#f1f5f9"
  roundRect(ctx, x, pillY, saW, pillH, pillR)
  ctx.fill()

  ctx.fillStyle = isShowAllActive ? "#ffffff" : "#64748b"
  ctx.fillText(showAllText, x + 7 * scale, cy)
  x += saW + 6 * scale

  // ── Category pills ────────────────────────────────────────────────────
  for (const cat of legend.categories) {
    const DOT_R = 4 * scale
    const DOT_MARGIN = 6 * scale
    const labelText = `${cat.label.charAt(0).toUpperCase() + cat.label.slice(1)}  ${cat.count}`
    const labelW = ctx.measureText(labelText).width
    const pillW = DOT_MARGIN + DOT_R * 2 + DOT_MARGIN + labelW + 10 * scale

    const isActive = legend.activeCategory === cat.label
    ctx.fillStyle = isActive ? "#0d9488" : "#f1f5f9"
    roundRect(ctx, x, pillY, pillW, pillH, pillR)
    ctx.fill()

    // Colour dot
    const dotX = x + DOT_MARGIN + DOT_R
    ctx.fillStyle = isActive ? "#ffffff" : cat.color
    ctx.beginPath()
    ctx.arc(dotX, cy, DOT_R, 0, Math.PI * 2)
    ctx.fill()

    // Label
    ctx.fillStyle = isActive ? "#ffffff" : "#64748b"
    ctx.fillText(labelText, dotX + DOT_R + DOT_MARGIN, cy)

    x += pillW + 6 * scale
  }
  
  // ── Predicted & True values legend (right-aligned) ───────────────────
  let rightX = canvasWidth - 12 * scale // start from right padding
  
  // 1. Draw "True values" text
  const trueText = "True values"
  const trueTextW = ctx.measureText(trueText).width
  rightX -= trueTextW
  ctx.fillStyle = "#64748b"
  ctx.fillText(trueText, rightX, cy)
  
  // 2. Draw "+" icon
  rightX -= 12 * scale
  ctx.font = `700 ${13 * scale}px Inter, ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = "#64748b"
  ctx.textAlign = "center"
  ctx.fillText("+", rightX + 6 * scale, cy - 0.5 * scale)
  ctx.textAlign = "left"
  
  // Restore font
  ctx.font = `600 ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`
  
  // 3. Draw gap
  rightX -= 20 * scale
  
  // 4. Draw "Predicted values" text
  const predText = "Predicted values"
  const predTextW = ctx.measureText(predText).width
  rightX -= predTextW
  ctx.fillStyle = "#64748b"
  ctx.fillText(predText, rightX, cy)
  
  // 5. Draw circle icon
  rightX -= 12 * scale
  ctx.fillStyle = "#64748b"
  ctx.beginPath()
  ctx.arc(rightX + 6 * scale, cy, 3 * scale, 0, Math.PI * 2)
  ctx.fill()

  return bh  // canvas pixels consumed
}

// ─── main export ──────────────────────────────────────────────────────────────

/**
 * Capture the Recharts scatter-chart inside `containerElement` and download it
 * as a high-resolution PNG (2× pixel density by default).
 *
 * When `options.legend` is supplied the function also renders a category
 * filter-bar header above the chart, matching the tab-bar shown in the UI.
 */
export async function downloadChartAsPng(
  containerElement: HTMLElement | null,
  options: DownloadChartOptions | string = {}
): Promise<void> {
  // Accept legacy string signature: downloadChartAsPng(el, "file.png")
  const opts: DownloadChartOptions =
    typeof options === "string" ? { filename: options } : options

  const filename = opts.filename ?? "cmc_predictions_plot.png"
  const scale = opts.scale ?? 2

  if (!containerElement) {
    console.error("downloadChartAsPng: no container element provided.")
    return
  }

  const svgElement = containerElement.querySelector("svg.recharts-surface") || containerElement.querySelector("svg")
  if (!svgElement) {
    console.error("downloadChartAsPng: no <svg> found inside container.")
    return
  }

  try {
    const svgRect = svgElement.getBoundingClientRect()
    const svgW = Math.round(svgRect.width) || 900
    const svgH = Math.round(svgRect.height) || 350

    // ── 1. Clone & stamp explicit dimensions on the SVG ──────────────────
    const clone = svgElement.cloneNode(true) as SVGSVGElement
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg")
    clone.setAttribute("width", String(svgW))
    clone.setAttribute("height", String(svgH))
    clone.style.width = `${svgW}px`
    clone.style.height = `${svgH}px`

    // ── 2. Inline computed styles (resolves Recharts class-based styles) ──
    const liveElements = Array.from(svgElement.querySelectorAll("*"))
    const cloneElements = Array.from(clone.querySelectorAll("*"))
    const INLINE_PROPS = [
      "fill", "stroke", "stroke-width", "stroke-dasharray",
      "opacity", "font-family", "font-size", "font-weight",
      "text-anchor", "dominant-baseline", "color",
    ]

    liveElements.forEach((liveEl, i) => {
      const cloneEl = cloneElements[i] as SVGElement | undefined
      if (!cloneEl) return
      const computed = getComputedStyle(liveEl)
      INLINE_PROPS.forEach((prop) => {
        const val = computed.getPropertyValue(prop)
        if (val) cloneEl.style.setProperty(prop, val)
      })
    })

    // ── 3. Resolve CSS custom properties ─────────────────────────────────
    const rootStyles = getComputedStyle(document.documentElement)
    const serializer = new XMLSerializer()
    let svgString = serializer.serializeToString(clone)
    svgString = resolveVarsInSvgString(svgString, rootStyles)

    // White background rect inside SVG
    svgString = svgString.replace(
      /(<svg[^>]*>)/,
      `$1<rect width="${svgW}" height="${svgH}" fill="#ffffff"/>`
    )

    // ── 4. Decide canvas dimensions ───────────────────────────────────────
    // If we're drawing a legend header we need extra height above the chart
    const legendH = opts.legend ? 44 : 0   // CSS px
    const canvasW = svgW * scale
    const canvasH = (svgH + legendH) * scale

    const canvas = document.createElement("canvas")
    canvas.width = canvasW
    canvas.height = canvasH

    const ctx = canvas.getContext("2d")
    if (!ctx) {
      console.error("downloadChartAsPng: could not get 2D canvas context.")
      return
    }

    // White fill
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvasW, canvasH)

    // ── 5. Draw the legend header (if requested) ──────────────────────────
    if (opts.legend) {
      drawLegendHeader(ctx, canvasW, scale, opts.legend)
    }

    // ── 6. Draw the SVG chart below the legend ────────────────────────────
    const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" })
    const svgUrl = URL.createObjectURL(svgBlob)

    await new Promise<void>((resolve, reject) => {
      const img = new Image()
      img.onload = () => {
        // Draw at 1× CSS px into canvas space (ctx is NOT pre-scaled)
        ctx.drawImage(
          img,
          0, legendH * scale,   // x, y offset on canvas
          svgW * scale,         // draw width  (matches canvas scale)
          svgH * scale          // draw height
        )
        URL.revokeObjectURL(svgUrl)
        resolve()
      }
      img.onerror = (e) => {
        URL.revokeObjectURL(svgUrl)
        reject(e)
      }
      img.src = svgUrl
    })

    // ── 7. Trigger PNG download ───────────────────────────────────────────
    await new Promise<void>((resolve) => {
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) { resolve(); return }
        const pngUrl = URL.createObjectURL(pngBlob)
        const link = document.createElement("a")
        link.href = pngUrl
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(pngUrl)
        resolve()
      }, "image/png")
    })
  } catch (err) {
    console.error("downloadChartAsPng failed:", err)
  }
}

/**
 * @deprecated Use downloadChartAsPng instead.
 */
export function downloadSvgAsFile(
  svgElement: SVGSVGElement | null,
  filename: string = "plot.svg"
): void {
  if (!svgElement) return
  const container = (svgElement.closest("div") ?? svgElement.parentElement) as HTMLElement | null
  downloadChartAsPng(container, { filename: filename.replace(/\.svg$/i, ".png") })
}
