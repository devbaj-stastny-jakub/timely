ALTER TABLE `time_entries` ADD `project_key` text;--> statement-breakpoint
ALTER TABLE `time_entries` ADD `tag_ids` text DEFAULT '[]' NOT NULL;