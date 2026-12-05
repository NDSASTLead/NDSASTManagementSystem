import { NextRequest, NextResponse } from 'next/server'
import { getCurrentProfile } from '@/lib/supabase/helpers'
import { getComplianceObligations } from '@/lib/actions/compliance'
import { CATEGORY_LABELS } from '@/lib/compliance-utils'
import { canExport, csvResponse, formatIsoDate, toCsv, todaySlug } from '@/lib/exports/csv'
import { getDisplayName } from '@/lib/utils'

const FREQUENCY_LABELS: Record<string, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  biannual: 'Every 6 months',
  annual: 'Annual',
  '5_yearly': 'Every 5 years',
  custom: 'Custom',
}

const RAG_LABELS: Record<string, string> = {
  red: 'Red (Overdue / Action needed)',
  amber: 'Amber (Due soon)',
  green: 'Green (Current)',
  unknown: 'No record yet',
}

export async function GET(req: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }
  if (!canExport(profile.role)) {
    return NextResponse.json({ error: 'Not authorised' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const siteFilter = searchParams.get('site') || null
  const categoryFilter = searchParams.get('category') || null

  const obligations = await getComplianceObligations(siteFilter)
  const filtered = obligations.filter(ob => {
    if (categoryFilter && ob.category !== categoryFilter) return false
    return true
  })

  const headers = [
    'Site',
    'Obligation',
    'Category',
    'Legislation Ref',
    'Frequency',
    'Status (RAG)',
    'Last Completed',
    'Next Due',
    'Owner',
    'Latest Contractor',
    'Certificate Ref',
    'Expiry Date',
    'Notes',
  ]

  const rows = filtered.map(ob => [
    ob.site?.name ?? ob.site?.short_name ?? '',
    ob.name,
    CATEGORY_LABELS[ob.category] ?? ob.category,
    ob.legislation_ref ?? '',
    ob.frequency === 'custom' && ob.frequency_days
      ? `Every ${ob.frequency_days} days`
      : (FREQUENCY_LABELS[ob.frequency] ?? ob.frequency),
    RAG_LABELS[ob.rag] ?? ob.rag,
    formatIsoDate(ob.latest_record?.completed_at),
    formatIsoDate(ob.next_due_at),
    ob.owner_profile ? getDisplayName(ob.owner_profile) : '',
    ob.latest_record?.contractor_name ?? '',
    ob.latest_record?.certificate_ref ?? '',
    formatIsoDate(ob.latest_record?.expiry_date),
    ob.notes ?? '',
  ])

  const csv = toCsv(headers, rows)
  return csvResponse(`compliance-register-${todaySlug()}.csv`, csv)
}
