import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile } from '@/lib/supabase/helpers'
import { canExport, csvResponse, formatIsoDate, isValidDateParam, toCsv, todaySlug } from '@/lib/exports/csv'
import { getDisplayName } from '@/lib/utils'

const VALID_SCOPES = new Set(['all', 'open', 'safety'])

export async function GET(req: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }
  if (!canExport(profile.role)) {
    return NextResponse.json({ error: 'Not authorised' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const rawScope = searchParams.get('scope') ?? 'all'
  const scope = VALID_SCOPES.has(rawScope) ? rawScope : 'all'
  const siteFilter = searchParams.get('site') || null
  const fromParam = searchParams.get('from')
  const toParam = searchParams.get('to')

  const supabase = await createClient()
  let query = supabase
    .from('tasks')
    .select(`
      id,
      title,
      description,
      task_type,
      priority,
      status,
      is_compliance,
      legislation_ref,
      due_date,
      completed_at,
      created_at,
      completion_notes,
      site:sites(name, short_name),
      building:buildings(name),
      category:asset_categories(name),
      assigned_profile:profiles!tasks_assigned_to_fkey(full_name, display_name)
    `)
    .order('created_at', { ascending: false })
    .limit(5000)

  if (siteFilter) {
    query = query.eq('site_id', siteFilter)
  }
  if (scope === 'open') {
    query = query.not('status', 'in', '("complete","cancelled")')
  } else if (scope === 'safety') {
    query = query
      .not('status', 'in', '("complete","cancelled")')
      .or('priority.in.(critical,high),legislation_ref.not.is.null,is_compliance.eq.true')
  }
  if (isValidDateParam(fromParam)) {
    query = query.gte('created_at', `${fromParam}T00:00:00.000Z`)
  }
  if (isValidDateParam(toParam)) {
    query = query.lte('created_at', `${toParam}T23:59:59.999Z`)
  }

  const { data, error } = await query
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const headers = [
    'Title',
    'Site',
    'Building',
    'Category',
    'Type',
    'Priority',
    'Status',
    'Compliance',
    'Legislation Ref',
    'Assigned To',
    'Due Date',
    'Completed Date',
    'Created Date',
    'Description',
    'Completion Notes',
  ]

  const rows = (data ?? []).map((task: any) => {
    const site = Array.isArray(task.site) ? task.site[0] : task.site
    const building = Array.isArray(task.building) ? task.building[0] : task.building
    const category = Array.isArray(task.category) ? task.category[0] : task.category
    const assignee = Array.isArray(task.assigned_profile)
      ? task.assigned_profile[0]
      : task.assigned_profile

    return [
      task.title ?? '',
      site?.name ?? site?.short_name ?? '',
      building?.name ?? '',
      category?.name ?? '',
      task.task_type ?? '',
      task.priority ?? '',
      task.status ?? '',
      task.is_compliance ? 'Yes' : 'No',
      task.legislation_ref ?? '',
      assignee ? getDisplayName(assignee) : '',
      formatIsoDate(task.due_date),
      formatIsoDate(task.completed_at),
      formatIsoDate(task.created_at),
      task.description ?? '',
      task.completion_notes ?? '',
    ]
  })

  const prefix = scope === 'safety' ? 'safety-tasks' : scope === 'open' ? 'open-tasks' : 'tasks'
  const csv = toCsv(headers, rows)
  return csvResponse(`${prefix}-${todaySlug()}.csv`, csv)
}
