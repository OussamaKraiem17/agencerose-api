// Script de seed - donnees de configuration minimales, sans donnees metier fictives.
// Lancer avec: npm run prisma:seed
import { PrismaClient, Currency } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.plan.upsert({
    where: { id: "plan-starter" },
    update: {},
    create: {
      id: "plan-starter",
      name: "Starter",
      quotaListings: 20,
      quotaUsers: 3,
      quotaLeadsMonth: 100,
      priceMonthly: 0,
      currency: Currency.USD,
    },
  });

  // eslint-disable-next-line no-console
  console.log("Seed termine.");
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
