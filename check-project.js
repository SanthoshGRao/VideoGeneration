const { PrismaClient } = require('./src/generated/prisma');
const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany();
  console.log("Users:", users);

  const p = await prisma.project.findUnique({ where: { id: 'cmpg2bcu10000t0uqdw3ya2an' } });
  console.log("Project:", p);
  
  if (p) {
    const exports = await prisma.exportJob.findMany({ where: { projectId: p.id } });
    console.log("Exports:", exports);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
