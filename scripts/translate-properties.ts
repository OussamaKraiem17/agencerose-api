import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";
import { PropertyTranslationService } from "../src/modules/properties/property-translation.service";

async function main() {
  const prisma = new PrismaClient();
  const service = new PropertyTranslationService(prisma as any, new ConfigService(process.env));
  const properties = await prisma.property.findMany({
    select: { id: true, title: true, description: true },
    orderBy: { createdAt: "asc" },
  });

  for (const property of properties) {
    await service.translateProperty(property.id, property.title, property.description);
    console.log(`Translated ${property.id}`);
  }
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
});
