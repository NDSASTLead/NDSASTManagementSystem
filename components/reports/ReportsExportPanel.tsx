'use client'

import { useState } from 'react'
import { Download, FileSpreadsheet, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

interface SiteOption {
  id: string
  name: string
}

export function ReportsExportPanel({ sites }: { sites: SiteOption[] }) {
  const [siteId, setSiteId] = useState<string>('')
  const [fromDate, setFromDate] = useState<string>('')
  const [toDate, setToDate] = useState<string>('')
  const [taskScope, setTaskScope] = useState<'all' | 'open' | 'safety'>('all')

  function buildUrl(base: string, extra?: Record<string, string>) {
    const params = new URLSearchParams()
    if (siteId) params.set('site', siteId)
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (v) params.set(k, v)
      }
    }
    const qs = params.toString()
    return qs ? `${base}?${qs}` : base
  }

  const complianceUrl = buildUrl('/api/exports/compliance')
  const historyUrl = buildUrl('/api/exports/compliance-history', {
    ...(fromDate ? { from: fromDate } : {}),
    ...(toDate ? { to: toDate } : {}),
  })
  const tasksUrl = buildUrl('/api/exports/tasks', {
    scope: taskScope,
    ...(fromDate ? { from: fromDate } : {}),
    ...(toDate ? { to: toDate } : {}),
  })

  return (
    <section
      aria-labelledby="export-heading"
      className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 space-y-4 print:hidden"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-purple-700" />
          <div>
            <h2 id="export-heading" className="text-base font-semibold text-gray-900">
              Export &amp; Print
            </h2>
            <p className="text-xs text-gray-500">
              Download Excel-compatible CSV files or print/save this report as a PDF.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.print()}
          className="h-9"
        >
          <Printer className="w-4 h-4 mr-1.5" />
          Print / Save PDF
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {sites.length > 1 && (
          <div>
            <Label className="text-xs font-medium text-gray-600">Site filter</Label>
            <Select value={siteId || '_all'} onValueChange={v => setSiteId(v === '_all' ? '' : v)}>
              <SelectTrigger className="mt-1 h-9 text-sm">
                <SelectValue placeholder="All sites" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="_all">All sites</SelectItem>
                {sites.map(site => (
                  <SelectItem key={site.id} value={site.id}>{site.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <Label className="text-xs font-medium text-gray-600">From date (history &amp; tasks)</Label>
          <Input
            type="date"
            value={fromDate}
            onChange={e => setFromDate(e.target.value)}
            className="mt-1 h-9 text-sm"
          />
        </div>

        <div>
          <Label className="text-xs font-medium text-gray-600">To date (history &amp; tasks)</Label>
          <Input
            type="date"
            value={toDate}
            onChange={e => setToDate(e.target.value)}
            className="mt-1 h-9 text-sm"
          />
        </div>

        <div>
          <Label className="text-xs font-medium text-gray-600">Tasks export scope</Label>
          <Select value={taskScope} onValueChange={v => setTaskScope(v as 'all' | 'open' | 'safety')}>
            <SelectTrigger className="mt-1 h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tasks</SelectItem>
              <SelectItem value="open">Open tasks only</SelectItem>
              <SelectItem value="safety">Safety &amp; compliance tasks</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild size="sm" className="bg-purple-700 hover:bg-purple-800 h-9">
          <a href={complianceUrl} download>
            <Download className="w-4 h-4 mr-1.5" />
            Compliance register CSV
          </a>
        </Button>
        <Button asChild variant="outline" size="sm" className="h-9">
          <a href={historyUrl} download>
            <Download className="w-4 h-4 mr-1.5" />
            Compliance history CSV
          </a>
        </Button>
        <Button asChild variant="outline" size="sm" className="h-9">
          <a href={tasksUrl} download>
            <Download className="w-4 h-4 mr-1.5" />
            Tasks CSV
          </a>
        </Button>
      </div>
    </section>
  )
}
