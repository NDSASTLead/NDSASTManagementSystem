import { NextResponse } from 'next/server'
import type { Role } from '@/lib/supabase/types'

export const EXPORT_ROLES: readonly Role[] = ['safety_officer', 'ast_lead', 'trustee']

export function canExport(role: string | null | undefined): boolean {
  return Boolean(role && (EXPORT_ROLES as readonly string[]).includes(role))
}

const DATE_PARAM_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidDateParam(value: string | null): value is string {
  if (!value || !DATE_PARAM_RE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

export function formatIsoDate(value: string | null | undefined): string {
  if (!value) return ''
  if (DATE_PARAM_RE.test(value)) return value
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toISOString().slice(0, 10)
}

export function todaySlug(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * RFC-4180 CSV cell escaping with formula-injection protection for Excel/Sheets.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  let str = String(value)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map(row => row.map(escapeCsvCell).join(',')),
  ]
  // UTF-8 BOM ensures Excel opens UK punctuation / symbols cleanly
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function csvResponse(filename: string, csv: string): NextResponse {
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
