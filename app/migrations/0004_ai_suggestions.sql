CREATE TABLE `ai_subject_stat` (
	`tag_id` text PRIMARY KEY NOT NULL,
	`sum` real DEFAULT 0 NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ai_usage` (
	`day` text PRIMARY KEY NOT NULL,
	`tokens` integer DEFAULT 0 NOT NULL,
	`exhausted_at` integer
);
--> statement-breakpoint
CREATE TABLE `photo_ai` (
	`photo_id` text PRIMARY KEY NOT NULL,
	`model` text NOT NULL,
	`embedding` text NOT NULL,
	`analyzed_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`photo_id`) REFERENCES `photo`(`id`) ON UPDATE no action ON DELETE cascade
);
