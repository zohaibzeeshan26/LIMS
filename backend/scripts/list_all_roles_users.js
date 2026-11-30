const { prisma } = require('../dist/src/config/prisma');

async function main() {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      username: true,
      email: true,
      fullName: true,
      role: true,
      department: true,
      isActive: true,
    },
    orderBy: { role: 'asc' },
  });

  console.log(`TOTAL USERS FOUND: ${users.length}`);
  console.table(users.map(u => ({
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    department: u.department,
    isActive: u.isActive,
  })));

  await prisma.$disconnect();
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});

