'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { getCurrentProfile } from '@/lib/supabase/helpers'
import { getFrequencyDays } from '@/lib/compliance-utils'
import type { ComplianceFrequency, MaintenanceFrequency, MaintenanceTemplate } from '@/lib/supabase/types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 24 * 60 * 60 * 1000

function isValidDateString(value: string | null | undefined): value is string {
  if (!value || !DATE_RE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

function calculateNextGenerateAt(params: {
  frequency: MaintenanceFrequency | string
  frequency_days?: number | null
  notice_days: number
  target_due_date?: string | null
}): string {
  if (params.frequency === 'one_off') {
    const dueMs = new Date(`${params.target_due_date}T00:00:00.000Z`).getTime()
    return new Date(dueMs - params.notice_days * DAY_MS).toISOString()
  }

  const freqDays = params.frequency === 'custom'
    ? (params.frequency_days ?? 365)
    : getFrequencyDays({
        frequency: params.frequency as ComplianceFrequency,
        frequency_days: params.frequency_days ?? null,
      })

  return new Date(Date.now() + (freqDays - params.notice_days) * DAY_MS).toISOString()
}

// ============================================================
// getTemplates
// ============================================================
export async function getTemplates(siteId?: string | null) {
  const supabase = await createClient()

  let query = supabase
    .from('maintenance_templates')
    .select(`
      *,
      site:sites(id, name, short_name),
      building:buildings(id, name),
      category:asset_categories(id, name, icon, colour)
    `)
    .order('title')

  if (siteId) {
    query = query.eq('site_id', siteId)
  }

  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data ?? []
}

// ============================================================
// addTemplate
// ============================================================
export async function addTemplate(data: {
  site_id: string
  title: string
  description?: string | null
  building_id?: string | null
  asset_id?: string | null
  category_id?: string | null
  priority?: string
  is_compliance?: boolean
  legislation_ref?: string | null
  frequency: MaintenanceFrequency | string
  frequency_days?: number | null
  target_due_date?: string | null
  notice_days: number
  assign_to_role?: string | null
  compliance_obligation_id?: string | null
}) {
  const profile = await getCurrentProfile()
  if (!profile) return { error: 'Not authenticated' }
  if (!['ast_lead', 'safety_officer'].includes(profile.role)) {
    return { error: 'Not authorised' }
  }
  if (!data.title.trim()) return { error: 'A title is required' }
  if (data.frequency === 'one_off' && !isValidDateString(data.target_due_date)) {
    return { error: 'A target due date is required for one-off planned jobs' }
  }
  if (data.frequency === 'custom' && (!data.frequency_days || data.frequency_days < 1)) {
    return { error: 'Custom frequency must be at least one day' }
  }
  if (data.notice_days < 0) return { error: 'Notice days cannot be negative' }

  const supabase = await createClient()
  const isOneOff = data.frequency === 'one_off'

  const nextGenerateAt = calculateNextGenerateAt({
    frequency: data.frequency,
    frequency_days: isOneOff ? null : data.frequency_days,
    notice_days: data.notice_days,
    target_due_date: isOneOff ? data.target_due_date : null,
  })

  const { data: template, error } = await supabase
    .from('maintenance_templates')
    .insert({
      ...data,
      frequency_days: isOneOff ? null : (data.frequency_days ?? null),
      target_due_date: isOneOff ? data.target_due_date : null,
      next_generate_at: nextGenerateAt,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single()

  if (error) return { error: error.message }

  revalidatePath('/settings')
  revalidatePath('/schedules')
  return { success: true, id: template.id }
}

// ============================================================
// updateTemplate
// ============================================================
export async function updateTemplate(
  id: string,
  data: Partial<Omit<MaintenanceTemplate, 'id' | 'created_at' | 'updated_at'>>,
) {
  const profile = await getCurrentProfile()
  if (!profile) return { error: 'Not authenticated' }
  if (!['ast_lead', 'safety_officer'].includes(profile.role)) {
    return { error: 'Not authorised' }
  }

  const supabase = await createClient()
  const { data: existing, error: fetchError } = await supabase
    .from('maintenance_templates')
    .select('frequency, frequency_days, notice_days, target_due_date')
    .eq('id', id)
    .single()
  if (fetchError || !existing) return { error: fetchError?.message ?? 'Schedule not found' }

  const frequency = data.frequency ?? existing.frequency
  const isOneOff = frequency === 'one_off'
  const frequencyDays = isOneOff ? null : (data.frequency_days !== undefined ? data.frequency_days : existing.frequency_days)
  const targetDueDate = isOneOff ? (data.target_due_date !== undefined ? data.target_due_date : existing.target_due_date) : null
  const noticeDays = data.notice_days ?? existing.notice_days

  if (isOneOff && !isValidDateString(targetDueDate)) {
    return { error: 'A target due date is required for one-off planned jobs' }
  }
  if (frequency === 'custom' && (!frequencyDays || frequencyDays < 1)) {
    return { error: 'Custom frequency must be at least one day' }
  }
  if (noticeDays < 0) {
    return { error: 'Notice days cannot be negative' }
  }

  const scheduleChanged = data.frequency !== undefined
    || data.frequency_days !== undefined
    || data.notice_days !== undefined
    || data.target_due_date !== undefined

  const { error } = await supabase
    .from('maintenance_templates')
    .update({
      ...data,
      frequency_days: frequencyDays,
      target_due_date: targetDueDate,
      ...(scheduleChanged ? {
        next_generate_at: calculateNextGenerateAt({
          frequency,
          frequency_days: frequencyDays,
          notice_days: noticeDays,
          target_due_date: targetDueDate,
        }),
      } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) return { error: error.message }

  revalidatePath('/settings')
  revalidatePath('/schedules')
  return { success: true }
}

// ============================================================
// toggleTemplateActive
// ============================================================
export async function toggleTemplateActive(id: string, active: boolean) {
  const profile = await getCurrentProfile()
  if (!profile) return { error: 'Not authenticated' }
  if (!['ast_lead', 'safety_officer'].includes(profile.role)) {
    return { error: 'Not authorised' }
  }

  const supabase = await createClient()
  let nextGeneratePatch: { next_generate_at?: string } = {}

  if (active) {
    const { data: existing } = await supabase
      .from('maintenance_templates')
      .select('frequency, frequency_days, notice_days, target_due_date, next_generate_at')
      .eq('id', id)
      .single()

    if (existing && !existing.next_generate_at) {
      if (existing.frequency === 'one_off' && isValidDateString(existing.target_due_date)) {
        nextGeneratePatch = {
          next_generate_at: calculateNextGenerateAt({
            frequency: existing.frequency,
            notice_days: existing.notice_days,
            target_due_date: existing.target_due_date,
          }),
        }
      } else if (existing.frequency !== 'one_off') {
        nextGeneratePatch = {
          next_generate_at: calculateNextGenerateAt({
            frequency: existing.frequency,
            frequency_days: existing.frequency_days,
            notice_days: existing.notice_days,
          }),
        }
      }
    }
  }

  const { error } = await supabase
    .from('maintenance_templates')
    .update({
      is_active: active,
      ...nextGeneratePatch,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (error) return { error: error.message }
  revalidatePath('/settings')
  revalidatePath('/schedules')
  return { success: true }
}

// ============================================================
// generateTaskNow — manually pull a scheduled job into Tasks
// ============================================================
export async function generateTaskNow(id: string) {
  const profile = await getCurrentProfile()
  if (!profile) return { error: 'Not authenticated' }
  if (!['ast_lead', 'safety_officer'].includes(profile.role)) {
    return { error: 'Not authorised' }
  }

  const supabase = await createClient()
  const { data: template, error: fetchError } = await supabase
    .from('maintenance_templates')
    .select('*')
    .eq('id', id)
    .single()

  if (fetchError || !template) {
    return { error: fetchError?.message ?? 'Schedule not found' }
  }

  const now = new Date().toISOString()
  const isOneOff = template.frequency === 'one_off'
  const dueDate = isOneOff && template.target_due_date
    ? template.target_due_date
    : new Date(Date.now() + template.notice_days * DAY_MS).toISOString().split('T')[0]

  const { data: task, error: taskError } = await supabase
    .from('tasks')
    .insert({
      site_id:          template.site_id,
      building_id:      template.building_id,
      asset_id:         template.asset_id,
      category_id:      template.category_id,
      title:            template.title,
      description:      template.description,
      task_type:        'scheduled',
      priority:         template.priority,
      is_compliance:    template.is_compliance,
      legislation_ref:  template.legislation_ref,
      status:           'open',
      due_date:         dueDate,
      template_id:      template.id,
      created_by:       profile.id,
      public_submission: false,
    })
    .select('id')
    .single()

  if (taskError || !task) {
    return { error: taskError?.message ?? 'Could not create task' }
  }

  if (isOneOff) {
    await supabase
      .from('maintenance_templates')
      .update({
        is_active:         false,
        last_generated_at: now,
        next_generate_at:  null,
        updated_at:        now,
      })
      .eq('id', template.id)
  } else {
    const freqDays = template.frequency === 'custom'
      ? (template.frequency_days ?? 365)
      : getFrequencyDays(template as any)

    await supabase
      .from('maintenance_templates')
      .update({
        last_generated_at: now,
        next_generate_at:  new Date(Date.now() + freqDays * DAY_MS).toISOString(),
        updated_at:        now,
      })
      .eq('id', template.id)
  }

  revalidatePath('/tasks')
  revalidatePath('/dashboard')
  revalidatePath('/schedules')
  revalidatePath('/settings')
  return { success: true, taskId: task.id }
}

export async function deleteTemplate(id: string) {
  const profile = await getCurrentProfile()
  if (!profile) return { error: 'Not authenticated' }
  if (!['ast_lead', 'safety_officer'].includes(profile.role)) {
    return { error: 'Not authorised' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('maintenance_templates')
    .delete()
    .eq('id', id)
    .select('id')

  if (error) return { error: error.message }
  if (!data?.length) return { error: 'Schedule not found or you do not have permission to delete it' }

  revalidatePath('/settings')
  revalidatePath('/schedules')
  return { success: true }
}

// ============================================================
// generateTasksFromTemplates — called by cron endpoint
// Finds templates where next_generate_at <= now,
// creates a task, advances next_generate_at (or deactivates one-offs)
// ============================================================
export async function generateTasksFromTemplates(): Promise<{ generated: number }> {
  const supabase = createServiceClient()

  const now = new Date().toISOString()

  // Fetch due templates
  const { data: templates, error } = await supabase
    .from('maintenance_templates')
    .select('*')
    .eq('is_active', true)
    .lte('next_generate_at', now)

  if (error) throw new Error(error.message)
  if (!templates || templates.length === 0) return { generated: 0 }

  let generated = 0

  for (const template of templates) {
    const isOneOff = template.frequency === 'one_off'

    const dueDate = isOneOff && template.target_due_date
      ? template.target_due_date
      : new Date(Date.now() + template.notice_days * DAY_MS).toISOString().split('T')[0]

    // Create the task
    const { error: taskError } = await supabase
      .from('tasks')
      .insert({
        site_id:          template.site_id,
        building_id:      template.building_id,
        asset_id:         template.asset_id,
        category_id:      template.category_id,
        title:            template.title,
        description:      template.description,
        task_type:        'scheduled',
        priority:         template.priority,
        is_compliance:    template.is_compliance,
        legislation_ref:  template.legislation_ref,
        status:           'open',
        due_date:         dueDate,
        template_id:      template.id,
        public_submission: false,
      })

    if (taskError) {
      console.error('Failed to generate task from template', template.id, taskError.message)
      continue
    }

    if (isOneOff) {
      // One-off planned job fires once and deactivates itself
      await supabase
        .from('maintenance_templates')
        .update({
          is_active:         false,
          last_generated_at: now,
          next_generate_at:  null,
          updated_at:        now,
        })
        .eq('id', template.id)
    } else {
      const freqDays = template.frequency === 'custom'
        ? (template.frequency_days ?? 365)
        : getFrequencyDays(template as any)

      // Advance next_generate_at by frequency_days
      const nextGenerate = new Date(Date.now() + freqDays * DAY_MS).toISOString()

      await supabase
        .from('maintenance_templates')
        .update({
          last_generated_at: now,
          next_generate_at:  nextGenerate,
          updated_at:        now,
        })
        .eq('id', template.id)
    }

    generated++
  }

  return { generated }
}
