-- Dec 2: creators carry their Blossom profile tags (userTags), synced from the signed identity on publish and edit.
-- Run before deploying the functions: the catalogue selects this column.
alter table creators add column if not exists tags text[] not null default '{}';
