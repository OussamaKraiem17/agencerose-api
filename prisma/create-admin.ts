import { PrismaClient, InternalRole, UserStatus } from "@prisma/client";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const firstName = process.env.ADMIN_FIRST_NAME?.trim() || "Admin";
  const lastName = process.env.ADMIN_LAST_NAME?.trim() || "Agence Rose";

  if (!email || !password) {
    throw new Error(
      "ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required",
    );
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must contain at least 8 characters");
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  const select = {
    id: true,
    email: true,
    firstName: true,
    lastName: true,
    isInternal: true,
    internalRole: true,
    status: true,
  } as const;

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          firstName,
          lastName,
          isInternal: true,
          internalRole: InternalRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
        select,
      })
    : await prisma.user.create({
        data: {
          email,
          firstName,
          lastName,
          passwordHash: await argon2.hash(password),
          isInternal: true,
          internalRole: InternalRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
        },
        select,
      });

  console.log(JSON.stringify(user, null, 2));
  if (existing) {
    console.log("Existing account upgraded; its password was not changed.");
  } else {
    console.log("Admin account created. Store the supplied password securely.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
