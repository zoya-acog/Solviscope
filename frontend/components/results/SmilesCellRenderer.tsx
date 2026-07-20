"use client"

import { useState } from "react"
import type { MouseEvent as ReactMouseEvent } from "react"
import type { ICellRendererParams } from "ag-grid-community"
import { Button } from "@/components/ui/button"
import { Check, Copy } from "lucide-react"

export const SmilesCellRenderer = (params: ICellRendererParams) => {
  const [copied, setCopied] = useState(false)
  const value = params.value

  if (!value) {
    return <div className="text-gray-400">-</div>
  }

  const handleCopy = async (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error("Failed to copy", error)
    }
  }

  return (
    <div className="group flex h-full min-h-[40px] w-full items-start justify-between gap-2 py-1">
      <span className="flex-1 break-all whitespace-normal text-left text-xs leading-normal">
        {value}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="mt-0.5 h-6 w-6 shrink-0 self-start text-gray-400 hover:text-gray-600"
        onClick={handleCopy}
        title="Copy SMILES"
      >
        {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3 text-gray-500" />}
      </Button>
    </div>
  )
}
