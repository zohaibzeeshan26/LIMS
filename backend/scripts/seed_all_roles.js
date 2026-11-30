const bcrypt = require('bcrypt');
const { prisma } = require('../dist/src/config/prisma');

async function seedAllRoles() {
  const salt = await bcrypt.genSalt(10);
  const defaultHash = await bcrypt.hash('admin123', salt);
  const adminHash = await bcrypt.hash('admin', salt);

  const existingUsers = await prisma.user.findMany({ select: { id: true, username: true, email: true, employeeId: true } });
  console.log('Existing users count:', existingUsers.length);

  const rolesToEnsure = [
    {
      username: 'admin',
      email: 'admin@citypharma.com',
      fullName: 'Zohaib Zeeshan',
      employeeId: 'EMP-001',
      department: 'QC & Administration',
      role: 'SUPER_ADMIN',
      passwordHash: adminHash,
    },
    {
      username: 'superadmin',
      email: 'superadmin@citypharma.com',
      fullName: 'Zohaib Zeeshan (Super Admin)',
      employeeId: 'EMP-000',
      department: 'Executive Quality & Administration',
      role: 'SUPER_ADMIN',
      passwordHash: adminHash,
    },
    {
      username: 'hod',
      email: 'hod@citypharma.com',
      fullName: 'Dr. Muhammad Jamil (HOD)',
      employeeId: 'EMP-HOD-002',
      department: 'Quality Control Administration',
      role: 'HOD',
      passwordHash: defaultHash,
    },
    {
      username: 'admin.office',
      email: 'admin.office@citypharma.com',
      fullName: 'HOD Office (Head of Department)',
      employeeId: 'EMP-HOD-OFFICE',
      department: 'Quality Administration',
      role: 'ADMIN',
      passwordHash: defaultHash,
    },
    {
      username: 'qc.manager',
      email: 'qc.manager@citypharma.com',
      fullName: 'Raza (QC Manager)',
      employeeId: 'EMP-MGR-003',
      department: 'Quality Control Management',
      role: 'MANAGER',
      passwordHash: defaultHash,
    },
    {
      username: 'deputy.manager',
      email: 'deputy.manager@citypharma.com',
      fullName: 'Azaz (Deputy Manager)',
      employeeId: 'EMP-DEP-004',
      department: 'Quality Control Operations',
      role: 'DEPUTY_MANAGER',
      passwordHash: defaultHash,
    },
    {
      username: 'shift.incharge',
      email: 'shift.incharge@citypharma.com',
      fullName: 'Amir (Assistant Manager / Shift Incharge)',
      employeeId: 'EMP-SHIFT-005',
      department: 'Quality Control Shift Operations',
      role: 'SHIFT_INCHARGE',
      passwordHash: defaultHash,
    },
    {
      username: 'qc.analyst',
      email: 'qc.analyst@citypharma.com',
      fullName: 'Zubair Raza (QC Analyst)',
      employeeId: 'EMP-QCA-006',
      department: 'Analytical Testing Lab',
      role: 'QC_ANALYST',
      passwordHash: defaultHash,
    },
    {
      username: 'testing.analyst',
      email: 'testing.analyst@citypharma.com',
      fullName: 'Analytical Chemist (Testing Analyst)',
      employeeId: 'EMP-TST-007',
      department: 'Instrumental Chemistry Lab (HPLC/GC)',
      role: 'TESTING_ANALYST',
      passwordHash: defaultHash,
    },
    {
      username: 'reg.analyst',
      email: 'reg.analyst@citypharma.com',
      fullName: 'Hamza Farooq (Sample Intake)',
      employeeId: 'EMP-REG-008',
      department: 'Sample Accessioning & Intake',
      role: 'LAB_TECHNICIAN',
      passwordHash: defaultHash,
    },
    {
      username: 'doc.manager',
      email: 'doc.manager@citypharma.com',
      fullName: 'Asim (Documentation Manager)',
      employeeId: 'EMP-DOCM-009',
      department: 'Documentation & Compliance',
      role: 'DOCUMENTATION_MANAGER',
      passwordHash: defaultHash,
    },
    {
      username: 'doc.officer',
      email: 'doc.officer@citypharma.com',
      fullName: 'Product Documentation Officer',
      employeeId: 'EMP-DOCO-010',
      department: 'cGMP Document Control & Dossier Vault',
      role: 'PRODUCT_DOCUMENTATION_OFFICER',
      passwordHash: defaultHash,
    },
    {
      username: 'qa.manager',
      email: 'qa.manager@citypharma.com',
      fullName: 'Tariq Mahmood (QA Review Manager)',
      employeeId: 'EMP-QAM-011',
      department: 'Quality Assurance & Release',
      role: 'QA_MANAGER',
      passwordHash: defaultHash,
    },
    {
      username: 'auditor',
      email: 'auditor@citypharma.com',
      fullName: 'Sohail Ahmed (Compliance Auditor)',
      employeeId: 'EMP-AUD-012',
      department: 'Quality Audit & Compliance',
      role: 'AUDITOR',
      passwordHash: defaultHash,
    },
  ];

  for (const acc of rolesToEnsure) {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { username: acc.username },
          { email: acc.email },
        ],
      },
    });

    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          fullName: acc.fullName,
          department: acc.department,
          role: acc.role,
          isActive: true,
          passwordHash: acc.passwordHash,
        },
      });
      console.log(`✓ Updated role: ${acc.role.padEnd(28)} | username: ${acc.username}`);
    } else {
      await prisma.user.create({
        data: {
          username: acc.username,
          email: acc.email,
          fullName: acc.fullName,
          employeeId: acc.employeeId,
          department: acc.department,
          role: acc.role,
          isActive: true,
          passwordHash: acc.passwordHash,
        },
      });
      console.log(`+ Created role: ${acc.role.padEnd(28)} | username: ${acc.username}`);
    }
  }

  // Also ensure Dr. Muhammad Jamil (002) is HOD
  const drJamil = await prisma.user.findFirst({ where: { username: '002' } });
  if (drJamil) {
    await prisma.user.update({
      where: { id: drJamil.id },
      data: {
        role: 'HOD',
        department: 'Quality Control Administration',
        isActive: true,
        passwordHash: defaultHash,
      },
    });
    console.log(`✓ Updated 002 (Dr Muhammad Jamil) to role: HOD`);
  }

  console.log('All roles successfully verified in PostgreSQL!');
  await prisma.$disconnect();
}

seedAllRoles().catch(e => {
  console.error(e);
  process.exit(1);
});
