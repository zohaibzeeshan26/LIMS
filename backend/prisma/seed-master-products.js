require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const API_PRODUCTS = [
  'Aspirin',
  'Paracetamol',
  'Ciprofloxacin Hydrochloride',
  'Norfloxacin',
  'Levofloxacin Hemihydrate',
  'Ibuprofen',
  'Amoxicillin Trihydrate (Chemical Reaction)',
  'Ampicillin Trihydrate (Chemical Reaction)',
  'Cephradine (Chemical Reaction)',
  'Cephalexin',
  'Cefixime',
  'Amoxicillin Trihydrate (Enzymatic Reaction)',
  'Ampicillin Trihydrate (Enzymatic Reaction)',
  'Ascorbic Acid',
  'Chloroquine Phosphate',
  'Hydroxy Chloroquine Sulphate',
  'Azithromycin',
  'Cloxacillin Sodium',
  'Flucloxacillin Sodium',
  'Moxifloxacin',
  'Mefenamic Acid',
  'Montelukast Sodium',
  'Diclofenac Sodium',
  'Metformin HCL',
  'Duloxetine HCL',
  'Omeprazole',
  'Lansoprazole',
  'Pantoprazole',
  'Cefixime Trihydrate',
  'Sulphamethoxazole',
  'Paracetamol DC Grains-BP',
  'Paracetamol Injectable Grade-BP',
  'Duloxetine HCI DR Pellets 17%',
  'Orphenadrine Citrate',
  'Diclofenac Sodium SR Pellets 31.25%',
  'Omeprazole Pellets 8.5%',
  'Dexlansoprazole DDR pellets 22.5%',
  'Dexamethasone',
  'Potassium Clavulanate',
  'Cefadroxil Monohydrate',
  'Sitagliptin Phosphate',
  'Glimepiride',
  'Dexlansoprazole DDR Pellets 20%',
  'Itraconazole IR Pellets 22%',
  'Lansoprazole EC Pellets 12.5%',
  'Domperidone SR Pellets 20%',
  'Caffeine Anhydrous',
  'Naproxen Sodium',
  'Paroxetine Hydrochloride',
  'Flurbiprofen',
  'Cefpodoxime Proxetil',
  'Fexofenadine HCI',
  'Levetiracetam',
  'Pioglitazone HCI',
  'Promethazine HCT',
  'Metronidazole',
  'Telmisartan',
  'Prochlorperazine',
  'Ermpagliflozin',
  'Tizanidine HCI',
  'Dapagliflozin',
  'Atorvastatin Calcium',
  'Rosuvastatin Calcium',
  'Gliclazide',
  'Perindopril Erbumine',
  'Selenium Sulfide',
  'Venlafaxine HCI',
  'Pitavastatin Calcium',
  'Diloxanide Furoate',
  'Cephradine (Enzymatic Process)',
  'Cefaclor (Enzymatic Process)',
  'Amiloride HCI',
  'Valsartan',
  'Lactulose Concentrate',
  'Pheniramine',
  'Tramadol HCI',
  'Glibenclamide',
  'Levosulpiride',
  'Simvastatin',
  'Loratadine',
  'Dextromethorphan HBr',
];

const FORMULATION_PRODUCTS = [
  ['030714', 'Askprin 75mg Tablet', 'USP Specification'],
  ['030715', 'Askprin 150mg Tablet', 'USP Specification'],
  ['030726', 'Askprol 500mg Tablet', 'B.P. Specification'],
  ['030725', 'Askprol Suspension 120mg/5ml', 'USP Specification'],
  ['030713', 'Avazin 10mg Tablet', 'USP Specification'],
  ['035000', 'Cingol 5mg Tablet', 'B.P. Specification'],
  ['035201', 'Cingol 10mg Tablet', 'B.P. Specification'],
  ['034991', 'Clopeg 75mg Tablet', 'USP Specification'],
  ['034983', 'Diaglim 1mg Tablet', 'USP Specification'],
  ['034984', 'Diaglim 2mg Tablet', 'USP Specification'],
  ['034985', 'Diaglim 3mg Tablet', 'USP Specification'],
  ['034986', 'Diaglim 4mg Tablet', 'USP Specification'],
  ['030729', 'Duotec 150mg Tablet', 'USP Specification'],
  ['030730', 'Duotec 300mg Tablet', 'USP Specification'],
  ['030720', 'Floxcip 250mg Tablet', 'USP Specification'],
  ['030721', 'Floxcip Tablet 500mg', 'USP Specification'],
  ['030719', 'Flurip 100mg Tablet', 'B.P. Specification'],
  ['034992', 'Lenon 250mg Tablet', 'USP Specification'],
  ['034993', 'Lenon Tablet 500mg', 'USP Specification'],
  ['034998', 'Lopec 50mg Tablet', 'USP Specification'],
  ['034999', 'Lopec 100mg Tablet', 'USP Specification'],
  ['034994', 'Lopec-H Tablet', 'USP Specification'],
  ['030723', 'Modopine 5mg Tablet', 'USP Specification'],
  ['030724', 'Modopine 10mg Tablet', 'USP Specification'],
  ['034995', 'Ponfab 250mg Tablet', 'B.P. Specification'],
  ['034996', 'Ponfab 500mg Tablet', 'B.P. Specification'],
  ['034987', 'Ponfab Suspension 50mg/5ml', "Manufacturer's Specification"],
  ['034988', 'Rocoz 10mg Tablet', 'USP Specification'],
  ['034989', 'Rocoz 20mg Tablet', 'USP Specification'],
  ['034990', 'Rocoz 40mg Tablet', 'USP Specification'],
  ['035202', 'Cefask Capsule 400mg', 'Manufacturer Specification'],
  ['035203', 'Cefask Suspension 100mg', 'USP Specification'],
  ['034997', 'Promy 20mg Capsule', 'USP Specification'],
  ['107232', 'Citiquin 200mg Tablet', 'USP Specification'],
  ['107233', 'Citi-Chew 500mg Tablet', 'BP Specification'],
  ['111660', 'Lanask 15mg Capsule', 'USP Specification'],
  ['111661', 'Lanask 30mg Capsule', 'USP Specification'],
  ['111662', 'Flucogals 200mg Capsule', 'BP Specification'],
  ['111663', 'Flucogals Capsule 50mg', 'BP Specification'],
  ['111664', 'Flucogals Dry Powder Suspension 50mg/5ml', 'USP Specification'],
  ['111665', 'Flucogals 150mg Capsule', 'BP Specification'],
  ['111666', 'Asknid 200mg Tablet', 'USP Specification'],
  ['111667', 'Asknid 400mg Tablet', 'USP Specification'],
  ['111668', 'Zyask 250mg Capsule', 'USP Specification'],
  ['111669', 'Zyask Dry Powder Suspension 200mg/5ml', 'BP Specification'],
  ['113233', 'Escitram 10mg Tablet', 'USP Specification'],
  ['113234', 'Kalos Suspension 100mg/5ml', 'USP Specification'],
  ['115232', 'Triaxonecit Injection 1g(IM)', 'USP Specifications'],
  ['115233', 'Triaxonecit Injection 1g(IV)', 'USP Specifications'],
  ['115234', 'Triaxonecit Inj. 2g(IV)', 'USP Specifications'],
  ['115235', 'Triaxonecit Inj. 250mg (IM)', 'USP Specifications'],
  ['115236', 'Triaxonecit Inj. 250mg (IV)', 'USP Specifications'],
  ['115237', 'Triaxonecit Inj. 500mg (IM)', 'USP Specifications'],
  ['115238', 'Triaxonecit Inj. 500mg (IV)', 'USP Specifications'],
  ['115239', 'Taximecit Injection 1g', 'USP Specifications'],
  ['115240', 'Taximecit Injection 250mg', 'USP Specifications'],
  ['115241', 'Taximecit Injection 500mg', 'USP Specifications'],
  ['111979', 'Lonirupol 100mg Tablet', 'USP Specification'],
  ['111980', 'Lonirupol 300mg Tablet', 'USP Specification'],
  ['115526', 'Kalos 200mg Tablet', 'USP Specification'],
  ['115527', 'Kalos 600mg Tablet', 'USP Specification'],
  ['116340', 'Askprol Extra Tablet', 'USP Specifications'],
  ['117830', 'Kalos 400mg Tablet', 'USP Specification'],
  ['121565', 'Cefask Capsule 200mg', 'Manufacturer Specification'],
  ['121566', 'Cefask Suspension 200mg', 'USP Specification'],
  ['123873', 'Askprol-M Migraine Tablet', 'USP Specifications'],
  ['124954', 'Askprol Ultra 200/500mg', 'As per innovators Specification'],
  ['132303', 'Askprol XT Tablet', 'USP Specification'],
  ['132301', 'Cefacit 125mg/5ml Dry Suspension', 'USP Specification'],
  ['132302', 'Cefacit 250mg/5ml Dry Suspension', 'USP Specification'],
  ['135483', 'Askprol Plus Tablet', 'As per innovators Specification'],
];

async function seedMasterProducts() {
  let apiCreated = 0;
  let apiExisting = 0;

  for (const rawName of API_PRODUCTS) {
    const name = rawName.trim();
    const existing = await prisma.masterCatalogProduct.findFirst({
      where: { category: 'API', name },
    });
    if (existing) {
      apiExisting++;
    } else {
      await prisma.masterCatalogProduct.create({
        data: { name, category: 'API', eNumber: null, isActive: true },
      });
      apiCreated++;
    }
  }

  let formCreated = 0;
  let formUpdated = 0;

  for (const [eNum, rawName, rawSpec] of FORMULATION_PRODUCTS) {
    const eNumber = eNum.trim();
    const name = rawName.trim();
    const specification = rawSpec.trim();
    const existing = await prisma.masterCatalogProduct.findFirst({
      where: { category: 'FORMULATION', eNumber },
    });
    if (existing) {
      if (existing.name !== name || existing.specification !== specification || !existing.isActive) {
        await prisma.masterCatalogProduct.update({
          where: { id: existing.id },
          data: { name, specification, isActive: true },
        });
      }
      formUpdated++;
    } else {
      await prisma.masterCatalogProduct.create({
        data: { name, category: 'FORMULATION', eNumber, specification, isActive: true },
      });
      formCreated++;
    }
  }

  console.log({
    apiTotal: API_PRODUCTS.length,
    apiCreated,
    apiExisting,
    formulationTotal: FORMULATION_PRODUCTS.length,
    formCreated,
    formUpdated,
  });
}

seedMasterProducts()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Master product seed failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });

