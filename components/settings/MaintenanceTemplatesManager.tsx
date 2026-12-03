'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  addTemplate,
  deleteTemplate,
  generateTaskNow,
  toggleTemplateActive,
  updateTemplate,
} from '@/lib/actions/maintenance-templates'
import { toast } from 'sonner'
import type { Site, Building, MaintenanceTemplate, AssetCategory } from '@/lib/supabase/types'

interface Props {
  sites: (Site & { buildings: Building[]; templates: MaintenanceTemplate[] })[]
  categories: AssetCategory[]
}

const RECURRING_FREQUENCIES = [
  { value: 'daily',     label: 'Daily' },
  { value: 'weekly',    label: 'Weekly' },
  { value: 'monthly',   label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'biannual',  label: 'Every 6 months' },
  { value: 'annual',    label: 'Annual' },
  { value: '5_yearly',  label: 'Every 5 years' },
  { value: 'custom',    label: 'Custom' },
]

const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
]

const ROLES = [
  { value: 'volunteer', label: 'Volunteer' },
  { value: 'responsible_person', label: 'Responsible Person' },
  { value: 'safety_officer', label: 'Safety Officer' },
  { value: 'ast_member', label: 'AST Member' },
  { value: 'ast_lead', label: 'AST Lead' },
]

interface TemplateFormState {
  title: string
  description: string
  building_id: string
  category_id: string
  priority: string
  frequency: string
  frequency_days: string
  target_due_date: string
  notice_days: string
  is_compliance: boolean
  legislation_ref: string
  assign_to_role: string
}

const emptyForm = (): TemplateFormState => ({
  title: '', description: '', building_id: '', category_id: '', priority: 'medium',
  frequency: 'monthly', frequency_days: '', target_due_date: '', notice_days: '14',
  is_compliance: false, legislation_ref: '', assign_to_role: '',
})

function formatShortDate(value: string) {
  const date = value.includes('T') ? new Date(value) : new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
}

function previewOneOffCreateDate(targetDueDate: string, noticeDaysStr: string): string | null {
  if (!targetDueDate) return null
  const due = new Date(`${targetDueDate}T00:00:00.000Z`)
  if (Number.isNaN(due.getTime())) return null
  const noticeDays = Math.max(0, parseInt(noticeDaysStr, 10) || 0)
  const createDate = new Date(due.getTime() - noticeDays * 24 * 60 * 60 * 1000)
  const todayUtc = new Date()
  todayUtc.setUTCHours(0, 0, 0, 0)
  if (createDate.getTime() <= todayUtc.getTime()) {
    return 'Task will be created on the next daily run (or click "Create task now" after saving).'
  }
  return `Task will appear in Tasks on ${createDate.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })} (${noticeDays} day${noticeDays === 1 ? '' : 's'} before due date).`
}

function TemplateForm({
  buildings,
  categories,
  initial,
  onSave,
  onCancel,
}: {
  buildings: Building[]
  categories: AssetCategory[]
  initial?: TemplateFormState
  onSave: (data: TemplateFormState) => Promise<void>
  onCancel: () => void
}) {
  const [form, setForm] = useState<TemplateFormState>(initial ?? emptyForm())
  const [lastRecurringFreq, setLastRecurringFreq] = useState<string>(
    initial && initial.frequency !== 'one_off' ? initial.frequency : 'monthly'
  )
  const [pending, startTransition] = useTransition()

  const isOneOff = form.frequency === 'one_off'

  const set = (k: keyof TemplateFormState) => (v: string | boolean) =>
    setForm(prev => ({ ...prev, [k]: v }))

  const setScheduleKind = (kind: 'recurring' | 'one_off') => {
    if (kind === 'one_off') {
      if (form.frequency !== 'one_off') setLastRecurringFreq(form.frequency)
      setForm(prev => ({ ...prev, frequency: 'one_off', frequency_days: '' }))
    } else {
      setForm(prev => ({ ...prev, frequency: lastRecurringFreq || 'monthly', target_due_date: '' }))
    }
  }

  const submit = () => {
    if (!form.title.trim()) { toast.error('Title is required'); return }
    if (isOneOff && !form.target_due_date) {
      toast.error('Target due date is required for a one-off planned job')
      return
    }
    startTransition(async () => { await onSave(form) })
  }

  const oneOffPreview = isOneOff ? previewOneOffCreateDate(form.target_due_date, form.notice_days) : null

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 space-y-3 text-sm">
      <div>
        <Label className="text-xs font-medium text-gray-600">Schedule type</Label>
        <div className="mt-1 inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => setScheduleKind('recurring')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              !isOneOff ? 'bg-purple-700 text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Recurring
          </button>
          <button
            type="button"
            onClick={() => setScheduleKind('one_off')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              isOneOff ? 'bg-purple-700 text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            One-off planned job
          </button>
        </div>
      </div>

      <div>
        <Label className="text-xs font-medium text-gray-600">Title *</Label>
        <Input
          value={form.title}
          onChange={e => set('title')(e.target.value)}
          placeholder={isOneOff ? 'e.g. Repair main hall roof' : 'e.g. Monthly boiler inspection'}
          className="mt-1 h-8 text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {isOneOff ? (
          <div>
            <Label className="text-xs font-medium text-gray-600">Target due date *</Label>
            <Input
              type="date"
              value={form.target_due_date}
              onChange={e => set('target_due_date')(e.target.value)}
              className="mt-1 h-8 text-sm"
            />
          </div>
        ) : (
          <div>
            <Label className="text-xs font-medium text-gray-600">Frequency</Label>
            <Select value={form.frequency} onValueChange={v => {
              setLastRecurringFreq(v)
              set('frequency')(v)
            }}>
              <SelectTrigger className="mt-1 h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RECURRING_FREQUENCIES.map(f => (
                  <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {!isOneOff && form.frequency === 'custom' && (
          <div>
            <Label className="text-xs font-medium text-gray-600">Days</Label>
            <Input
              type="number" min="1"
              value={form.frequency_days}
              onChange={e => set('frequency_days')(e.target.value)}
              placeholder="e.g. 90"
              className="mt-1 h-8 text-sm"
            />
          </div>
        )}

        <div>
          <Label className="text-xs font-medium text-gray-600">Notice (days)</Label>
          <Input
            type="number" min="0"
            value={form.notice_days}
            onChange={e => set('notice_days')(e.target.value)}
            className="mt-1 h-8 text-sm"
          />
        </div>

        <div>
          <Label className="text-xs font-medium text-gray-600">Priority</Label>
          <Select value={form.priority} onValueChange={set('priority')}>
            <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PRIORITIES.map(p => (
                <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {oneOffPreview && (
        <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2.5 py-1.5">
          {oneOffPreview}
        </p>
      )}

      {categories.length > 0 && (
        <div>
          <Label className="text-xs font-medium text-gray-600">Category (optional)</Label>
          <Select value={form.category_id || '_none'} onValueChange={v => set('category_id')(v === '_none' ? '' : v)}>
            <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue placeholder="No category" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="_none">No category</SelectItem>
              {categories.map(category => (
                <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {buildings.length > 0 && (
        <div>
          <Label className="text-xs font-medium text-gray-600">Building (optional)</Label>
          <Select value={form.building_id || '_none'} onValueChange={v => set('building_id')(v === '_none' ? '' : v)}>
            <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue placeholder="All buildings" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="_none">All buildings</SelectItem>
              {buildings.map(b => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div>
        <Label className="text-xs font-medium text-gray-600">Assign to role (optional)</Label>
        <Select value={form.assign_to_role || '_none'} onValueChange={v => set('assign_to_role')(v === '_none' ? '' : v)}>
          <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue placeholder="Any role" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="_none">Any role</SelectItem>
            {ROLES.map(r => (
              <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs font-medium text-gray-600">Description (optional)</Label>
        <Textarea
          value={form.description}
          onChange={e => set('description')(e.target.value)}
          rows={2}
          className="mt-1 text-sm resize-none"
          placeholder={isOneOff ? 'Scope of work, contractor notes, materials needed...' : 'Instructions, notes, what to check...'}
        />
      </div>

      <div>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-700">
          <input
            type="checkbox"
            checked={form.is_compliance}
            onChange={e => set('is_compliance')(e.target.checked)}
            className="rounded"
          />
          This is a compliance/legal obligation
        </label>
      </div>

      {form.is_compliance && (
        <div>
          <Label className="text-xs font-medium text-gray-600">Legislation reference</Label>
          <Input
            value={form.legislation_ref}
            onChange={e => set('legislation_ref')(e.target.value)}
            placeholder="e.g. Electricity at Work Regs 1989"
            className="mt-1 h-8 text-sm"
          />
        </div>
      )}

      <div className="flex gap-2 pt-1">
        <Button
          size="sm"
          onClick={submit}
          disabled={pending}
          className="bg-purple-700 hover:bg-purple-800 h-8"
        >
          <Check className="w-3.5 h-3.5 mr-1" />
          {pending ? 'Saving…' : 'Save schedule'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} className="h-8">
          <X className="w-3.5 h-3.5 mr-1" />
          Cancel
        </Button>
      </div>
    </div>
  )
}

function SiteSection({
  site,
  categories,
}: {
  site: Props['sites'][number]
  categories: AssetCategory[]
}) {
  const [open, setOpen] = useState(true)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const router = useRouter()

  const parseNoticeDays = (value: string) => {
    const parsed = parseInt(value, 10)
    return Number.isNaN(parsed) ? 14 : parsed
  }

  const handleAdd = async (form: TemplateFormState) => {
    const isOneOff = form.frequency === 'one_off'
    const res = await addTemplate({
      site_id: site.id,
      title: form.title,
      description: form.description || null,
      building_id: form.building_id || null,
      category_id: form.category_id || null,
      priority: form.priority as any,
      frequency: form.frequency as any,
      frequency_days: !isOneOff && form.frequency_days ? parseInt(form.frequency_days, 10) : null,
      target_due_date: isOneOff ? (form.target_due_date || null) : null,
      notice_days: parseNoticeDays(form.notice_days),
      is_compliance: form.is_compliance,
      legislation_ref: form.legislation_ref || null,
      assign_to_role: (form.assign_to_role || null) as any,
    })
    if (res?.error) { toast.error(res.error); return }
    toast.success(isOneOff ? 'Planned job scheduled' : 'Schedule added')
    setAdding(false)
    router.refresh()
  }

  const handleEdit = async (id: string, form: TemplateFormState) => {
    const isOneOff = form.frequency === 'one_off'
    const res = await updateTemplate(id, {
      title: form.title,
      description: form.description || null,
      building_id: form.building_id || null,
      category_id: form.category_id || null,
      priority: form.priority as any,
      frequency: form.frequency as any,
      frequency_days: !isOneOff && form.frequency_days ? parseInt(form.frequency_days, 10) : null,
      target_due_date: isOneOff ? (form.target_due_date || null) : null,
      notice_days: parseNoticeDays(form.notice_days),
      is_compliance: form.is_compliance,
      legislation_ref: form.legislation_ref || null,
      assign_to_role: (form.assign_to_role || null) as any,
    })
    if (res?.error) { toast.error(res.error); return }
    toast.success('Schedule updated')
    setEditingId(null)
    router.refresh()
  }

  const handleToggle = (id: string, active: boolean) => {
    startTransition(async () => {
      const res = await toggleTemplateActive(id, !active)
      if (res?.error) toast.error(res.error)
      else {
        toast.success(!active ? 'Schedule activated' : 'Schedule paused')
        router.refresh()
      }
    })
  }

  const handleCreateNow = (t: MaintenanceTemplate) => {
    const isOneOff = t.frequency === 'one_off'
    const msg = isOneOff
      ? `Create a task for “${t.title}” now? This will add it to the Tasks list and mark this one-off schedule as created.`
      : `Create a task for “${t.title}” now? This will add it to the Tasks list and advance the next scheduled date.`
    if (!confirm(msg)) return

    startTransition(async () => {
      const res = await generateTaskNow(t.id)
      if (res?.error) toast.error(res.error)
      else {
        toast.success('Task created')
        router.refresh()
      }
    })
  }

  const handleDelete = (id: string, title: string) => {
    if (!confirm(`Delete “${title}”? Any tasks already created from it will remain, but will no longer be linked to this schedule.`)) return
    startTransition(async () => {
      const res = await deleteTemplate(id)
      if (res?.error) toast.error(res.error)
      else {
        toast.success('Schedule deleted')
        router.refresh()
      }
    })
  }

  const FREQ_LABELS: Record<string, string> = {
    one_off: 'One-off',
    daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly',
    biannual: '6-monthly', annual: 'Annual', '5_yearly': '5-yearly',
  }

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white hover:bg-gray-50 text-left"
      >
        <div className="flex items-center gap-2">
          {open ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
          <span className="font-medium text-gray-900">{site.name}</span>
          <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-full">
            {site.templates.length} schedule{site.templates.length !== 1 ? 's' : ''}
          </span>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 divide-y divide-gray-100">
          {site.templates.map(t => {
            const isOneOff = t.frequency === 'one_off'
            const oneOffCompleted = isOneOff && !t.is_active && Boolean(t.last_generated_at)

            return (
              <div key={t.id}>
                {editingId === t.id ? (
                  <div className="p-3">
                    <TemplateForm
                      buildings={site.buildings}
                      categories={categories}
                      initial={{
                        title: t.title,
                        description: t.description ?? '',
                        building_id: t.building_id ?? '',
                        category_id: t.category_id ?? '',
                        priority: t.priority,
                        frequency: t.frequency,
                        frequency_days: t.frequency_days?.toString() ?? '',
                        target_due_date: t.target_due_date ?? '',
                        notice_days: t.notice_days.toString(),
                        is_compliance: t.is_compliance,
                        legislation_ref: t.legislation_ref ?? '',
                        assign_to_role: t.assign_to_role ?? '',
                      }}
                      onSave={(form) => handleEdit(t.id, form)}
                      onCancel={() => setEditingId(null)}
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-4 py-3 hover:bg-gray-50">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-sm font-medium ${t.is_active ? 'text-gray-900' : 'text-gray-400 line-through'}`}>
                          {t.title}
                        </span>
                        {isOneOff && (
                          <span className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-full">One-off</span>
                        )}
                        {oneOffCompleted && (
                          <span className="text-xs px-1.5 py-0.5 bg-green-100 text-green-700 rounded-full">Task created</span>
                        )}
                        {t.is_compliance && (
                          <span className="text-xs px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded-full">Compliance</span>
                        )}
                        {t.category_id && (
                          <span className="text-xs px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded-full">
                            {categories.find(category => category.id === t.category_id)?.name ?? 'Category'}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="text-xs text-gray-400">
                          {isOneOff && t.target_due_date
                            ? `Due ${formatShortDate(t.target_due_date)}`
                            : `${FREQ_LABELS[t.frequency] ?? t.frequency}${t.frequency === 'custom' && t.frequency_days ? ` (${t.frequency_days}d)` : ''}`}
                        </span>
                        <span className="text-xs text-gray-300">·</span>
                        <span className="text-xs text-gray-400">{t.notice_days}d notice</span>
                        {t.building_id && site.buildings.find(building => building.id === t.building_id) && (
                          <>
                            <span className="text-xs text-gray-300">·</span>
                            <span className="text-xs text-gray-400">{site.buildings.find(building => building.id === t.building_id)?.name}</span>
                          </>
                        )}
                        {t.assign_to_role && (
                          <>
                            <span className="text-xs text-gray-300">·</span>
                            <span className="text-xs text-gray-400 capitalize">{t.assign_to_role.replace(/_/g, ' ')}</span>
                          </>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-400">
                        {oneOffCompleted ? (
                          <span>Task created: {formatShortDate(t.last_generated_at!)}</span>
                        ) : (
                          <>
                            <span>
                              {isOneOff ? 'Creates task: ' : 'Next task: '}
                              {t.next_generate_at ? formatShortDate(t.next_generate_at) : 'Not scheduled'}
                            </span>
                            {t.last_generated_at && (
                              <span>Last created: {formatShortDate(t.last_generated_at)}</span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 ml-2">
                      {t.is_active && (
                        <Button
                          variant="ghost" size="sm"
                          onClick={() => handleCreateNow(t)}
                          className="h-7 w-7 p-0 text-gray-400 hover:text-purple-700"
                          title="Create task now"
                          aria-label={`Create task now for ${t.title}`}
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost" size="sm"
                        onClick={() => setEditingId(t.id)}
                        className="h-7 w-7 p-0 text-gray-400 hover:text-gray-700"
                        title="Edit schedule"
                        aria-label={`Edit schedule ${t.title}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="sm"
                        onClick={() => handleDelete(t.id, t.title)}
                        className="h-7 w-7 p-0 text-gray-400 hover:text-red-600"
                        title="Delete schedule"
                        aria-label={`Delete schedule ${t.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="sm"
                        onClick={() => handleToggle(t.id, t.is_active)}
                        className={`h-7 w-7 p-0 ${t.is_active ? 'text-green-600' : 'text-gray-300'}`}
                        title={t.is_active ? 'Pause schedule' : 'Activate schedule'}
                        aria-label={`${t.is_active ? 'Pause' : 'Activate'} schedule ${t.title}`}
                      >
                        {t.is_active
                          ? <ToggleRight className="w-4 h-4" />
                          : <ToggleLeft className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {adding ? (
            <div className="p-3">
              <TemplateForm
                buildings={site.buildings}
                categories={categories}
                onSave={handleAdd}
                onCancel={() => setAdding(false)}
              />
            </div>
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="w-full flex items-center gap-2 px-4 py-3 text-sm text-purple-700 hover:bg-purple-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add schedule
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function MaintenanceTemplatesManager({ sites, categories }: Props) {
  if (sites.length === 0) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
        No active sites found.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {sites.map(site => (
        <SiteSection key={site.id} site={site} categories={categories} />
      ))}
    </div>
  )
}
