ALTER TABLE scheduled_tasks
  ADD COLUMN job_handler VARCHAR(128) NOT NULL DEFAULT 'scheduledApiTask',
  ADD COLUMN record_path VARCHAR(255) NULL;
