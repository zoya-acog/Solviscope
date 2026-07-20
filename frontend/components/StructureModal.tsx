"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"

// High-resolution structure cache (shared across all modal instances)
const highResStructureCache = new Map<string, { data: string | null; loading: boolean; error: boolean }>();

interface StructureModalProps {
  isOpen: boolean
  onClose: () => void
  smiles: string
  size?: number
  imageData?: string | null  // Optional pre-loaded image data
}

export default function StructureModal({
  isOpen,
  onClose,
  smiles,
  size = 500,
  imageData: preloadedImageData = null,
}: StructureModalProps) {
  const [isLoading, setIsLoading] = useState(!preloadedImageData)
  const [imageData, setImageData] = useState<string | null>(preloadedImageData)
  const [error, setError] = useState<string | null>(null)

  // Fetch structure image when modal opens (only if not preloaded)
  useEffect(() => {
    if (isOpen && smiles && !preloadedImageData) {
      // Check cache first
      const cached = highResStructureCache.get(smiles);
      if (cached && cached.data && !cached.error) {
        // Use cached high-res image
        setImageData(cached.data);
        setIsLoading(false);
      } else if (!cached || !cached.loading) {
        // Fetch if not in cache or not currently loading
        fetchStructure();
      }
    } else if (preloadedImageData) {
      setImageData(preloadedImageData)
      setIsLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, smiles, preloadedImageData])

  const fetchStructure = async () => {
    setIsLoading(true)
    setError(null)
    setImageData(null)

    // Mark as loading in cache
    highResStructureCache.set(smiles, { data: null, loading: true, error: false });

    try {
      const response = await fetch('/api/generate-structure', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          smiles,
          size,
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to generate structure')
      }

      const data = await response.json()

      if (data.results.success) {
        let imgSrc = "";
        if (data.results.svg) {
           imgSrc = `data:image/svg+xml;utf8,${encodeURIComponent(data.results.svg)}`;
        } else if (data.results.image_base64) {
           imgSrc = `data:image/png;base64,${data.results.image_base64}`;
        }
        setImageData(imgSrc)
        // Cache the high-res image
        highResStructureCache.set(smiles, { data: imgSrc, loading: false, error: false });
      } else {
        throw new Error(data.results.error || 'Invalid SMILES')
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to generate structure';
      setError(errorMsg);
      // Cache the error
      highResStructureCache.set(smiles, { data: null, loading: false, error: true });
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg p-4">
        {isLoading && (
          <div className="flex flex-col items-center justify-center min-h-[400px] space-y-3">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Generating structure...</p>
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center justify-center min-h-[300px] space-y-3">
            <p className="text-sm text-destructive">{error}</p>
            <Button onClick={fetchStructure} variant="outline" size="sm">
              Retry
            </Button>
          </div>
        )}

        {imageData && !isLoading && (
          <div className="flex items-center justify-center rounded-xl bg-card p-4">
            <img
              src={imageData}
              alt="Molecular structure"
              className="block max-w-full h-auto"
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
