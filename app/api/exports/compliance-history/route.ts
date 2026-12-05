import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/lib/supabase/helpers'
import { CATEGORY_LABELS } from '@/lib/compliance-utils'
import { canExport, csvResponse, formatIsoDate, isValidDateParam, toCsv, todaySlug } from '@/lib/exports/csv'
import { getDisplayName } from '@/lib/utils'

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
  const fromParam = searchParams.get('from')
  const toParam = searchParams.get('to')

  const supabase = await createClient()
  let query = supabase
    .from('compliance_records')
    .select(`
      id,
      completed_at,
      contractor_name,
      certificate_ref,
      expiry_date,
      notes,
      obligation:compliance_obligations(
        id,
        name,
        category,
        legislation_ref,
        site_id,
        site:sites(id, name, short_name)
      ),
      completed_profile:profiles!compliance_records_completed_by_fkey(full_name, display_name)
    `)
    .order('completed_at', { ascending: false })
    .limit(5000)

  if (isValidDateParam(fromParam)) {
    query = query.gte('completed_at', `${fromParam}T00:00:00.000Z`)
  }
  if (isValidDateParam(toParam)) {
    query = query.lte('completed_at', `${toParam}T23:59:59.999Z`)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const records = (data ?? []).filter((row: any) => {
    const ob = Array.isArray(row.obligation) ? row.obligation[0] : row.obligation
    if (!ob) return false
    if (siteFilter && ob.site_id !== siteFilter) return false
    return true
  })

  const headers = [
    'Completed Date',
    'Site',
    'Obligation',
    'Category',
    'Legislation Ref',
    'Completed By',
    'Contractor',
    'Certificate Ref',
    'Expiry Date',
    'Notes',
  ]

  const rows = records.map((row: any) => {
    const ob = Array.isArray(row.obligation) ? row.obligation[0] : row.obligation
    const site = ob ? (Array.isArray(ob.site) ? ob.site[0] : ob.site) : null
    const completedBy = Array.isArray(row.completed_profile)
      ? row.completed_profile[0]
      : row.completed_profile

    return [
      formatIsoDate(row.completed_at),
      site?.name ?? site?.short_name ?? '',
      ob?.name ?? '',
      ob?.category ? (CATEGORY_LABELS[ob.category as keyof typeof CATEGORY_LABELS] ?? ob.category) : '',
      ob?.legislation_ref ?? '',
      completedBy ? getDisplayName(completedBy) : '',
      row.contractor_name ?? '',
      row.certificate_ref ?? '',
      formatIsoDate(row.expiry_date),
      row.notes ?? '',
    ]
  })

  const csv = toCsv(headers, rows)
  return csvResponse(`compliance-history-${todaySlug()}.csv`, csv)
}
