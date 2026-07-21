"use client"

import { useState, useEffect } from "react"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { structureImageCache } from "@/utils/prediction"

export function StructureThumbnail({
  smiles,
  onClick,
  className,
}: {
  smiles: string
  onClick: () => void
  className?: string
}) {
  const [imageData, setImageData] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const checkCache = () => {
      const cached = structureImageCache.get(smiles)
      if (cached) {
        setImageData(cached.data)
        setIsLoading(cached.loading)
        setError(cached.error)
      }
    }

    checkCache()

    const interval = setInterval(() => {
      const cached = structureImageCache.get(smiles)
      if (cached && (!cached.loading || cached.error)) {
        setImageData(cached.data)
        setIsLoading(cached.loading)
        setError(cached.error)
        clearInterval(interval)
      }
    }, 100)

    return () => clearInterval(interval)
  }, [smiles])

  const baseClassName = cn(
    "flex items-center justify-center rounded-2xl border border-border bg-white shadow-sm",
    className
  )

  if (isLoading) {
    return (
      <div className={baseClassName}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !imageData) {
    return (
      <div className={cn(baseClassName, "text-xs text-muted-foreground")}>
        Invalid
      </div>
    )
  }

  return (
    <button
      type="button"
      className={cn(baseClassName, "cursor-pointer transition-transform hover:scale-[1.02]")}
      onClick={onClick}
    >
      {imageData && imageData.startsWith("<") ? (
        <div
          className="max-h-full max-w-full [&>svg]:max-h-full [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: imageData }}
        />
      ) : (
        <img
          src={`data:image/png;base64,${imageData}`}
          alt="Structure"
          className="max-h-full max-w-full object-contain"
        />
      )}
    </button>
  )
}
