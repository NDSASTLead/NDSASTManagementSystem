'use client'

import { Download, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface ExportActionsProps {
  csvHref: string
  csvLabel?: string
  showPrint?: boolean
}

export function ExportActions({
  csvHref,
  csvLabel = 'Export CSV',
  showPrint = true,
}: ExportActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button asChild variant="outline" size="sm" className="h-9">
        <a href={csvHref} download>
          <Download className="w-4 h-4 mr-1.5" />
          {csvLabel}
        </a>
      </Button>
      {showPrint && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => window.print()}
        >
          <Printer className="w-4 h-4 mr-1.5" />
          Print / PDF
        </Button>
      )}
    </div>
  )
}
