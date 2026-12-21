CREATE TABLE `checkpoints` (
	`hour` integer PRIMARY KEY NOT NULL,
	`captured` integer NOT NULL,
	`weights` text NOT NULL,
	`samples` text NOT NULL,
	`trained` integer NOT NULL,
	`hits` integer NOT NULL
);
