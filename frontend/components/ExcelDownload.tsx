"use client"

import { Button } from "@/components/ui/button"
import { Download, Loader2 } from "lucide-react"
import { useState } from "react"
import type { ColDef } from "ag-grid-community"
import type { PredictionResult } from "./ResultsTable"

interface ExcelDownloadProps {
  results: PredictionResult[]
  columnDefs: ColDef<PredictionResult>[]
  columnVisibility: Record<string, boolean>
  isMixture: boolean
}

export function ExcelDownload({ results, columnDefs, columnVisibility, isMixture }: ExcelDownloadProps) {
  const [isDownloading, setIsDownloading] = useState(false)

  const downloadExcel = async () => {
    if (results.length === 0) return

    setIsDownloading(true)

    try {
      // Dynamically import ExcelJS (client-side only)
      const ExcelJS = (await import('exceljs')).default

      // Create a new workbook and worksheet
      const workbook = new ExcelJS.Workbook()
      const worksheet = workbook.addWorksheet('CMC Predictions')

      // Build columns in the exact order as they appear in the UI (columnDefs order)
      // Include structure columns in their proper positions, exclude counterfactuals
      const excelColumns: any[] = []
      const structureColumnIndices = new Map<string, number>()

      columnDefs.forEach((col) => {
        const field = col.field as string

        // Skip counterfactuals column
        if (field === 'counterfactuals') {
          return
        }

        // Handle structure columns - mark their positions
        if (field === 'structure_1' || field === 'structure_2') {
          structureColumnIndices.set(field, excelColumns.length)
          excelColumns.push({
            header: col.headerName || field,
            key: field,
            width: 30
          })
          return
        }

        // Include ALL data columns in Excel (regardless of UI visibility).
        // Excel export = full API payload; UI visibility is a separate concern.
        let columnWidth = 20
        if (field.toLowerCase().includes('smiles')) {
          columnWidth = 40
        } else if (field.toLowerCase().includes('surfactant')) {
          columnWidth = 25
        }

        excelColumns.push({
          header: col.headerName || field,
          key: field,
          width: columnWidth
        })
      })

      // Track structure columns
      const hasStructure1 = structureColumnIndices.has('structure_1')
      const hasStructure2 = structureColumnIndices.has('structure_2')
      const hasStructure3 = structureColumnIndices.has('structure_3')
      const hasStructure4 = structureColumnIndices.has('structure_4')
      const hasStructure5 = structureColumnIndices.has('structure_5')

      worksheet.columns = excelColumns

      // Style the header row
      const headerRow = worksheet.getRow(1)
      headerRow.font = { bold: true, size: 11, color: { argb: 'FF374151' } }
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFAFAFA' }
      }
      headerRow.alignment = { vertical: 'middle', horizontal: 'center' }
      headerRow.height = 25

      // Add borders to header
      headerRow.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          right: { style: 'thin', color: { argb: 'FFE5E7EB' } }
        }
      })

      // Fetch and cache structure images
      const structureImageCache = new Map<string, ArrayBuffer>()

      const fetchStructureImage = async (smiles: string): Promise<ArrayBuffer | null> => {
        if (structureImageCache.has(smiles)) {
          return structureImageCache.get(smiles)!
        }

        try {
          const response = await fetch('/api/generate-structure', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ smiles, size: 200 })
          })

          if (!response.ok) return null

          const data = await response.json()
          if (data.results.success && data.results.image_base64) {
            // Convert base64 to ArrayBuffer for browser compatibility
            const base64Data = data.results.image_base64
            const binaryString = atob(base64Data)
            const bytes = new Uint8Array(binaryString.length)
            for (let i = 0; i < binaryString.length; i++) {
              bytes[i] = binaryString.charCodeAt(i)
            }
            const buffer = bytes.buffer
            structureImageCache.set(smiles, buffer)
            return buffer
          }
        } catch (error) {
          console.error('Error fetching structure image:', error)
        }

        return null
      }

      // Fetch all structure images in parallel
      const uniqueSmiles = new Set<string>()
      results.forEach(row => {
        // Check all SMILES columns (1-5)
        for (let i = 1; i <= 5; i++) {
          const smiles = row[`SMILES_${i}`] || row[`SMILES_${i}_canon`]
          if (smiles && smiles.trim() !== '') {
            uniqueSmiles.add(smiles)
          }
        }
      })

      // Prefetch all images
      await Promise.all(
        Array.from(uniqueSmiles).map(smiles => fetchStructureImage(smiles))
      )

      // Add data rows
      for (let i = 0; i < results.length; i++) {
        const row = results[i]
        const rowData: any = {}

        // Add data for each column (excluding structure columns which will be images)
        excelColumns.forEach((col) => {
          const field = col.key

          // Skip structure columns - they will be images only
          if (field === 'structure_1' || field === 'structure_2') {
            return
          }

          let value = row[field]

          // Format values
          if (value == null || value === undefined) {
            value = '-'
          } else if (typeof value === 'number') {
            // Round ALL numeric values to 2 decimal places
            value = Math.round(value * 100) / 100
          } else if (typeof value === 'string' && value.trim() === '') {
            value = '-'
          }

          rowData[field] = value
        })

        const excelRow = worksheet.addRow(rowData)

        // Set row height for images (auto-adjusts if text needs more height)
        excelRow.height = 150

        // Center align all cells with text wrapping enabled
        // Apply numFmt '0.00' to every numeric cell so Excel always shows exactly 2 d.p.
        excelRow.eachCell((cell) => {
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFF3F4F6' } },
            left: { style: 'thin', color: { argb: 'FFF3F4F6' } },
            bottom: { style: 'thin', color: { argb: 'FFF3F4F6' } },
            right: { style: 'thin', color: { argb: 'FFF3F4F6' } }
          }
          if (typeof cell.value === 'number') {
            cell.numFmt = '0.00'
          }
        })

        // Add structure images if available (handle all 5 structure columns)
        for (let j = 1; j <= 5; j++) {
          const smiles = row[`SMILES_${j}`] || row[`SMILES_${j}_canon`]
          const structureField = `structure_${j}`
          
          if (smiles && smiles.trim() !== '') {
            const hasStructure = structureColumnIndices.has(structureField)
            if (hasStructure) {
              const imageBuffer = structureImageCache.get(smiles)
              if (imageBuffer) {
                const imageId = workbook.addImage({
                  buffer: imageBuffer as any,
                  extension: 'png'
                })

                const structureColIndex = excelColumns.findIndex(c => c.key === structureField)
                if (structureColIndex !== -1) {
                  worksheet.addImage(imageId, {
                    tl: { col: structureColIndex, row: i + 1 },
                    ext: { width: 180, height: 140 }
                  })
                }
              }
            }
          }
        }
      }

      // Generate Excel file
      const buffer = await workbook.xlsx.writeBuffer()
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      })

      // Download the file
      const link = document.createElement('a')
      const url = URL.createObjectURL(blob)
      link.setAttribute('href', url)
      link.setAttribute('download', 'cmc_prediction_results.xlsx')
      link.style.visibility = 'hidden'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

    } catch (error) {
      console.error('Error generating Excel file:', error)
      alert('Failed to generate Excel file. Please try again.')
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <Button
      onClick={downloadExcel}
      variant="outline"
      size="sm"
      className="gap-2"
      disabled={isDownloading || results.length === 0}
    >
      {isDownloading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          Generating Excel...
        </>
      ) : (
        <>
          <Download className="w-4 h-4" />
          Download
        </>
      )}
    </Button>
  )
}
