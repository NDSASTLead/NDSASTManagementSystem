-- Support one-off planned maintenance jobs in maintenance_templates.
-- A one-off schedule holds a target_due_date, generates a single task
-- `notice_days` before that date, and then deactivates itself automatically.

ALTER TABLE maintenance_templates
  ADD COLUMN IF NOT EXISTS target_due_date DATE;

ALTER TABLE maintenance_templates
  DROP CONSTRAINT IF EXISTS maintenance_templates_frequency_check;

ALTER TABLE maintenance_templates
  ADD CONSTRAINT maintenance_templates_frequency_check
  CHECK (frequency IN (
    'one_off', 'daily', 'weekly', 'monthly', 'quarterly',
    'biannual', 'annual', '5_yearly', 'custom'
  ));

ALTER TABLE maintenance_templates
  DROP CONSTRAINT IF EXISTS maintenance_templates_one_off_due_date_check;

ALTER TABLE maintenance_templates
  ADD CONSTRAINT maintenance_templates_one_off_due_date_check
  CHECK (frequency <> 'one_off' OR target_due_date IS NOT NULL);
