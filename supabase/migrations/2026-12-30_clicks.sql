-- Dec 30: outbound clicks on MCP pages (Max: "for fiscal are we tracking how many people clicked on it?" — we weren't).
-- One row per click. action: 'outbound' = the side-card button/link that leaves for the partner's site (Get it on fiscal.ai,
-- Connect at <broker>), 'docs' = the docs ↗ link. viewer: u:<blossom user id> when signed in, else d:<salted device hash>.
create table if not exists clicks (
  id         bigserial primary key,
  mcp        text not null,
  action     text not null,
  viewer     text,
  referrer   text,
  created_at timestamptz default now()
);
create index if not exists clicks_mcp_action_at on clicks (mcp, action, created_at desc);
alter table clicks enable row level security;
-- Quick read: select mcp, action, count(*) total, count(distinct viewer) people from clicks group by 1,2 order by 3 desc;
