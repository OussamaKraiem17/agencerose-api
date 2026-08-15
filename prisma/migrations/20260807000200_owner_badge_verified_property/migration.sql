-- Remove OWNER roles granted before the user had a verified property.
DELETE FROM "UserRoleAssignment" AS role_assignment
WHERE role_assignment."role" = 'OWNER'
  AND NOT EXISTS (
    SELECT 1
    FROM "OwnerProfile" AS owner_profile
    INNER JOIN "Property" AS property
      ON property."ownerId" = owner_profile."id"
    WHERE owner_profile."userId" = role_assignment."userId"
      AND property."isVerified" = true
  );
