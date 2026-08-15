WITH ranked_agents AS (
  SELECT
    ap."agencyId",
    ap."userId",
    ROW_NUMBER() OVER (
      PARTITION BY ap."agencyId"
      ORDER BY ap."createdAt" ASC, ap."id" ASC
    ) AS member_rank
  FROM "AgentProfile" ap
  WHERE ap."agencyId" IS NOT NULL
)
INSERT INTO "AgencyMember" (
  "id",
  "agencyId",
  "userId",
  "role",
  "status",
  "joinedAt",
  "updatedAt"
)
SELECT
  (md5(random()::text || clock_timestamp()::text || ranked_agents."userId"))::uuid::text,
  ranked_agents."agencyId",
  ranked_agents."userId",
  CASE
    WHEN ranked_agents.member_rank = 1 THEN 'ADMIN'::"AgencyMemberRole"
    ELSE 'AGENT'::"AgencyMemberRole"
  END,
  'ACTIVE'::"AgencyMemberStatus",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM ranked_agents
ON CONFLICT ("agencyId", "userId") DO NOTHING;
